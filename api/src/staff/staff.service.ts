import { Injectable } from '@nestjs/common';
import { randomBytes } from 'node:crypto';
import { AuditService } from '../audit/audit.service.js';
import { SessionService } from '../auth/session.service.js';
import type { StaffActor } from '../auth/actor.js';
import { forbidden, notFound, Problem } from '../common/problem.js';
import { hashPassword } from '../common/secret.js';
import { DatabaseService, type Tx } from '../database/database.service.js';
import type { User } from '../generated/prisma/client.js';
import type { StaffInput, StaffUpdate } from './staff.schemas.js';

const shown = {
  id: true,
  role: true,
  name: true,
  title: true,
  licenseNumber: true,
  username: true,
  isPractitioner: true,
  isActive: true,
  mustChangePassword: true,
  twoStepConfirmedAt: true,
  lastLoginAt: true,
  departmentId: true,
  positionId: true,
} as const;

@Injectable()
export class StaffService {
  constructor(
    private readonly database: DatabaseService,
    private readonly audit: AuditService,
    private readonly sessions: SessionService,
  ) {}

  list() {
    return this.database.user.findMany({ select: shown, orderBy: [{ isActive: 'desc' }, { id: 'asc' }] });
  }

  names() {
    return this.database.user.findMany({
      where: { isActive: true },
      select: { id: true, name: true, title: true, role: true },
      orderBy: { name: 'asc' },
      take: 5000,
    });
  }

  /** The names a booking screen needs, and nothing else about them. */
  doctors() {
    return this.database.user.findMany({
      where: { isPractitioner: true, isActive: true },
      select: {
        id: true,
        name: true,
        title: true,
        department: { select: { id: true, nameAr: true, nameEn: true } },
      },
      orderBy: { id: 'asc' },
    });
  }

  async create(actor: StaffActor, input: StaffInput) {
    this.check(actor, input);
    const password = randomBytes(9).toString('base64url');
    const passwordHash = await hashPassword(password);
    const user = await this.database.write(async (tx) => {
      await this.checkPlace(tx, input);
      const created = await tx.user.create({ data: { ...input, passwordHash }, select: shown });
      await this.audit.record(tx, actor, { action: 'created', type: 'User', id: created.id, after: input });
      return created;
    });
    return { user, password };
  }

  async update(actor: StaffActor, id: number, input: StaffUpdate) {
    return this.database.write(async (tx) => {
      const before = await this.find(tx, actor, id);
      const after = { ...before, ...input };
      this.check(actor, after);
      await this.checkPlace(tx, after);
      if (id === actor.id && !after.isActive) throw new Problem('not_yourself');
      if (before.role === 'OWNER' && (after.role !== 'OWNER' || !after.isActive)) await this.keepOneOwner(tx, id);

      const user = await tx.user.update({ where: { id }, data: input, select: shown });
      await this.audit.record(tx, actor, { action: 'changed', type: 'User', id, before, after: input });
      return user;
    });
  }

  /** A new first password, shown once. It also ends two-step sign-in, for a lost phone. */
  async resetSignIn(actor: StaffActor, id: number) {
    if (id === actor.id) throw new Problem('not_yourself');
    const password = randomBytes(9).toString('base64url');
    const passwordHash = await hashPassword(password);
    await this.database.write(async (tx) => {
      await this.find(tx, actor, id);
      const data = { passwordHash, mustChangePassword: true, twoStepSecret: null, twoStepConfirmedAt: null };
      await tx.user.update({ where: { id }, data });
      await this.audit.record(tx, actor, { action: 'sign_in_reset', type: 'User', id });
    });
    return { password };
  }

  /** For a lost phone or a shared computer. The account itself stays open. */
  async signOut(actor: StaffActor, id: number): Promise<void> {
    if (id === actor.id) throw new Problem('not_yourself');
    await this.database.write(async (tx) => {
      await this.find(tx, actor, id);
      await this.audit.record(tx, actor, { action: 'signed_out', type: 'User', id });
    });
    await this.sessions.closeAll('staff', id);
  }

  private async find(tx: Tx, actor: StaffActor, id: number): Promise<User> {
    const user = await tx.user.findUnique({ where: { id } });
    if (!user) throw notFound();
    if (user.role === 'OWNER' && actor.role !== 'OWNER') throw forbidden('owner_only');
    return user;
  }

  private check(actor: StaffActor, user: Pick<User, 'role' | 'isPractitioner'>): void {
    if (user.role === 'OWNER' && actor.role !== 'OWNER') throw forbidden('owner_only');
    const allowed = user.role === 'DOCTOR' ? user.isPractitioner : user.role === 'OWNER' || !user.isPractitioner;
    if (!allowed) throw new Problem('check_fields', 422, { isPractitioner: 'does_not_fit_role' });
  }

  /** An owner always holds every owner's right, so a position is only for others. */
  private async checkPlace(tx: Tx, user: { role: string; departmentId?: number | null; positionId?: number | null }) {
    if (user.departmentId && !(await tx.department.count({ where: { id: user.departmentId } })))
      throw new Problem('check_fields', 422, { departmentId: 'wrong_department' });
    if (!user.positionId) return;
    const position = await tx.position.findUnique({ where: { id: user.positionId } });
    if (user.role === 'OWNER' || !position?.isActive)
      throw new Problem('check_fields', 422, { positionId: 'does_not_fit_role' });
  }

  /** Locks every owner first, so two owners cannot remove each other at the same moment. */
  private async keepOneOwner(tx: Tx, id: number): Promise<void> {
    const owners = await tx.$queryRaw<{ id: number }[]>`
      SELECT id FROM users WHERE role = 'OWNER' AND is_active = 1 ORDER BY id FOR UPDATE`;
    if (!owners.some((owner) => Number(owner.id) !== id)) throw new Problem('last_owner');
  }
}
