import { Module } from '@nestjs/common';
import { DayModule } from '../day/day.module.js';
import { FamiliesModule } from '../families/families.module.js';
import { MessagesModule } from '../messages/messages.module.js';
import { VaccinesModule } from '../vaccines/vaccines.module.js';
import { VisitsModule } from '../visits/visits.module.js';
import { PortalAccessService } from './portal-access.service.js';
import { PortalController } from './portal.controller.js';
import { PortalService } from './portal.service.js';

@Module({
  imports: [DayModule, FamiliesModule, MessagesModule, VaccinesModule, VisitsModule],
  controllers: [PortalController],
  providers: [PortalAccessService, PortalService],
})
export class PortalModule {}
