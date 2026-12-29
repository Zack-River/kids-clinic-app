import { Controller, Get, HttpCode, Ip, Post, Req, Res } from '@nestjs/common';
import type { FastifyReply, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { Can, Parents, Public, Section } from '../auth/access.js';
import { type GuardianActor, Me, type StaffActor } from '../auth/actor.js';
import { SessionService } from '../auth/session.service.js';
import { Filters, Id, id, Input, optionalText, text } from '../common/input.js';
import { PortalAccessService } from './portal-access.service.js';
import { PortalService } from './portal.service.js';

const AskForCode = z.object({ phone: text(30) });
type AskForCode = z.infer<typeof AskForCode>;
const EnterCode = z.object({
  phone: text(30),
  code: z
    .string()
    .trim()
    .regex(/^\d{6}$/),
});
type EnterCode = z.infer<typeof EnterCode>;
const Day = z.object({ day: z.iso.date() });
type Day = z.infer<typeof Day>;
const VisitRequest = z.object({
  childId: id,
  doctorId: id,
  startsAt: z.iso.datetime({ offset: true }).transform((value) => new Date(value)),
  note: optionalText(500),
});
export type VisitRequest = z.infer<typeof VisitRequest>;

@Section('Parents')
@Controller()
export class PortalController {
  constructor(
    private readonly access: PortalAccessService,
    private readonly portal: PortalService,
    private readonly sessions: SessionService,
  ) {}

  @Public('Sends a sign-in code to a registered phone')
  @Post('portal/code')
  @HttpCode(204)
  askForCode(@Input(AskForCode) { phone }: AskForCode, @Ip() ip: string) {
    return this.access.askForCode(ip, phone);
  }

  @Public('Signs a parent in with a code')
  @Post('portal/sign-in')
  @HttpCode(204)
  signIn(
    @Input(EnterCode) { phone, code }: EnterCode,
    @Ip() ip: string,
    @Res({ passthrough: true }) reply: FastifyReply,
  ) {
    return this.access.signIn(reply, ip, phone, code);
  }

  @Public('Enters the invented clinic as a parent, in demo mode only')
  @Post('portal/demo')
  @HttpCode(204)
  demo(@Ip() ip: string, @Res({ passthrough: true }) reply: FastifyReply) {
    return this.access.enterDemo(reply, ip);
  }

  @Can('family.write', 'Makes a sign-in code to read out to a parent')
  @Post('guardians/:id/portal-code')
  codeAtDesk(@Id() guardianId: number, @Me() me: StaffActor) {
    return this.access.codeAtDesk(me, guardianId);
  }

  @Parents('Signs out')
  @Post('portal/sign-out')
  @HttpCode(204)
  signOut(@Req() request: FastifyRequest, @Res({ passthrough: true }) reply: FastifyReply) {
    return this.sessions.close(request, reply);
  }

  @Parents('Your name and children')
  @Get('portal/me')
  me(@Me() me: GuardianActor) {
    return this.portal.me(me);
  }

  @Parents("One child's visits and vaccines")
  @Get('portal/children/:id')
  child(@Id() childId: number, @Me() me: GuardianActor) {
    return this.portal.child(me, childId);
  }

  @Parents('The doctors of the clinic')
  @Get('portal/doctors')
  doctors() {
    return this.portal.doctors();
  }

  @Parents("A doctor's free times on a day")
  @Get('portal/doctors/:id/free-times')
  freeTimes(@Id() doctorId: number, @Filters(Day) { day }: Day) {
    return this.portal.freeTimes(doctorId, day);
  }

  @Parents('Asks for a visit at a free time')
  @Post('portal/visits')
  request(@Input(VisitRequest) input: VisitRequest, @Me() me: GuardianActor) {
    return this.portal.request(me, input);
  }

  @Parents('Cancels a coming visit')
  @Post('portal/visits/:id/cancel')
  @HttpCode(204)
  cancel(@Id() visitId: number, @Me() me: GuardianActor) {
    return this.portal.cancel(me, visitId);
  }

  @Parents('Agrees to reminders for a child')
  @Post('portal/children/:id/reminders')
  allow(@Id() childId: number, @Me() me: GuardianActor) {
    return this.portal.allowReminders(me, childId);
  }

  @Parents('Stops reminders for a child')
  @Post('portal/children/:id/reminders/stop')
  @HttpCode(204)
  stop(@Id() childId: number, @Me() me: GuardianActor) {
    return this.portal.stopReminders(me, childId);
  }
}
