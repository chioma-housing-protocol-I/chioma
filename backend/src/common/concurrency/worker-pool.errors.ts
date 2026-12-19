export class WorkerPoolQueueFullError extends Error {
  constructor(name: string, maxQueueSize: number) {
    super(`Worker pool "${name}" queue is full (max ${maxQueueSize})`);
    this.name = 'WorkerPoolQueueFullError';
  }
}
