import { Module } from '@nestjs/common';
import { DayModule } from '../day/day.module.js';
import { MeasurementsService } from './measurements.service.js';
import { QueueService } from './queue.service.js';
import { ScheduleService } from './schedule.service.js';
import { VisitsController } from './visits.controller.js';
import { VisitsService } from './visits.service.js';

@Module({
  imports: [DayModule],
  controllers: [VisitsController],
  providers: [VisitsService, ScheduleService, MeasurementsService, QueueService],
  exports: [VisitsService, ScheduleService, QueueService],
})
export class VisitsModule {}
