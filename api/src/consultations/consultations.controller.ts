import { Controller, Get, HttpCode, Post, Put } from '@nestjs/common';
import { Can, Section } from '../auth/access.js';
import { Me, type StaffActor } from '../auth/actor.js';
import { Id, Input } from '../common/input.js';
import { Addendum, ConsultationsService, NoteInput, Signing } from './consultations.service.js';

@Section('Medical notes')
@Controller()
export class ConsultationsController {
  constructor(private readonly consultations: ConsultationsService) {}

  @Can('medical', "A visit's note")
  @Get('visits/:id/consultation')
  ofVisit(@Id() id: number) {
    return this.consultations.ofVisit(id);
  }

  @Can('medical', "Writes or changes a visit's note, until it is signed")
  @Put('visits/:id/consultation')
  save(@Id() id: number, @Input(NoteInput) input: NoteInput, @Me() me: StaffActor) {
    return this.consultations.save(me, id, input);
  }

  @Can('medical', "A patient's notes, newest first")
  @Get('patients/:id/history')
  history(@Id() id: number) {
    return this.consultations.history(id);
  }

  @Can('medical', 'Signs a note, which closes it')
  @Post('consultations/:id/sign')
  @HttpCode(204)
  sign(@Id() id: number, @Input(Signing) input: Signing, @Me() me: StaffActor) {
    return this.consultations.sign(me, id, input);
  }

  @Can('medical', 'Adds a later note under a signed one')
  @Post('consultations/:id/addenda')
  add(@Id() id: number, @Input(Addendum) input: Addendum, @Me() me: StaffActor) {
    return this.consultations.add(me, id, input);
  }
}
