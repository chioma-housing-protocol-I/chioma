export interface WorkerPoolOptions {
  /** Number of tasks this pool may run at the same time. */
  concurrency: number;
  /** Max tasks allowed to wait for a free worker. `undefined` = unbounded. */
  maxQueueSize?: number;
}

export const DEFAULT_WORKER_POOL_OPTIONS: WorkerPoolOptions = {
  concurrency: 4,
};

export interface WorkerPoolStats {
  name: string;
  concurrency: number;
  active: number;
  pending: number;
  completed: number;
  failed: number;
}
