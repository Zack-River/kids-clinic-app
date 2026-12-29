import { Controller, Get, HttpCode, Module, Post } from '@nestjs/common';
import { Can, Section } from '../auth/access.js';
import { Me, type StaffActor } from '../auth/actor.js';
import { BedsModule } from '../beds/beds.module.js';
import { SignsInput } from '../beds/beds.schemas.js';
import { Id, Input } from '../common/input.js';
import { Arrival, Close, EmergencyService, Identify, Take, Triage } from './emergency.service.js';

@Section('Emergency')
@Controller('emergency')
export class EmergencyController {
  constructor(private readonly emergency: EmergencyService) {}

  @Can('er.arrive', 'Everyone in emergency, the next one first')
  @Get()
  board() {
    return this.emergency.board();
  }

  @Can('er.care', 'How many were seen in time, for each level')
  @Get('quality')
  quality() {
    return this.emergency.quality();
  }

  @Can('er.care', 'One case, with its signs')
  @Get(':id')
  one(@Id() id: number) {
    return this.emergency.one(id);
  }

  @Can('er.arrive', 'Someone arrives, known or not')
  @Post()
  arrive(@Input(Arrival) input: Arrival, @Me() me: StaffActor) {
    return this.emergency.arrive(me, input);
  }

  @Can('er.care', 'Sets how urgent it is, after the signs')
  @Post(':id/triage')
  @HttpCode(200)
  triage(@Id() id: number, @Input(Triage) input: Triage, @Me() me: StaffActor) {
    return this.emergency.triage(me, id, input);
  }

  @Can('er.care', 'Writes down the vital signs')
  @Post(':id/signs')
  addSigns(@Id() id: number, @Input(SignsInput) input: SignsInput, @Me() me: StaffActor) {
    return this.emergency.addSigns(me, id, input);
  }

  @Can('er.arrive', 'Says who an unknown patient is')
  @Post(':id/identify')
  @HttpCode(204)
  identify(@Id() id: number, @Input(Identify) input: Identify, @Me() me: StaffActor) {
    return this.emergency.identify(me, id, input);
  }

  @Can('medical', 'A doctor begins the care')
  @Post(':id/take')
  @HttpCode(204)
  take(@Id() id: number, @Input(Take) input: Take, @Me() me: StaffActor) {
    return this.emergency.take(me, id, input);
  }

  @Can('medical', 'Ends the case: home, a bed, another hospital, left, or died')
  @Post(':id/close')
  @HttpCode(200)
  close(@Id() id: number, @Input(Close) input: Close, @Me() me: StaffActor) {
    return this.emergency.close(me, id, input);
  }
}

@Module({ imports: [BedsModule], controllers: [EmergencyController], providers: [EmergencyService] })
export class EmergencyModule {}
