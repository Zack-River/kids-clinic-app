import { Module } from '@nestjs/common';
import { PrescriptionsController } from './prescriptions.controller.js';
import { PrescriptionsService } from './prescriptions.service.js';
import { TemplatesService } from './templates.service.js';

@Module({
  controllers: [PrescriptionsController],
  providers: [PrescriptionsService, TemplatesService],
  exports: [PrescriptionsService],
})
export class PrescriptionsModule {}
