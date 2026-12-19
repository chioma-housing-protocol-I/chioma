import { Injectable, Logger, OnModuleDestroy } from '@nestjs/common';
import {
  DEFAULT_WORKER_POOL_OPTIONS,
  WorkerPoolOptions,
  WorkerPoolStats,
} from './worker-pool.types';
import { WorkerPoolQueueFullError } from './worker-pool.errors';

interface QueuedTask {
  run: () => Promise<unknown>;
  resolve: (value: unknown) => void;
  reject: (reason: unknown) => void;
}

interface Pool {
  options: WorkerPoolOptions;
  active: number;
  queue: QueuedTask[];
  completed: number;
  failed: number;
  draining: boolean;
  idleWaiters: Array<() => void>;
}

/**
 * Generic worker pool for background async tasks.
 *
 * Each named pool runs up to `concurrency` tasks at once and queues the
 * rest, so callers get bounded parallelism for things like job processing
 * without awaiting tasks one at a time. Unlike {@link BulkheadService} —
 * which rejects work once a compartment is saturated to provide
 * backpressure for inbound requests — a worker pool is meant to eventually
 * run every task submitted to it.
 */
@Injectable()
export class WorkerPoolService implements OnModuleDestroy {
  private readonly logger = new Logger(WorkerPoolService.name);
  private readonly pools = new Map<string, Pool>();

  /**
   * Define (or redefine) the limits for a pool. Calling this is optional —
   * an unconfigured pool is created lazily with
   * {@link DEFAULT_WORKER_POOL_OPTIONS}.
   */
  configure(name: string, options: Partial<WorkerPoolOptions> = {}): void {
    const merged: WorkerPoolOptions = {
      ...DEFAULT_WORKER_POOL_OPTIONS,
      ...options,
    };
    if (merged.concurrency < 1) {
      throw new Error('Worker pool concurrency must be at least 1');
    }
    if (merged.maxQueueSize !== undefined && merged.maxQueueSize < 0) {
      throw new Error('Worker pool maxQueueSize cannot be negative');
    }

    const pool = this.getOrCreate(name);
    pool.options = merged;
    this.dispatch(name, pool);
  }

  /**
   * Queue `task` on the named pool. Resolves or rejects with the task's own
   * outcome once a worker picks it up and runs it.
   */
  submit<T>(name: string, task: () => Promise<T>): Promise<T> {
    const pool = this.getOrCreate(name);

    if (pool.draining) {
      return Promise.reject(
        new Error(
          `Worker pool "${name}" is shutting down and no longer accepts tasks`,
        ),
      );
    }
    if (
      pool.options.maxQueueSize !== undefined &&
      pool.queue.length >= pool.options.maxQueueSize
    ) {
      return Promise.reject(
        new WorkerPoolQueueFullError(name, pool.options.maxQueueSize),
      );
    }

    return new Promise<T>((resolve, reject) => {
      pool.queue.push({
        run: task,
        resolve: resolve as (value: unknown) => void,
        reject,
      });
      this.dispatch(name, pool);
    });
  }

  /** Returns a snapshot of the named pool, or `undefined` if unknown. */
  getStats(name: string): WorkerPoolStats | undefined {
    const pool = this.pools.get(name);
    return pool ? this.toStats(name, pool) : undefined;
  }

  /** Returns a snapshot of every known pool. */
  getAllStats(): WorkerPoolStats[] {
    return Array.from(this.pools.entries()).map(([name, pool]) =>
      this.toStats(name, pool),
    );
  }

  /**
   * Stops `name` from accepting new tasks and waits for its active and
   * queued tasks to finish.
   */
  async drain(name: string): Promise<void> {
    const pool = this.pools.get(name);
    if (!pool) {
      return;
    }
    pool.draining = true;
    if (pool.active === 0 && pool.queue.length === 0) {
      return;
    }
    await new Promise<void>((resolve) => pool.idleWaiters.push(resolve));
  }

  /** Drains every known pool. Invoked automatically on application shutdown. */
  async onModuleDestroy(): Promise<void> {
    await Promise.all(
      Array.from(this.pools.keys()).map((name) => this.drain(name)),
    );
  }

  private dispatch(name: string, pool: Pool): void {
    while (pool.active < pool.options.concurrency && pool.queue.length > 0) {
      const task = pool.queue.shift()!;
      pool.active++;
      task
        .run()
        .then((result) => {
          pool.completed++;
          task.resolve(result);
        })
        .catch((error) => {
          pool.failed++;
          this.logger.error(
            `Worker pool "${name}" task failed: ${(error as Error)?.message ?? error}`,
          );
          task.reject(error);
        })
        .finally(() => {
          pool.active--;
          this.dispatch(name, pool);
          this.checkIdle(pool);
        });
    }
    this.checkIdle(pool);
  }

  private checkIdle(pool: Pool): void {
    if (pool.draining && pool.active === 0 && pool.queue.length === 0) {
      const waiters = pool.idleWaiters;
      pool.idleWaiters = [];
      waiters.forEach((resolve) => resolve());
    }
  }

  private getOrCreate(name: string): Pool {
    let pool = this.pools.get(name);
    if (!pool) {
      pool = {
        options: { ...DEFAULT_WORKER_POOL_OPTIONS },
        active: 0,
        queue: [],
        completed: 0,
        failed: 0,
        draining: false,
        idleWaiters: [],
      };
      this.pools.set(name, pool);
    }
    return pool;
  }

  private toStats(name: string, pool: Pool): WorkerPoolStats {
    return {
      name,
      concurrency: pool.options.concurrency,
      active: pool.active,
      pending: pool.queue.length,
      completed: pool.completed,
      failed: pool.failed,
    };
  }
}
