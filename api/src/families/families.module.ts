import { Module } from '@nestjs/common';
import { ChildrenService } from './children.service.js';
import { ConsentsService } from './consents.service.js';
import { FamiliesController } from './families.controller.js';
import { GuardiansService } from './guardians.service.js';

@Module({
  controllers: [FamiliesController],
  providers: [ChildrenService, GuardiansService, ConsentsService],
  exports: [ConsentsService],
})
export class FamiliesModule {}
