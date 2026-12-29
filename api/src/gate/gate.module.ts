import { Module } from '@nestjs/common';
import { DayModule } from '../day/day.module.js';
import { VisitsModule } from '../visits/visits.module.js';
import { GateController } from './gate.controller.js';
import { GateService } from './gate.service.js';
import { TrackerService } from './tracker.service.js';

@Module({
  imports: [DayModule, VisitsModule],
  controllers: [GateController],
  providers: [GateService, TrackerService],
})
export class GateModule {}
