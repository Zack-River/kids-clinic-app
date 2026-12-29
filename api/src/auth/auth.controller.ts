import { Controller, Get, HttpCode, Ip, Post, Req, Res } from '@nestjs/common';
import type { FastifyReply, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { Input } from '../common/input.js';
import { AnyStaff, Public, Section } from './access.js';
import { Me, type StaffActor } from './actor.js';
import { AuthService } from './auth.service.js';
import { SessionService } from './session.service.js';

const code = z.string().regex(/^\d{6}$/);
const SignIn = z.object({ username: z.string().trim().min(1).max(50), password: z.string().min(1).max(200) });
const SecondStep = z.object({ ticket: z.string().max(100), code });
const Password = z.object({ current: z.string().min(1).max(200), next: z.string().min(10).max(200) });
const Code = z.object({ code });
const Confirm = z.object({ password: z.string().min(1).max(200) });
const Demo = z.object({ role: z.enum(['OWNER', 'MANAGER', 'DOCTOR', 'NURSE', 'RECEPTION']) });

type Reply = FastifyReply;

@Section('Sign-in')
@Controller('auth')
export class AuthController {
  constructor(
    private readonly auth: AuthService,
    private readonly sessions: SessionService,
  ) {}

  @Public('Signs a staff member in')
  @Post('sign-in')
  @HttpCode(200)
  signIn(@Input(SignIn) input: z.infer<typeof SignIn>, @Ip() ip: string, @Res({ passthrough: true }) reply: Reply) {
    return this.auth.signIn(reply, ip, input.username, input.password);
  }

  @Public('Finishes sign-in with a code from the phone')
  @Post('second-step')
  @HttpCode(204)
  secondStep(
    @Input(SecondStep) input: z.infer<typeof SecondStep>,
    @Ip() ip: string,
    @Res({ passthrough: true }) reply: Reply,
  ) {
    return this.auth.secondStep(reply, ip, input.ticket, input.code);
  }

  @Public('Enters the demo clinic in one role')
  @Post('demo')
  @HttpCode(204)
  demo(@Input(Demo) input: z.infer<typeof Demo>, @Ip() ip: string, @Res({ passthrough: true }) reply: Reply) {
    return this.auth.enterDemo(reply, ip, input.role);
  }

  @Public('Ends the session')
  @Post('sign-out')
  @HttpCode(204)
  signOut(@Req() request: FastifyRequest, @Res({ passthrough: true }) reply: Reply) {
    return this.sessions.close(request, reply);
  }

  @AnyStaff('Who is signed in, and what they may do')
  @Get('me')
  me(@Me() me: StaffActor) {
    return this.auth.me(me);
  }

  @AnyStaff('Changes your own password')
  @Post('password')
  @HttpCode(204)
  password(
    @Input(Password) input: z.infer<typeof Password>,
    @Me() me: StaffActor,
    @Res({ passthrough: true }) reply: Reply,
  ) {
    return this.auth.changePassword(reply, me, input.current, input.next);
  }

  @AnyStaff('Starts two-step sign-in and gives the picture to scan')
  @Post('two-step')
  startTwoStep(@Me() me: StaffActor) {
    return this.auth.startTwoStep(me);
  }

  @AnyStaff('Turns two-step sign-in on')
  @Post('two-step/confirm')
  @HttpCode(204)
  confirmTwoStep(@Input(Code) input: z.infer<typeof Code>, @Me() me: StaffActor) {
    return this.auth.confirmTwoStep(me, input.code);
  }

  @AnyStaff('Turns two-step sign-in off')
  @Post('two-step/stop')
  @HttpCode(204)
  stopTwoStep(@Input(Confirm) input: z.infer<typeof Confirm>, @Me() me: StaffActor) {
    return this.auth.stopTwoStep(me, input.password);
  }
}
