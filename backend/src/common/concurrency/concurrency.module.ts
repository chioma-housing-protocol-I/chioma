import { Global, Module } from '@nestjs/common';
import { WorkerPoolService } from './worker-pool.service';

/**
 * Makes concurrency-control primitives (currently the async task worker
 * pool) globally available so any feature module can inject them without
 * re-importing.
 */
@Global()
@Module({
  providers: [WorkerPoolService],
  exports: [WorkerPoolService],
})
export class ConcurrencyModule {}
