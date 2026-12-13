import { Module } from '@nestjs/common';
import { SalesService } from './sales.service';
import { SalesController } from './sales.controller';
import { TrackingModule } from '../tracking/tracking.module';
import { DebugModule } from '../debug/debug.module';
import { PushModule } from '../push/push.module';

@Module({
  imports: [TrackingModule, DebugModule, PushModule],
  controllers: [SalesController],
  providers: [SalesService],
  exports: [SalesService],
})
export class SalesModule {}
