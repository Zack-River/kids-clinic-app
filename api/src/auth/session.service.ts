import { Injectable } from '@nestjs/common';
import type { FastifyReply, FastifyRequest } from 'fastify';
import { digest, randomToken } from '../common/secret.js';
import { AppConfig } from '../config.js';
import { DatabaseService } from '../database/database.service.js';
import { RedisService } from '../database/redis.service.js';
import { SettingsService } from '../settings/settings.service.js';
import type { Actor } from './actor.js';
import { permissionsOf } from './permissions.js';

export const COOKIE = 'clinic_session';
const idle = 30 * 60;
const longest = 12 * 60 * 60 * 1000;

interface Session {
  kind: Actor['kind'];
  id: number;
  stamp: string;
  opened: number;
}

const endedKey = (kind: Actor['kind'], id: number): string => `sessions-ended:${kind}:${id}`;

/** Changes when the password or phone does, which ends every older session. */
const stampOf = (secret: string): string => digest(secret).slice(0, 16);

/** Sessions live in Redis under a hash of the cookie, so a copy of Redis opens nothing. */
@Injectable()
export class SessionService {
  constructor(
    private readonly config: AppConfig,
    private readonly redis: RedisService,
    private readonly database: DatabaseService,
    private readonly settings: SettingsService,
  ) {}

  async open(reply: FastifyReply, kind: Actor['kind'], id: number, secret: string): Promise<void> {
    const token = randomToken();
    const session: Session = { kind, id, stamp: stampOf(secret), opened: Date.now() };
    await this.redis.set(`session:${digest(token)}`, JSON.stringify(session), 'EX', idle);
    reply.setCookie(COOKIE, token, { httpOnly: true, sameSite: 'strict', secure: this.config.cookieSecure, path: '/' });
  }

  async close(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const token = request.cookies[COOKIE];
    if (token) await this.redis.del(`session:${digest(token)}`);
    reply.clearCookie(COOKIE, { path: '/' });
  }

  /** Ends every session that is open now, on every device. A new sign-in works at once. */
  async closeAll(kind: Actor['kind'], id: number): Promise<void> {
    await this.redis.set(endedKey(kind, id), Date.now(), 'PX', longest);
  }

  /** Reads the person again each time, so a closed account or new role counts at once. */
  async actor(request: FastifyRequest): Promise<Actor | undefined> {
    const token = request.cookies[COOKIE];
    if (!token) return undefined;

    const stored = await this.redis.getex(`session:${digest(token)}`, 'EX', idle);
    if (!stored) return undefined;
    const session = JSON.parse(stored) as Session;
    if (Date.now() - session.opened > longest) return undefined;
    const ended = await this.redis.get(endedKey(session.kind, session.id));
    if (ended && session.opened <= Number(ended)) return undefined;

    if (session.kind === 'guardian') {
      const guardian = await this.database.guardian.findUnique({ where: { id: session.id } });
      if (!guardian || guardian.archivedAt || stampOf(guardian.phone ?? '') !== session.stamp) return undefined;
      return { kind: 'guardian', id: guardian.id, name: guardian.fullName, ip: request.ip };
    }

    const [user, open] = await Promise.all([
      this.database.user.findUnique({
        where: { id: session.id },
        include: { position: { select: { permissions: { select: { permission: true } } } } },
      }),
      this.settings.open(),
    ]);
    if (!user?.isActive || stampOf(user.passwordHash) !== session.stamp) return undefined;
    return {
      kind: 'staff',
      id: user.id,
      name: user.name,
      role: user.role,
      can: permissionsOf(
        user,
        open,
        user.position?.permissions.map(({ permission }) => permission),
      ),
      mustChangePassword: user.mustChangePassword,
      ip: request.ip,
    };
  }
}
