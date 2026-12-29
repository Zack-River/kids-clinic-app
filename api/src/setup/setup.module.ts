import { Module } from '@nestjs/common';
import { FormsService } from './forms.service.js';
import { ListsService } from './lists.service.js';
import { SetupController } from './setup.controller.js';
import { SetupService } from './setup.service.js';

@Module({
  controllers: [SetupController],
  providers: [SetupService, ListsService, FormsService],
  exports: [SetupService],
})
export class SetupModule {}
