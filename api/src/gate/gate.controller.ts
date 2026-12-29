import { Controller, Delete, Get, HttpCode, Ip, Param, Post, Req, Res } from '@nestjs/common';
import type { FastifyReply, FastifyRequest } from 'fastify';
import { AtGate, Can, Parents, Public, Section } from '../auth/access.js';
import { type GuardianActor, Me, type StaffActor } from '../auth/actor.js';
import { AtThisGate, type GateActor } from '../auth/gate-door.service.js';
import { Filters, Id, Input } from '../common/input.js';
import { Arrival, GateCall, NewGate, Scan, ScannedArrival, WhoIsHere } from './gate.schemas.js';
import { GateService } from './gate.service.js';
import { TrackerService } from './tracker.service.js';

@Section('Entrance')
@Controller()
export class GateController {
  constructor(
    private readonly gates: GateService,
    private readonly tracker: TrackerService,
  ) {}

  @Can('settings.manage', 'The entrance screens that are in use')
  @Get('gates')
  list() {
    return this.gates.list();
  }

  @Can('settings.manage', 'Turns this device into an entrance screen, and signs you out on it')
  @Post('gates')
  open(
    @Input(NewGate) input: NewGate,
    @Me() me: StaffActor,
    @Req() request: FastifyRequest,
    @Res({ passthrough: true }) reply: FastifyReply,
  ) {
    return this.gates.open(me, input, request, reply);
  }

  @Can('settings.manage', 'Closes an entrance screen at once, wherever it is')
  @Delete('gates/:id')
  @HttpCode(204)
  close(@Id() id: number, @Me() me: StaffActor) {
    return this.gates.close(me, id);
  }

  @AtGate('What the entrance screen shows, with a code to scan that changes')
  @Get('gate')
  state(@AtThisGate() gate: GateActor) {
    return this.gates.state(gate);
  }

  @AtGate("Finds a family by its phone and the patient's date of birth")
  @Post('gate/find')
  @HttpCode(200)
  find(@Input(WhoIsHere) input: WhoIsHere, @AtThisGate() gate: GateActor) {
    return this.gates.find(gate, input);
  }

  @AtGate('Checks the patient in, or takes a turn without a booking')
  @Post('gate/arrive')
  arrive(@Input(Arrival) input: Arrival, @Ip() ip: string) {
    return this.gates.arrive(ip, input);
  }

  @AtGate('Asks reception to come to the entrance')
  @Post('gate/call')
  @HttpCode(204)
  call(@Input(GateCall) input: GateCall, @AtThisGate() gate: GateActor) {
    return this.gates.call(gate, input);
  }

  @Can('visit.write', 'Families who wait for reception at the entrance')
  @Get('gate-calls')
  calls() {
    return this.gates.calls();
  }

  @Can('visit.write', 'Says that you are helping a family at the entrance')
  @Post('gate-calls/:id/answer')
  @HttpCode(204)
  answer(@Id() id: number, @Me() me: StaffActor) {
    return this.gates.answer(me, id);
  }

  @Parents('Your patients, after scanning the code at the entrance')
  @Get('portal/arrival')
  scanned(@Filters(Scan) { code }: Scan, @Me() me: GuardianActor) {
    return this.gates.scanned(me, code);
  }

  @Parents('Checks your patient in with the code at the entrance')
  @Post('portal/arrive')
  arriveByPhone(@Input(ScannedArrival) { code, ...input }: ScannedArrival, @Me() me: GuardianActor) {
    return this.gates.arriveByPhone(me, code, input);
  }

  @Public("One family's place in the queue, by the secret link they got. No names")
  @Get('turns/:key')
  turn(@Param('key') key: string) {
    return this.tracker.read(key);
  }
}
