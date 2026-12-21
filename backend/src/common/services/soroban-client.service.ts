import {
  Injectable,
  Logger,
  OnModuleInit,
  BadRequestException,
  InternalServerErrorException,
  Controller,
  Get,
  HttpStatus,
  Inject,
  Optional,
  Res,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { Response } from 'express';
import {
  Keypair,
  Networks,
  TransactionBuilder,
  Contract,
  SorobanRpc,
  BASE_FEE,
  Account,
} from '@stellar/stellar-sdk';
import { BlockchainConnectionError } from '../errors/domain-errors';
import { waitForSorobanTransactionSuccess } from '../../modules/stellar/services/soroban-transaction-poller';
import {
  classifySorobanError,
  sorobanBackoffMs,
  SorobanDeadLetterEntry,
  SorobanDeadLetterHandler,
  SorobanSubmissionError,
  SOROBAN_DEAD_LETTER_HANDLER,
} from './soroban-errors';

/** Max failed transactions kept in the in-memory dead-letter store. */
const MAX_DEAD_LETTERS = 500;

// ── Connection state ─────────────────────────────────────────────────────────

export type SorobanConnectionStatus = 'connected' | 'disconnected';

export interface SorobanConnectionState {
  status: SorobanConnectionStatus;
  /** Soroban RPC endpoint that was probed. */
  rpcUrl: string;
  /** Latest ledger sequence returned by the probe, or null on failure. */
  latestLedger: number | null;
  /** Human-readable failure reason, null when connected. */
  failureReason: string | null;
  /** Timestamp of the last successful probe (ISO string), or null. */
  lastConnectedAt: string | null;
  /** Number of startup probe attempts consumed. */
  probeAttempts: number;
}

/** Payload returned by the `/health/soroban` endpoint. */
export interface SorobanHealthResult {
  status: 'up' | 'down';
  rpcUrl: string;
  error?: string;
}

@Injectable()
export class SorobanClientService implements OnModuleInit {
  private readonly logger = new Logger(SorobanClientService.name);
  private readonly server: SorobanRpc.Server;
  private readonly rpcUrl: string;
  private readonly contractId: string;
  private readonly networkPassphrase: string;
  private readonly connectAttempts: number;
  private readonly connectBaseDelayMs: number;

  private connectionState: SorobanConnectionState;

  /** Recent failed transactions, newest last (bounded in-memory DLQ). */
  private readonly deadLetters: SorobanDeadLetterEntry[] = [];

  constructor(
    private readonly configService: ConfigService,
    @Optional()
    @Inject(SOROBAN_DEAD_LETTER_HANDLER)
    private readonly deadLetterHandler?: SorobanDeadLetterHandler,
  ) {
    this.rpcUrl = this.configService.get<string>(
      'SOROBAN_RPC_URL',
      'https://soroban-testnet.stellar.org',
    );
    this.server = new SorobanRpc.Server(this.rpcUrl);
    this.contractId = this.configService.get<string>('CHIOMA_CONTRACT_ID', '');
    this.networkPassphrase = this.getNetworkPassphrase();
    this.connectAttempts = this.readPositiveInt('SOROBAN_CONNECT_ATTEMPTS', 3);
    this.connectBaseDelayMs = this.readNonNegativeInt(
      'SOROBAN_CONNECT_BASE_DELAY_MS',
      200,
    );

    this.connectionState = {
      status: 'disconnected',
      rpcUrl: this.rpcUrl,
      latestLedger: null,
      failureReason: 'Connection probe has not run yet',
      lastConnectedAt: null,
      probeAttempts: 0,
    };

    if (!this.contractId) {
      this.logger.warn(
        'CHIOMA_CONTRACT_ID not set - on-chain features will be disabled',
      );
    }
  }

  /**
   * NestJS lifecycle hook — runs once after all providers are wired.
   *
   * Probes the Soroban RPC endpoint with exponential backoff. Unit-test
   * environments (`NODE_ENV=test`) skip the live probe so specs never touch
   * the network. In real environments, exhausted retries fail the boot with
   * a `BlockchainConnectionError`: on-chain features are core to this
   * service, so starting silently degraded would hide the outage.
   */
  async onModuleInit(): Promise<void> {
    if (process.env.NODE_ENV === 'test') {
      this.connectionState = {
        ...this.connectionState,
        failureReason: 'Startup probe skipped in test environment',
      };
      return;
    }

    let lastError: Error | null = null;
    let attempts = 0;

    for (let attempt = 1; attempt <= this.connectAttempts; attempt++) {
      attempts = attempt;

      if (attempt > 1) {
        await this.sleep(this.calcBackoff(attempt));
      }

      try {
        await this.assertRpcHealthy();
        this.markConnected(attempts);
        this.logger.log(
          `Soroban RPC connected on attempt ${attempts}/${this.connectAttempts}`,
        );
        return;
      } catch (err) {
        lastError = err instanceof Error ? err : new Error(String(err));
        this.logger.warn(
          `Soroban probe attempt ${attempts}/${this.connectAttempts} failed: ` +
            lastError.message,
        );
      }
    }

    const reason =
      lastError?.message ?? 'unknown error after all probe attempts';

    this.connectionState = {
      status: 'disconnected',
      rpcUrl: this.rpcUrl,
      latestLedger: null,
      failureReason: reason,
      lastConnectedAt: null,
      probeAttempts: attempts,
    };

    throw new BlockchainConnectionError(
      `Soroban RPC at ${this.rpcUrl} unreachable after ${attempts} attempts: ${reason}`,
    );
  }

  // ── Connection status accessors ────────────────────────────────────────────

  /** True only when the startup probe (or last `checkConnection()`) succeeded. */
  isConnected(): boolean {
    return this.connectionState.status === 'connected';
  }

  /** Full connection state snapshot — safe for health-check payloads. */
  getConnectionStatus(): SorobanConnectionState {
    return { ...this.connectionState };
  }

  /**
   * Performs a live probe against the Soroban RPC right now and updates the
   * stored connection state. Used by `SorobanHealthIndicator` on every
   * `/health` poll so the indicator reflects current reachability.
   */
  async checkConnection(): Promise<SorobanConnectionState> {
    try {
      await this.assertRpcHealthy();
      this.markConnected((this.connectionState.probeAttempts ?? 0) + 1);
    } catch (err) {
      const reason = err instanceof Error ? err.message : String(err);

      this.connectionState = {
        ...this.connectionState,
        status: 'disconnected',
        latestLedger: null,
        failureReason: reason,
      };
    }

    return this.getConnectionStatus();
  }

  /** Result served by the dedicated `/health/soroban` endpoint. */
  async checkHealth(): Promise<SorobanHealthResult> {
    try {
      await this.assertRpcHealthy();
      this.markConnected((this.connectionState.probeAttempts ?? 0) + 1);
      return { status: 'up', rpcUrl: this.rpcUrl };
    } catch (err) {
      const reason = err instanceof Error ? err.message : String(err);
      return { status: 'down', rpcUrl: this.rpcUrl, error: reason };
    }
  }

  // ── Public API ─────────────────────────────────────────────────────────────

  getServer(): SorobanRpc.Server {
    return this.server;
  }

  getContractId(): string {
    return this.contractId;
  }

  getNetworkPassphraseValue(): string {
    return this.networkPassphrase;
  }

  getBaseFee(): string {
    return BASE_FEE;
  }

  getServerKeypair(): Keypair {
    const secretKey = this.configService.get<string>('SERVER_STELLAR_SECRET');
    if (!secretKey) {
      throw new InternalServerErrorException(
        'SERVER_STELLAR_SECRET environment variable is not set',
      );
    }
    return Keypair.fromSecret(secretKey);
  }

  async getAccount(publicKey: string): Promise<Account> {
    return this.server.getAccount(publicKey);
  }

  getContract(): Contract {
    this.ensureContractId();
    return new Contract(this.contractId);
  }

  createTransactionBuilder(account: Account): TransactionBuilder {
    return new TransactionBuilder(account, {
      fee: BASE_FEE,
      networkPassphrase: this.networkPassphrase,
    });
  }

  async simulateTransaction(
    transaction: ReturnType<TransactionBuilder['build']>,
  ): Promise<SorobanRpc.Api.SimulateTransactionResponse> {
    return this.server.simulateTransaction(transaction);
  }

  ensureContractId(): void {
    if (!this.contractId) {
      throw new BadRequestException(
        'On-chain features are not configured. CHIOMA_CONTRACT_ID is not set.',
      );
    }
  }

  verifyStellarAddress(address: string): boolean {
    if (!address) return false;
    return /^G[A-Z2-7]{55}$/.test(address);
  }

  /**
   * Simulate, sign, submit and poll a Soroban transaction.
   *
   * - Retries retriable failures (network/RPC/timeout) with exponential
   *   backoff up to `SOROBAN_TX_MAX_RETRIES` (default 5) attempts.
   * - Fails fast on permanent failures (validation, simulation, contract).
   * - Polls transaction status until SUCCESS/FAILED or poll timeout.
   * - Records every final failure in the dead-letter store with its hash.
   */
  async submitTransaction(
    transaction: ReturnType<TransactionBuilder['build']>,
    signerKeypair: Keypair,
    operation = 'soroban_tx',
  ): Promise<string> {
    const maxAttempts = this.getMaxRetries();
    let lastError: unknown;
    let txHash: string | undefined;

    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      try {
        const simulateResponse =
          await this.server.simulateTransaction(transaction);

        if (SorobanRpc.Api.isSimulationError(simulateResponse)) {
          throw new SorobanSubmissionError(
            `Transaction simulation failed: ${simulateResponse.error}`,
            'permanent',
          );
        }
        if (!SorobanRpc.Api.isSimulationSuccess(simulateResponse)) {
          throw new SorobanSubmissionError(
            'Transaction simulation failed',
            'permanent',
          );
        }

        const preparedTx = SorobanRpc.assembleTransaction(
          transaction,
          simulateResponse,
        ).build();
        preparedTx.sign(signerKeypair);

        const sendResponse = await this.server.sendTransaction(preparedTx);

        txHash = sendResponse.hash;

        if (sendResponse.status === 'ERROR') {
          const detail = JSON.stringify(sendResponse.errorResult ?? '');
          throw new SorobanSubmissionError(
            `Failed to submit transaction: ${detail}`,
            classifySorobanError(new Error(detail)),
            txHash,
          );
        }
        if (sendResponse.status === 'TRY_AGAIN_LATER') {
          throw new SorobanSubmissionError(
            'RPC asked to try again later',
            'retriable',
            txHash,
          );
        }

        await waitForSorobanTransactionSuccess(
          this.server,
          txHash,
          this.configService,
        );

        this.logger.log(
          `[${operation}] Transaction successful: ${txHash} ` +
            `(attempt ${attempt}/${maxAttempts})`,
        );
        return txHash;
      } catch (error) {
        lastError = error;
        const kind = classifySorobanError(error);
        const reason = error instanceof Error ? error.message : String(error);

        this.logger.warn(
          `[${operation}] Attempt ${attempt}/${maxAttempts} failed ` +
            `(${kind}) tx=${txHash ?? 'n/a'}: ${reason}`,
        );

        if (kind === 'permanent' || attempt === maxAttempts) {
          await this.recordDeadLetter({
            operation,
            ...(txHash ? { txHash } : {}),
            kind,
            reason,
            attempts: attempt,
            failedAt: new Date().toISOString(),
          });
          throw new BadRequestException({
            message:
              kind === 'permanent'
                ? `Soroban transaction rejected: ${reason}`
                : `Soroban transaction failed after ${attempt} attempts: ${reason}`,
            kind,
            ...(txHash ? { txHash } : {}),
            attempts: attempt,
          });
        }

        await this.sleep(sorobanBackoffMs(attempt));
      }
    }

    // Unreachable: the loop either returns or throws.
    throw new BadRequestException(
      `Soroban transaction failed after retries: ${
        lastError instanceof Error ? lastError.message : String(lastError)
      }`,
    );
  }

  /** Recent dead-lettered transactions (newest last) for ops inspection. */
  getDeadLetters(): SorobanDeadLetterEntry[] {
    return [...this.deadLetters];
  }

  /**
   * Record a failed transaction in the in-memory dead-letter store and
   * forward it to the optional handler. Also usable by callers that submit
   * transactions outside `submitTransaction`.
   */
  async recordDeadLetter(entry: SorobanDeadLetterEntry): Promise<void> {
    this.deadLetters.push(entry);
    if (this.deadLetters.length > MAX_DEAD_LETTERS) this.deadLetters.shift();
    this.logger.error(
      `[DLQ] ${entry.operation} tx=${entry.txHash ?? 'n/a'} kind=${entry.kind} ` +
        `attempts=${entry.attempts}: ${entry.reason}`,
    );
    try {
      await this.deadLetterHandler?.handle(entry);
    } catch (err) {
      this.logger.error(
        `[DLQ] Dead-letter handler failed for tx=${entry.txHash ?? 'n/a'}`,
        err instanceof Error ? err.stack : String(err),
      );
    }
  }

  // ── Private helpers ────────────────────────────────────────────────────────

  private async assertRpcHealthy(): Promise<void> {
    const health = await this.server.getHealth();
    if (health?.status !== 'healthy') {
      throw new Error(
        `Unexpected health status from Soroban RPC: "${String(health?.status)}"`,
      );
    }
  }

  private markConnected(probeAttempts: number): void {
    this.connectionState = {
      status: 'connected',
      rpcUrl: this.rpcUrl,
      latestLedger: null,
      failureReason: null,
      lastConnectedAt: new Date().toISOString(),
      probeAttempts,
    };
  }

  private getMaxRetries(): number {
    return this.readPositiveInt('SOROBAN_TX_MAX_RETRIES', 5);
  }

  private getNetworkPassphrase(): string {
    const network = this.configService.get<string>(
      'STELLAR_NETWORK',
      'testnet',
    );
    return network === 'mainnet' ? Networks.PUBLIC : Networks.TESTNET;
  }

  /**
   * Exponential backoff based on the configured base delay, capped at 16s.
   * `attempt` is 1-based (the wait happens before attempt N).
   */
  private calcBackoff(attempt: number): number {
    const delay =
      this.connectBaseDelayMs * Math.pow(2, Math.max(0, attempt - 2));
    return Math.min(delay, 16_000);
  }

  private readPositiveInt(key: string, fallback: number): number {
    const value = Number(this.configService.get<string>(key, ''));
    return Number.isFinite(value) && value >= 1 ? Math.floor(value) : fallback;
  }

  private readNonNegativeInt(key: string, fallback: number): number {
    const value = Number(this.configService.get<string>(key, ''));
    return Number.isFinite(value) && value >= 0 ? Math.floor(value) : fallback;
  }

  private sleep(ms: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }
}

@ApiTags('Health')
@Controller('health/soroban')
export class SorobanHealthController {
  constructor(private readonly sorobanClient: SorobanClientService) {}

  @Get()
  @ApiOperation({
    summary: 'Soroban RPC health',
    description:
      'Probes the configured Soroban RPC. Returns 503 when the blockchain endpoint is unreachable.',
  })
  async check(@Res() res: Response) {
    const result = await this.sorobanClient.checkHealth();
    const status =
      result.status === 'up' ? HttpStatus.OK : HttpStatus.SERVICE_UNAVAILABLE;
    return res.status(status).json(result);
  }
}
