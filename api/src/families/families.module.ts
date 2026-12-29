import { Module } from '@nestjs/common';
import { PatientsService } from './patients.service.js';
import { ConsentsService } from './consents.service.js';
import { FamiliesController } from './families.controller.js';
import { GuardiansService } from './guardians.service.js';

@Module({
  controllers: [FamiliesController],
  providers: [PatientsService, GuardiansService, ConsentsService],
  exports: [ConsentsService],
})
export class FamiliesModule {}
