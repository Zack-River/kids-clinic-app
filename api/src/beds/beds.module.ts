import { Module } from '@nestjs/common';
import { PrescriptionsModule } from '../prescriptions/prescriptions.module.js';
import { DiseaseController } from '../ward/disease.controller.js';
import { DiseaseService } from '../ward/disease.service.js';
import { WardService } from '../ward/ward.service.js';
import { BedsController } from './beds.controller.js';
import { BedsService } from './beds.service.js';

@Module({
  imports: [PrescriptionsModule],
  controllers: [BedsController, DiseaseController],
  providers: [BedsService, WardService, DiseaseService],
  exports: [BedsService, WardService],
})
export class BedsModule {}
