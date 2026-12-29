import { SystemModule } from './system/system.module.js';
import { Module } from '@nestjs/common';
import { APP_FILTER } from '@nestjs/core';
import { AllergiesModule } from './allergies/allergies.module.js';
import { AuditModule } from './audit/audit.module.js';
import { AuthModule } from './auth/auth.module.js';
import { BedsModule } from './beds/beds.module.js';
import { BillsModule } from './bills/bills.module.js';
import { EmergencyModule } from './emergency/emergency.module.js';
import { SurgeryModule } from './surgery/surgery.module.js';
import { OrdersModule } from './orders/orders.module.js';
import { CatalogueModule } from './catalogue/catalogue.module.js';
import { ProblemFilter } from './common/problem.filter.js';
import { ConsultationsModule } from './consultations/consultations.module.js';
import { DayModule } from './day/day.module.js';
import { DatabaseModule } from './database/database.module.js';
import { FamiliesModule } from './families/families.module.js';
import { FilesModule } from './files/files.module.js';
import { GateModule } from './gate/gate.module.js';
import { GrowthModule } from './growth/growth.module.js';
import { HealthController } from './health/health.controller.js';
import { JobsModule } from './jobs/jobs.module.js';
import { MessagesModule } from './messages/messages.module.js';
import { MoneyModule } from './money/money.module.js';
import { PortalModule } from './portal/portal.module.js';
import { PrescriptionsModule } from './prescriptions/prescriptions.module.js';
import { ReportsModule } from './reports/reports.module.js';
import { SetupModule } from './setup/setup.module.js';
import { SettingsModule } from './settings/settings.module.js';
import { StaffModule } from './staff/staff.module.js';
import { VaccinesModule } from './vaccines/vaccines.module.js';
import { VisitsModule } from './visits/visits.module.js';
import { WarningsModule } from './warnings/warnings.module.js';

@Module({
  imports: [
    SystemModule,
    DatabaseModule,
    AuditModule,
    AuthModule,
    SettingsModule,
    SetupModule,
    StaffModule,
    FamiliesModule,
    AllergiesModule,
    FilesModule,
    DayModule,
    VisitsModule,
    GateModule,
    ConsultationsModule,
    CatalogueModule,
    PrescriptionsModule,
    VaccinesModule,
    GrowthModule,
    WarningsModule,
    BedsModule,
    SurgeryModule,
    EmergencyModule,
    OrdersModule,
    MoneyModule,
    BillsModule,
    ReportsModule,
    MessagesModule,
    PortalModule,
    JobsModule,
  ],
  controllers: [HealthController],
  providers: [{ provide: APP_FILTER, useClass: ProblemFilter }],
})
export class AppModule {}
