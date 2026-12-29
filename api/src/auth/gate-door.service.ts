import { createParamDecorator, type ExecutionContext, Injectable } from '@nestjs/common';
import type { FastifyReply, FastifyRequest } from 'fastify';
import { digest, randomToken } from '../common/secret.js';
import { AppConfig } from '../config.js';
import { DatabaseService } from '../database/database.service.js';

const COOKIE = 'clinic_gate';
const year = 365 * 24 * 60 * 60;

export interface GateActor {
  id: number;
  name: string;
  ip: string;
}

declare module 'fastify' {
  interface FastifyRequest {
    gate?: GateActor;
  }
}

/** The entrance screen that sends the request. */
export const AtThisGate = createParamDecorator(
  (_: unknown, context: ExecutionContext) => context.switchToHttp().getRequest<FastifyRequest>().gate,
);

/** Knows the clinic's own entrance screens by a cookie. Only its hash is kept, so the database opens no gate. */
@Injectable()
export class GateDoorService {
  constructor(
    private readonly config: AppConfig,
    private readonly database: DatabaseService,
  ) {}

  newKey(): { token: string; keyHash: string } {
    const token = randomToken();
    return { token, keyHash: digest(token) };
  }

  remember(reply: FastifyReply, token: string): void {
    reply.setCookie(COOKIE, token, {
      httpOnly: true,
      sameSite: 'strict',
      secure: this.config.cookieSecure,
      path: '/',
      maxAge: year,
    });
  }

  async gate(request: FastifyRequest): Promise<GateActor | undefined> {
    const token = request.cookies[COOKIE];
    if (!token) return undefined;
    const gate = await this.database.gate.findUnique({ where: { keyHash: digest(token) } });
    if (!gate || gate.closedAt) return undefined;
    const now = new Date();
    if (!gate.seenAt || now.getTime() - gate.seenAt.getTime() > 60_000) {
      await this.database.gate.update({ where: { id: gate.id }, data: { seenAt: now } });
    }
    return { id: gate.id, name: gate.name, ip: request.ip };
  }
}
