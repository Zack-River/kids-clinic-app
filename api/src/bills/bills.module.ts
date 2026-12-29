import { Controller, Delete, Get, HttpCode, Module, Post } from '@nestjs/common';
import { Can, Section } from '../auth/access.js';
import { Me, type StaffActor } from '../auth/actor.js';
import { Filters, Id, Input } from '../common/input.js';
import { MoneyModule } from '../money/money.module.js';
import { Pay } from '../money/money.schemas.js';
import { PaymentsService } from '../money/payments.service.js';
import {
  BillFilter,
  BillInput,
  BillsService,
  ClaimInput,
  IssueInput,
  LineInput,
  PolicyInput,
  VoidBill,
} from './bills.service.js';

@Section('Bills')
@Controller()
export class BillsController {
  constructor(
    private readonly bills: BillsService,
    private readonly payments: PaymentsService,
  ) {}

  @Can('bill.write', 'Bills by state, claim or patient, newest first')
  @Get('bills')
  list(@Filters(BillFilter) filter: BillFilter) {
    return this.bills.list(filter);
  }

  @Can('bill.write', 'One bill. While open, it follows the stay')
  @Get('bills/:id')
  one(@Id() id: number) {
    return this.bills.one(id);
  }

  @Can('bill.write', 'Opens a bill for a stay or a patient')
  @Post('bills')
  create(@Input(BillInput) input: BillInput, @Me() me: StaffActor) {
    return this.bills.create(me, input);
  }

  @Can('bill.write', 'Adds a line by hand')
  @Post('bills/:id/lines')
  addLine(@Id() id: number, @Input(LineInput) input: LineInput, @Me() me: StaffActor) {
    return this.bills.addLine(me, id, input);
  }

  @Can('bill.write', 'Removes a line that was added by hand')
  @Delete('bills/:id/lines/:line')
  @HttpCode(204)
  removeLine(@Id() id: number, @Id('line') line: number, @Me() me: StaffActor) {
    return this.bills.removeLine(me, id, line);
  }

  @Can('bill.write', 'Fixes the bill, after the patient has left')
  @Post('bills/:id/issue')
  @HttpCode(204)
  issue(@Id() id: number, @Input(IssueInput) input: IssueInput, @Me() me: StaffActor) {
    return this.bills.issue(me, id, input);
  }

  @Can('ledger.write', 'Cancels a bill that nothing was paid on')
  @Post('bills/:id/void')
  @HttpCode(204)
  void(@Id() id: number, @Input(VoidBill) input: VoidBill, @Me() me: StaffActor) {
    return this.bills.void(me, id, input);
  }

  @Can('ledger.write', "Follows the insurer's part: sent, paid or refused")
  @Post('bills/:id/claim')
  @HttpCode(204)
  claim(@Id() id: number, @Input(ClaimInput) input: ClaimInput, @Me() me: StaffActor) {
    return this.bills.claim(me, id, input);
  }

  @Can('bill.write', "Takes the patient's part, whole or in pieces")
  @Post('bills/:id/payments')
  pay(@Id() id: number, @Input(Pay) input: Pay, @Me() me: StaffActor) {
    return this.payments.pay(me, { billId: id }, input);
  }

  @Can('bill.write', "A patient's insurance")
  @Get('patients/:id/policies')
  policies(@Id() id: number) {
    return this.bills.policies(id);
  }

  @Can('bill.write', 'Adds insurance for a patient')
  @Post('patients/:id/policies')
  addPolicy(@Id() id: number, @Input(PolicyInput) input: PolicyInput, @Me() me: StaffActor) {
    return this.bills.addPolicy(me, id, input);
  }
}

@Module({ imports: [MoneyModule], controllers: [BillsController], providers: [BillsService] })
export class BillsModule {}
