import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { WorkerPoolService } from '../concurrency/worker-pool.service';

export interface JobPayload {
  type: string;
  data: Record<string, any>;
  priority?: number;
}

const POOL_NAME = 'job-queue';
const DEFAULT_CONCURRENCY = 4;

/**
 * In-process job queue using NestJS @nestjs/schedule for background tasks.
 * Jobs are dispatched through a {@link WorkerPoolService} pool so up to
 * `JOB_QUEUE_CONCURRENCY` of them run at once instead of one at a time.
 * For high-throughput production: swap with BullMQ + Redis backed queues.
 */
@Injectable()
export class JobQueueService implements OnModuleInit {
  private readonly logger = new Logger(JobQueueService.name);
  private readonly queue: Array<JobPayload & { id: string; createdAt: Date }> =
    [];
  private dispatching = false;

  constructor(private readonly workerPool: WorkerPoolService) {}

  onModuleInit(): void {
    const concurrency =
      Number(process.env.JOB_QUEUE_CONCURRENCY) || DEFAULT_CONCURRENCY;
    this.workerPool.configure(POOL_NAME, { concurrency });
  }

  async enqueue(job: JobPayload): Promise<string> {
    const id = `job_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
    this.queue.push({ ...job, id, createdAt: new Date() });
    this.logger.debug(`Enqueued job: ${job.type} id=${id}`);
    setImmediate(() => this.dispatchAll());
    return id;
  }

  @Cron(CronExpression.EVERY_10_SECONDS)
  async drainQueue(): Promise<void> {
    this.dispatchAll();
  }

  /** Hands every currently-queued job to the worker pool to run concurrently. */
  private dispatchAll(): void {
    if (this.dispatching) return;
    this.dispatching = true;
    try {
      // Sort by priority descending, then FIFO
      this.queue.sort((a, b) => (b.priority ?? 0) - (a.priority ?? 0));
      let job: (JobPayload & { id: string; createdAt: Date }) | undefined;
      while ((job = this.queue.shift())) {
        void this.runJob(job);
      }
    } finally {
      this.dispatching = false;
    }
  }

  private async runJob(
    job: JobPayload & { id: string; createdAt: Date },
  ): Promise<void> {
    try {
      await this.workerPool.submit(POOL_NAME, () => this.handleJob(job));
      this.logger.debug(`Completed job: ${job.type} id=${job.id}`);
    } catch (error) {
      this.logger.error(
        `Failed job: ${job.type} id=${job.id} error=${error.message}`,
      );
    }
  }

  private async handleJob(job: JobPayload & { id: string }): Promise<void> {
    switch (job.type) {
      case 'send_notification':
        this.logger.log(`[Job] Sending notification to: ${job.data.userId}`);
        break;
      case 'sync_agent_profile':
        this.logger.log(
          `[Job] Syncing agent profile: ${job.data.agentPublicKey}`,
        );
        break;
      case 'index_property':
        this.logger.log(`[Job] Indexing property: ${job.data.propertyId}`);
        break;
      case 'process_payment':
        this.logger.log(`[Job] Processing payment: ${job.data.paymentId}`);
        break;
      default:
        this.logger.warn(`[Job] Unknown job type: ${job.type}`);
    }
  }

  getQueueStats() {
    const pool = this.workerPool.getStats(POOL_NAME);
    return {
      pending: this.queue.length + (pool?.pending ?? 0),
      processing: (pool?.active ?? 0) > 0,
      active: pool?.active ?? 0,
      concurrency: pool?.concurrency ?? DEFAULT_CONCURRENCY,
    };
  }
}
