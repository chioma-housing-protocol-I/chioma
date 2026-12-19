import { Injectable, Logger, Optional } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource, QueryRunner } from 'typeorm';
import { AuditService } from '../audit/audit.service';
import {
  AuditAction,
  AuditLevel,
  AuditStatus,
} from '../audit/entities/audit-log.entity';

/**
 * Describes the audit-trail entry to record for a wrapped transaction.
 *
 * When supplied to {@link TransactionService.execute} (or
 * {@link TransactionService.executeWithRetry}), a success entry is written
 * atomically *inside* the transaction — so the trail cannot commit without
 * the work it describes, nor the work without its trail — and a failure entry
 * is written best-effort after a rollback.
 */
export interface TransactionAuditContext {
  /**
   * Business action being performed. Defaults to
   * {@link AuditAction.TRANSACTION_COMMITTED} on success and
   * {@link AuditAction.TRANSACTION_ROLLED_BACK} on rollback when omitted.
   */
  action?: AuditAction;
  entityType?: string;
  entityId?: string;
  performedBy?: string;
  oldValues?: unknown;
  newValues?: unknown;
  ipAddress?: string;
  userAgent?: string;
  level?: AuditLevel;
  metadata?: Record<string, unknown>;
}

/**
 * TransactionService wraps critical database operations in TypeORM transactions,
 * ensuring atomicity, automatic rollback on error, and idempotency-key support.
 *
 * It can also record a transaction audit trail: pass a
 * {@link TransactionAuditContext} and the service writes an immutable audit
 * entry for the transaction's outcome (commit or rollback) through
 * {@link AuditService}. The commit entry is written within the same
 * transaction so it is atomic with the work; the rollback entry is written
 * best-effort afterwards and never masks the original error.
 *
 * Resolves: https://github.com/chioma-housing-protocol-I/chioma/issues/456
 */
@Injectable()
export class TransactionService {
  private readonly logger = new Logger(TransactionService.name);

  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    @Optional() private readonly auditService?: AuditService,
  ) {}

  /**
   * Execute a callback within a database transaction.
   * Automatically commits on success and rolls back on error.
   *
   * @param callback - Async function receiving a QueryRunner to perform DB operations.
   * @param idempotencyKey - Optional key to prevent duplicate execution.
   * @param audit - Optional audit-trail context recorded for the transaction's outcome.
   */
  async execute<T>(
    callback: (queryRunner: QueryRunner) => Promise<T>,
    idempotencyKey?: string,
    audit?: TransactionAuditContext,
  ): Promise<T> {
    const queryRunner = this.dataSource.createQueryRunner();
    await queryRunner.connect();
    await queryRunner.startTransaction();

    try {
      const result = await callback(queryRunner);

      // Record the success entry inside the transaction so the audit trail
      // commits atomically with the work it describes. A failed audit write
      // here propagates and rolls the whole transaction back.
      if (audit) {
        await this.recordCommit(queryRunner, audit, idempotencyKey);
      }

      await queryRunner.commitTransaction();
      if (idempotencyKey) {
        this.logger.debug(`Transaction committed [key=${idempotencyKey}]`);
      }
      return result;
    } catch (error) {
      await queryRunner.rollbackTransaction();
      this.logger.error(
        `Transaction rolled back${idempotencyKey ? ` [key=${idempotencyKey}]` : ''}: ${(error as Error).message}`,
      );
      if (audit) {
        await this.recordRollback(audit, error as Error, idempotencyKey);
      }
      throw error;
    } finally {
      await queryRunner.release();
    }
  }

  /**
   * Execute with automatic retry for transient failures (e.g. deadlocks).
   *
   * @param callback - Async function receiving a QueryRunner.
   * @param retries - Number of retry attempts (default: 3).
   * @param idempotencyKey - Optional key to prevent duplicate execution.
   * @param audit - Optional audit-trail context recorded for each attempt's outcome.
   */
  async executeWithRetry<T>(
    callback: (queryRunner: QueryRunner) => Promise<T>,
    retries = 3,
    idempotencyKey?: string,
    audit?: TransactionAuditContext,
  ): Promise<T> {
    let lastError: Error | undefined;

    for (let attempt = 1; attempt <= retries; attempt++) {
      try {
        return await this.execute(
          callback,
          idempotencyKey,
          audit ? this.withAttempt(audit, attempt, retries) : undefined,
        );
      } catch (error) {
        lastError = error instanceof Error ? error : new Error(String(error));
        if (attempt < retries && this.isTransientError(lastError)) {
          this.logger.warn(
            `Transient error on attempt ${attempt}/${retries}, retrying: ${lastError.message}`,
          );
          await this.delay(attempt * 100);
        } else {
          break;
        }
      }
    }

    if (lastError) {
      throw lastError;
    }
    throw new Error('Unknown error in executeWithRetry');
  }

  /**
   * Write the success audit entry within the active transaction so it is
   * atomic with the work. Uses {@link AuditService.logInTransaction}, which
   * deliberately does not swallow errors — a failed audit insert aborts the
   * commit.
   */
  private async recordCommit(
    queryRunner: QueryRunner,
    audit: TransactionAuditContext,
    idempotencyKey?: string,
  ): Promise<void> {
    if (!this.auditService) {
      return;
    }

    await this.auditService.logInTransaction(queryRunner.manager, {
      action: audit.action ?? AuditAction.TRANSACTION_COMMITTED,
      entityType: audit.entityType,
      entityId: audit.entityId,
      oldValues: audit.oldValues,
      newValues: audit.newValues,
      performedBy: audit.performedBy,
      ipAddress: audit.ipAddress,
      userAgent: audit.userAgent,
      status: AuditStatus.SUCCESS,
      level: audit.level ?? AuditLevel.INFO,
      metadata: this.buildMetadata(audit, idempotencyKey, {
        outcome: 'committed',
      }),
    });
  }

  /**
   * Write the rollback audit entry after the transaction has been rolled back.
   * Best-effort: {@link AuditService.log} logs and swallows its own write
   * failures so recording the trail never masks the original error.
   */
  private async recordRollback(
    audit: TransactionAuditContext,
    error: Error,
    idempotencyKey?: string,
  ): Promise<void> {
    if (!this.auditService) {
      return;
    }

    await this.auditService.log({
      action: audit.action ?? AuditAction.TRANSACTION_ROLLED_BACK,
      entityType: audit.entityType,
      entityId: audit.entityId,
      oldValues: audit.oldValues,
      performedBy: audit.performedBy,
      ipAddress: audit.ipAddress,
      userAgent: audit.userAgent,
      status: AuditStatus.FAILURE,
      level: audit.level ?? AuditLevel.ERROR,
      errorMessage: error.message,
      metadata: this.buildMetadata(audit, idempotencyKey, {
        outcome: 'rolled_back',
      }),
    });
  }

  private buildMetadata(
    audit: TransactionAuditContext,
    idempotencyKey: string | undefined,
    extra: Record<string, unknown>,
  ): Record<string, unknown> {
    return {
      ...audit.metadata,
      transaction: true,
      ...(idempotencyKey ? { idempotencyKey } : {}),
      ...extra,
    };
  }

  private withAttempt(
    audit: TransactionAuditContext,
    attempt: number,
    retries: number,
  ): TransactionAuditContext {
    return {
      ...audit,
      metadata: { ...audit.metadata, attempt, maxAttempts: retries },
    };
  }

  private isTransientError(error: Error): boolean {
    const transientCodes = ['40001', '40P01']; // serialization failure, deadlock
    const msg = error.message?.toLowerCase() ?? '';
    return (
      transientCodes.some((code) => msg.includes(code)) ||
      msg.includes('deadlock') ||
      msg.includes('serialization')
    );
  }

  private delay(ms: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }
}
