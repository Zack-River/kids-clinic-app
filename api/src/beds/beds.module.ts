import { Module } from '@nestjs/common';
import { PrescriptionsModule } from '../prescriptions/prescriptions.module.js';
import { WardService } from '../ward/ward.service.js';
import { BedsController } from './beds.controller.js';
import { BedsService } from './beds.service.js';

@Module({
  imports: [PrescriptionsModule],
  controllers: [BedsController],
  providers: [BedsService, WardService],
  exports: [BedsService, WardService],
})
export class BedsModule {}
