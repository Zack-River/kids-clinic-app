import { Controller, Get, HttpCode, Post, Put } from '@nestjs/common';
import { CacheService } from '../database/cache.service.js';
import { Can, Section } from '../auth/access.js';
import { Me, type StaffActor } from '../auth/actor.js';
import { Filters, Id, Input } from '../common/input.js';
import { VaccineScheduleService } from './schedule.service.js';
import { StockService } from './stock.service.js';
import { VaccinationsService } from './vaccinations.service.js';
import {
  Approval,
  Elsewhere,
  Give,
  LateFilter,
  Receive,
  ScheduleInput,
  StockChange,
  VaccineInput,
  Void,
} from './vaccines.schemas.js';

@Section('Vaccines')
@Controller()
export class VaccinesController {
  constructor(
    private readonly vaccinations: VaccinationsService,
    private readonly schedule: VaccineScheduleService,
    private readonly stock: StockService,
    private readonly cache: CacheService,
  ) {}

  @Can('vaccine.read', "A patient's vaccine card and next doses")
  @Get('patients/:id/vaccines')
  card(@Id() id: number) {
    return this.vaccinations.card(id);
  }

  @Can('vaccine.read', 'The fewest visits that give a patient every missing dose, and why each is on its day')
  @Get('patients/:id/vaccines/plan')
  plan(@Id() id: number) {
    return this.vaccinations.plan(id);
  }

  @Can('vaccine.give', 'Gives a dose from a batch in stock')
  @Post('patients/:id/vaccines')
  give(@Id() id: number, @Input(Give) input: Give, @Me() me: StaffActor) {
    return this.vaccinations.give(me, id, input);
  }

  @Can('vaccine.give', "Copies a dose from the family's card")
  @Post('patients/:id/vaccines/elsewhere')
  elsewhere(@Id() id: number, @Input(Elsewhere) input: Elsewhere, @Me() me: StaffActor) {
    return this.vaccinations.recordElsewhere(me, id, input);
  }

  @Can('vaccine.give', 'Crosses out a dose recorded by mistake')
  @Post('vaccinations/:id/void')
  @HttpCode(204)
  void(@Id() id: number, @Input(Void) input: Void, @Me() me: StaffActor) {
    return this.vaccinations.void(me, id, input);
  }

  @Can('vaccine.read', 'Patients who are late for a dose')
  @Get('vaccines/late')
  late(@Filters(LateFilter) filter: LateFilter) {
    return this.cache.keep('lateVaccines', filter, () => this.vaccinations.late(filter));
  }

  @Can('vaccine.read', 'Vaccines and every version of their schedule')
  @Get('vaccines')
  list() {
    return this.schedule.list();
  }

  @Can('catalogue.write', 'Adds a vaccine')
  @Post('vaccines')
  addVaccine(@Input(VaccineInput) input: VaccineInput, @Me() me: StaffActor) {
    return this.schedule.addVaccine(me, input);
  }

  @Can('rules.approve', 'Writes a version of a schedule, not yet approved')
  @Put('vaccines/:id/schedule')
  @HttpCode(204)
  saveSchedule(@Id() id: number, @Input(ScheduleInput) input: ScheduleInput, @Me() me: StaffActor) {
    return this.schedule.saveSchedule(me, id, input);
  }

  @Can('rules.approve', 'Approves a version of a schedule, so due dates use it')
  @Post('vaccines/:id/schedule/approve')
  @HttpCode(204)
  approve(@Id() id: number, @Input(Approval) input: Approval, @Me() me: StaffActor) {
    return this.schedule.approve(me, id, input);
  }

  @Can('vaccine.read', 'Stock, with what is low, expiring or expired')
  @Get('stock')
  stockList() {
    return this.stock.list();
  }

  @Can('stock.write', 'Every change to one batch')
  @Get('stock/:id/moves')
  history(@Id() id: number) {
    return this.stock.history(id);
  }

  @Can('stock.write', 'Receives a delivery')
  @Post('stock')
  receive(@Input(Receive) input: Receive, @Me() me: StaffActor) {
    return this.stock.receive(me, input);
  }

  @Can('stock.write', 'Records waste, expiry or a count')
  @Post('stock/:id/moves')
  change(@Id() id: number, @Input(StockChange) input: StockChange, @Me() me: StaffActor) {
    return this.stock.change(me, id, input);
  }
}
