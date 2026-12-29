import { Module } from '@nestjs/common';
import { LedgerService } from './ledger.service.js';
import { MoneyController } from './money.controller.js';
import { PaymentsService } from './payments.service.js';

@Module({
  controllers: [MoneyController],
  providers: [PaymentsService, LedgerService],
  exports: [LedgerService, PaymentsService],
})
export class MoneyModule {}
