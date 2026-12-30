import { Controller, Get, HttpCode, Post, Put } from '@nestjs/common';
import { CacheService } from '../database/cache.service.js';
import { z } from 'zod';
import { Can, Section } from '../auth/access.js';
import { Me, type StaffActor } from '../auth/actor.js';
import { Filters, Id, Input } from '../common/input.js';
import {
  CheckItems,
  PlaceInput,
  PlanChoice,
  PlanFilter,
  SurgeryFilter,
  SurgeryInput,
  SurgeryStep,
  TeamInput,
} from './surgery.schemas.js';
import { SurgeryService } from './surgery.service.js';

const UseRange = z.object({ from: z.iso.date(), to: z.iso.date() });
type UseRange = z.infer<typeof UseRange>;

@Section('Surgery')
@Controller('surgeries')
export class SurgeryController {
  constructor(
    private readonly surgery: SurgeryService,
    private readonly cache: CacheService,
  ) {}

  @Can('surgery.read', 'Surgeries of a day, of a patient, or in one state')
  @Get()
  list(@Filters(SurgeryFilter) filter: SurgeryFilter) {
    return this.surgery.list(filter);
  }

  @Can('surgery.plan', 'The best theatre and time for everything that waits, beside first come, first served')
  @Get('plan')
  plan(@Filters(PlanFilter) filter: PlanFilter) {
    return this.surgery.plan(filter);
  }

  @Can('surgery.plan', 'Books the chosen places, all or none')
  @Post('plan')
  @HttpCode(204)
  placeAll(@Input(PlanChoice) input: PlanChoice, @Me() me: StaffActor) {
    return this.surgery.placeAll(me, input);
  }

  @Can('surgery.plan', 'How much each theatre was used')
  @Get('use')
  use(@Filters(UseRange) { from, to }: UseRange) {
    return this.cache.keep('theatreUse', [from, to], () => this.surgery.use(from, to));
  }

  @Can('surgery.read', 'One surgery, with its team and safety checklist')
  @Get(':id')
  one(@Id() id: number, @Me() me: StaffActor) {
    return this.surgery.one(me, id);
  }

  @Can('medical', 'Asks for a surgery')
  @Post()
  create(@Input(SurgeryInput) input: SurgeryInput, @Me() me: StaffActor) {
    return this.surgery.create(me, input);
  }

  @Can('surgery.plan', 'Changes the team')
  @Put(':id/team')
  @HttpCode(204)
  setTeam(@Id() id: number, @Input(TeamInput) input: TeamInput, @Me() me: StaffActor) {
    return this.surgery.setTeam(me, id, input);
  }

  @Can('surgery.plan', 'Books a theatre and a time')
  @Post(':id/place')
  @HttpCode(204)
  place(@Id() id: number, @Input(PlaceInput) input: PlaceInput, @Me() me: StaffActor) {
    return this.surgery.place(me, id, input);
  }

  @Can('surgery.team', 'Confirms lines of the safety checklist')
  @Post(':id/checks')
  @HttpCode(204)
  check(@Id() id: number, @Input(CheckItems) input: CheckItems, @Me() me: StaffActor) {
    return this.surgery.check(me, id, input);
  }

  @Can('surgery.read', 'Moves a surgery on: into the theatre, to recovery, finished, back to waiting, or cancelled')
  @Post(':id/step')
  @HttpCode(204)
  step(@Id() id: number, @Input(SurgeryStep) input: SurgeryStep, @Me() me: StaffActor) {
    return this.surgery.step(me, id, input);
  }
}
