import { Module } from '@nestjs/common';
import { VaccineScheduleService } from './schedule.service.js';
import { StockService } from './stock.service.js';
import { VaccinationsService } from './vaccinations.service.js';
import { VaccinesController } from './vaccines.controller.js';

@Module({
  controllers: [VaccinesController],
  providers: [VaccinationsService, VaccineScheduleService, StockService],
  exports: [VaccinationsService, VaccineScheduleService, StockService],
})
export class VaccinesModule {}
