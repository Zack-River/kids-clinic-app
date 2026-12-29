import { Controller, Get, HttpCode, Post, Put } from '@nestjs/common';
import { Can, Section } from '../auth/access.js';
import { Me, type StaffActor } from '../auth/actor.js';
import { Filters, Id, Input } from '../common/input.js';
import { LedgerService } from './ledger.service.js';
import { DayInput, Entry, Fee, Pay, Refund, VoidEntry } from './money.schemas.js';
import { PaymentsService } from './payments.service.js';

@Section('Money')
@Controller()
export class MoneyController {
  constructor(
    private readonly payments: PaymentsService,
    private readonly ledger: LedgerService,
  ) {}

  @Can('money.take', 'What each visit of a day has paid and still owes')
  @Get('money/balances')
  balances(@Filters(DayInput) input: DayInput) {
    return this.payments.balances(input);
  }

  @Can('money.take', "A visit's fee and payments")
  @Get('visits/:id/payments')
  ofVisit(@Id() id: number) {
    return this.payments.ofVisit(id);
  }

  @Can('money.take', 'Takes a payment, whole or part')
  @Post('visits/:id/payments')
  pay(@Id() id: number, @Input(Pay) input: Pay, @Me() me: StaffActor) {
    return this.payments.pay(me, { visitId: id }, input);
  }

  @Can('ledger.write', "Changes a visit's fee, with a reason")
  @Put('visits/:id/fee')
  @HttpCode(204)
  setFee(@Id() id: number, @Input(Fee) input: Fee, @Me() me: StaffActor) {
    return this.payments.setFee(me, id, input);
  }

  @Can('money.take', 'Gives a payment back')
  @Post('payments/:id/refund')
  refund(@Id() id: number, @Input(Refund) input: Refund, @Me() me: StaffActor) {
    return this.payments.refund(me, id, input);
  }

  @Can('money.take', 'A receipt ready to print')
  @Get('payments/:id/receipt')
  receipt(@Id() id: number) {
    return this.payments.receipt(id);
  }

  @Can('ledger.write', 'Adds other income or a cost')
  @Post('ledger')
  add(@Input(Entry) input: Entry, @Me() me: StaffActor) {
    return this.ledger.add(me, input);
  }

  @Can('ledger.write', 'Crosses out an entry')
  @Post('ledger/:id/void')
  @HttpCode(204)
  void(@Id() id: number, @Input(VoidEntry) input: VoidEntry, @Me() me: StaffActor) {
    return this.ledger.void(me, id, input);
  }
}
