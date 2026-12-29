import { Injectable } from '@nestjs/common';
import { randomBytes, timingSafeEqual } from 'node:crypto';
import type { FastifyReply } from 'fastify';
import QRCode from 'qrcode';
import { AuditService } from '../audit/audit.service.js';
import { forbidden, Problem } from '../common/problem.js';
import {
  base32,
  checkPassword,
  codeAt,
  digest,
  hashPassword,
  randomToken,
  seal,
  stepAt,
  unseal,
} from '../common/secret.js';
import { AppConfig } from '../config.js';
import { DatabaseService } from '../database/database.service.js';
import { RedisService } from '../database/redis.service.js';
import type { User } from '../generated/prisma/client.js';
import type { Role } from '../generated/prisma/enums.js';
import type { StaffActor } from './actor.js';
import { permissionsOf } from './permissions.js';
import { SessionService } from './session.service.js';

const tries = 5;
const lockSeconds = 15 * 60;

@Injectable()
export class AuthService {
  constructor(
    private readonly config: AppConfig,
    private readonly database: DatabaseService,
    private readonly redis: RedisService,
    private readonly sessions: SessionService,
    private readonly audit: AuditService,
  ) {}

  /** Opens a session, or asks for the second step. */
  async signIn(reply: FastifyReply, ip: string, username: string, password: string) {
    const name = username.toLowerCase();
    // Counted before checking, so many tries at once cannot slip past the limit.
    const [forName, forAddress] = await Promise.all([
      this.redis.count(`tries:${name}`, lockSeconds),
      this.redis.count(`tries-from:${ip}`, lockSeconds),
    ]);
    if (forName > tries || forAddress > 100) throw new Problem('locked', 429);

    const user = await this.database.user.findUnique({ where: { username: name } });
    const right = await checkPassword(password, user?.passwordHash);
    if (!right || !user?.isActive) {
      await this.audit.record(this.database, { name: username.slice(0, 50), ip }, { action: 'sign_in_failed' });
      throw new Problem('wrong_sign_in', 401);
    }

    await this.redis.del(`tries:${name}`);
    if (user.twoStepConfirmedAt) {
      const ticket = randomToken();
      await this.redis.set(`two-step:${digest(ticket)}`, user.id, 'EX', 300);
      return { twoStep: true as const, ticket };
    }

    await this.enter(reply, ip, user);
    return { twoStep: false as const };
  }

  async secondStep(reply: FastifyReply, ip: string, ticket: string, code: string): Promise<void> {
    const key = `two-step:${digest(ticket)}`;
    const id = await this.redis.get(key);
    if (!id || (await this.redis.count(`${key}:tries`, 300)) > tries) throw new Problem('start_again', 401);

    const user = await this.database.user.findUniqueOrThrow({ where: { id: Number(id) } });
    if (!user.isActive || !(await this.isCodeRight(user, code))) throw new Problem('wrong_code', 401);
    await this.redis.del(key);
    await this.enter(reply, ip, user);
  }

  /** One click into the invented clinic. */
  async enterDemo(reply: FastifyReply, ip: string, role: Role): Promise<void> {
    if (!this.config.demo) throw new Problem('not_found', 404);
    const user = await this.database.user.findFirstOrThrow({ where: { role, isActive: true }, orderBy: { id: 'asc' } });
    await this.enter(reply, ip, user);
  }

  async me(actor: StaffActor) {
    const user = await this.database.user.findUniqueOrThrow({ where: { id: actor.id } });
    return {
      id: user.id,
      name: user.name,
      title: user.title,
      username: user.username,
      role: user.role,
      isPractitioner: user.isPractitioner,
      mustChangePassword: user.mustChangePassword,
      hasTwoStep: user.twoStepConfirmedAt !== null,
      can: [...permissionsOf(user)],
    };
  }

  async changePassword(reply: FastifyReply, actor: StaffActor, current: string, next: string): Promise<void> {
    this.refuseInDemo();
    const user = await this.confirmPassword(actor, current);
    if (current === next) throw new Problem('check_fields', 422, { next: 'same_as_before' });
    if (next.toLowerCase().includes(user.username)) throw new Problem('check_fields', 422, { next: 'has_your_name' });

    const passwordHash = await hashPassword(next);
    await this.database.write(async (tx) => {
      await tx.user.update({ where: { id: user.id }, data: { passwordHash, mustChangePassword: false } });
      await this.audit.record(tx, actor, { action: 'password_changed', type: 'User', id: user.id });
    });
    await this.sessions.open(reply, 'staff', user.id, passwordHash);
  }

  async startTwoStep(actor: StaffActor) {
    this.refuseInDemo();
    const user = await this.database.user.findUniqueOrThrow({ where: { id: actor.id } });
    if (user.twoStepConfirmedAt) throw new Problem('already_on', 409);

    const secret = randomBytes(20);
    const sealed = seal(secret.toString('base64'), this.config.key);
    await this.database.user.update({ where: { id: user.id }, data: { twoStepSecret: sealed } });
    const label = encodeURIComponent(`Kids Clinic:${user.username}`);
    const link = `otpauth://totp/${label}?secret=${base32(secret)}&issuer=Kids%20Clinic`;
    return { secret: base32(secret), picture: await QRCode.toDataURL(link, { margin: 1 }) };
  }

  async confirmTwoStep(actor: StaffActor, code: string): Promise<void> {
    const user = await this.database.user.findUniqueOrThrow({ where: { id: actor.id } });
    if (!user.twoStepSecret || user.twoStepConfirmedAt) throw new Problem('start_again', 409);
    if (!(await this.isCodeRight(user, code))) throw new Problem('check_fields', 422, { code: 'wrong' });
    await this.database.write(async (tx) => {
      await tx.user.update({ where: { id: user.id }, data: { twoStepConfirmedAt: new Date() } });
      await this.audit.record(tx, actor, { action: 'two_step_on', type: 'User', id: user.id });
    });
  }

  async stopTwoStep(actor: StaffActor, password: string): Promise<void> {
    this.refuseInDemo();
    await this.confirmPassword(actor, password);
    await this.database.write(async (tx) => {
      await tx.user.update({ where: { id: actor.id }, data: { twoStepSecret: null, twoStepConfirmedAt: null } });
      await this.audit.record(tx, actor, { action: 'two_step_off', type: 'User', id: actor.id });
    });
  }

  private refuseInDemo(): void {
    if (this.config.demo) throw forbidden('not_in_demo');
  }

  private async confirmPassword(actor: StaffActor, password: string): Promise<User> {
    if ((await this.redis.count(`confirm:${actor.id}`, lockSeconds)) > tries) throw new Problem('locked', 429);
    const user = await this.database.user.findUniqueOrThrow({ where: { id: actor.id } });
    if (!(await checkPassword(password, user.passwordHash))) {
      throw new Problem('check_fields', 422, { current: 'wrong' });
    }
    await this.redis.del(`confirm:${actor.id}`);
    return user;
  }

  /** Accepts the step before and after, for a phone clock that is a little off. Each code works once. */
  private async isCodeRight(user: User, code: string): Promise<boolean> {
    const secret = Buffer.from(unseal(user.twoStepSecret!, this.config.key), 'base64');
    for (const step of [stepAt(), stepAt() - 1, stepAt() + 1]) {
      if (timingSafeEqual(Buffer.from(codeAt(secret, step)), Buffer.from(code))) {
        return (await this.redis.set(`used-code:${user.id}:${step}`, 1, 'EX', 120, 'NX')) === 'OK';
      }
    }
    return false;
  }

  private async enter(reply: FastifyReply, ip: string, user: User): Promise<void> {
    await this.sessions.open(reply, 'staff', user.id, user.passwordHash);
    await this.database.user.update({ where: { id: user.id }, data: { lastLoginAt: new Date() } });
    await this.audit.record(
      this.database,
      { kind: 'staff', id: user.id, name: user.name, ip },
      { action: 'signed_in' },
    );
  }
}
