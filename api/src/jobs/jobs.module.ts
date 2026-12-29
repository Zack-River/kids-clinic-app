import { Module } from '@nestjs/common';
import { ResetService } from '../demo/reset.service.js';
import { MessagesModule } from '../messages/messages.module.js';
import { JobsService } from './jobs.service.js';

@Module({ imports: [MessagesModule], providers: [JobsService, ResetService] })
export class JobsModule {}
