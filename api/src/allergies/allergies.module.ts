import { Module } from '@nestjs/common';
import { AllergiesController } from './allergies.controller.js';
import { AllergiesService } from './allergies.service.js';

@Module({ controllers: [AllergiesController], providers: [AllergiesService] })
export class AllergiesModule {}
