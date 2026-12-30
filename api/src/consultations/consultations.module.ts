import { Module } from '@nestjs/common';
import { IllnessService } from '../illness/illness.service.js';
import { ConsultationsController } from './consultations.controller.js';
import { ConsultationsService } from './consultations.service.js';

@Module({ controllers: [ConsultationsController], providers: [ConsultationsService, IllnessService] })
export class ConsultationsModule {}
