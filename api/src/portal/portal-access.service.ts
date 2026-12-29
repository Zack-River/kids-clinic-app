import { Injectable, Logger } from '@nestjs/common';
import type { FastifyReply } from 'fastify';
import { createHmac, randomInt, timingSafeEqual } from 'node:crypto';
import { AuditService } from '../audit/audit.service.js';
import type { StaffActor } from '../auth/actor.js';
import { SessionService } from '../auth/session.service.js';
import { phone as readPhone } from '../common/arabic.js';
import { notFound, Problem } from '../common/problem.js';
import { AppConfig } from '../config.js';
import { DatabaseService } from '../database/database.service.js';
import { RedisService } from '../database/redis.service.js';
import { Sender } from '../messages/sender.js';
import { SettingsService } from '../settings/settings.service.js';

const minutes = 10;
const period = 15 * 60;
const tries = 5;

/** Parents have no password: a short code proves the phone is theirs. */
@Injectable()
export class PortalAccessService {
  constructor(
    private readonly config: AppConfig,
    private readonly database: DatabaseService,
    private readonly redis: RedisService,
    private readonly sessions: SessionService,
    private readonly audit: AuditService,
    private readonly settings: SettingsService,
    private readonly sender: Sender,
  ) {}

  /** Answers the same way and at the same speed whether or not the phone is known. */
  async askForCode(ip: string, typed: string): Promise<void> {
    const phone = readPhone(typed, this.config.phoneCountry);
    if (!phone) throw new Problem('check_fields', 422, { phone: 'not_a_phone' });
    const [forPhone, forAddress] = await Promise.all([
      this.redis.count(`code-asks:${this.mark(phone)}`, period),
      this.redis.count(`code-asks-from:${ip}`, period),
    ]);
    if (forPhone > 3 || forAddress > 30) throw new Problem('too_many_requests', 429);
    this.sendCode(phone).catch((error: Error) => new Logger('Portal').warn(`Code not sent: ${error.message}`));
  }

  /** For reception to read out to a parent who stands at the desk or is known on the phone. */
  async codeAtDesk(actor: StaffActor, guardianId: number) {
    const guardian = await this.database.guardian.findUnique({ where: { id: guardianId } });
    if (!guardian || guardian.archivedAt) throw notFound();
    if (!guardian.phone) throw new Problem('no_phone', 409);
    const code = await this.makeCode(guardian.phone);
    await this.audit.record(this.database, actor, { action: 'portal_code_made', type: 'Guardian', id: guardianId });
    return { code, minutes };
  }

  async signIn(reply: FastifyReply, ip: string, typed: string, code: string): Promise<void> {
    const phone = readPhone(typed, this.config.phoneCountry);
    const key = this.key(phone ?? '');
    const [used, forAddress] = await Promise.all([
      this.redis.count(`${key}:tries`, minutes * 60),
      this.redis.count(`code-tries-from:${ip}`, period),
    ]);
    if (forAddress > 60) throw new Problem('locked', 429);
    if (used > tries) await this.redis.del(key);
    const stored = await this.redis.get(key);
    const right =
      stored !== null && phone !== null && timingSafeEqual(Buffer.from(stored), Buffer.from(this.mark(phone + code)));
    // Deleting says how many it deleted, so of two uses at once only one passes.
    if (!right || (await this.redis.del(key)) !== 1) throw new Problem('wrong_code', 401);

    const guardian = await this.database.guardian.findUnique({ where: { phone } });
    if (!guardian || guardian.archivedAt) throw new Problem('wrong_code', 401);
    await this.enter(reply, ip, guardian);
  }

  async enterDemo(reply: FastifyReply, ip: string): Promise<void> {
    if (!this.config.demo) throw notFound();
    const guardian = await this.database.guardian.findFirstOrThrow({
      where: { phone: { not: null } },
      orderBy: { id: 'asc' },
    });
    await this.enter(reply, ip, guardian);
  }

  private async enter(
    reply: FastifyReply,
    ip: string,
    guardian: { id: number; fullName: string; phone: string | null },
  ): Promise<void> {
    await this.sessions.open(reply, 'guardian', guardian.id, guardian.phone!);
    const who = { kind: 'guardian' as const, id: guardian.id, name: guardian.fullName, ip };
    await this.audit.record(this.database, who, { action: 'signed_in' });
  }

  private async sendCode(phone: string): Promise<void> {
    if (!this.sender.ready || !(await this.database.guardian.count({ where: { phone, archivedAt: null } }))) return;
    const code = await this.makeCode(phone);
    const { clinic_name } = await this.settings.read();
    await this.sender.send({
      to: phone,
      text: `${clinic_name}: رمز الدخول ${code}. لا تشاركه مع أحد.`,
      key: `code:${this.mark(phone + code)}`,
    });
  }

  private async makeCode(phone: string): Promise<string> {
    const code = String(randomInt(1_000_000)).padStart(6, '0');
    const key = this.key(phone);
    await this.redis
      .multi()
      .set(key, this.mark(phone + code), 'EX', minutes * 60)
      .del(`${key}:tries`)
      .exec();
    return code;
  }

  private key = (phone: string) => `portal-code:${this.mark(phone)}`;
  /** Needs the clinic's key, so a copy of Redis gives away neither phones nor codes. */
  private mark = (text: string) => createHmac('sha256', this.config.key).update(text).digest('hex');
}
