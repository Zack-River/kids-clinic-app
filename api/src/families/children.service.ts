import { Injectable } from '@nestjs/common';
import { AuditService } from '../audit/audit.service.js';
import type { StaffActor } from '../auth/actor.js';
import { latinDigits, searchable } from '../common/arabic.js';
import { isoDay, localDay } from '../common/clock.js';
import { notFound, outdated, Problem } from '../common/problem.js';
import { AppConfig } from '../config.js';
import { DatabaseService, type Tx } from '../database/database.service.js';
import { RedisService } from '../database/redis.service.js';
import type { Prisma } from '../generated/prisma/client.js';
import type { VisitStatus } from '../generated/prisma/enums.js';
import type { Archive, ChildInput, ChildSearch, ChildUpdate, HealthUpdate } from './families.schemas.js';
import { GuardiansService } from './guardians.service.js';
import { idsByName, phoneStart } from './search.js';

const contact = { select: { id: true, fullName: true, phone: true } } as const;
const summary = {
  id: true,
  fullName: true,
  birthDate: true,
  sex: true,
  archivedAt: true,
  primaryGuardian: { select: { relationship: true, guardian: contact } },
} as const satisfies Prisma.ChildSelect;

@Injectable()
export class ChildrenService {
  constructor(
    private readonly config: AppConfig,
    private readonly database: DatabaseService,
    private readonly redis: RedisService,
    private readonly audit: AuditService,
    private readonly guardians: GuardiansService,
  ) {}

  async search({ q, archived, before, size }: ChildSearch) {
    const ids = q ? await this.idsMatching(q) : undefined;
    return this.database.child.findMany({
      where: { id: { in: ids, lt: before }, archivedAt: archived === 'true' ? { not: null } : null },
      select: summary,
      orderBy: { id: 'desc' },
      take: size,
    });
  }

  /** Finds a file number, a phone, a child's name or a guardian's name. */
  private async idsMatching(q: string): Promise<number[]> {
    const typed = latinDigits(q);
    const phone = phoneStart(q, this.config.phoneCountry);
    const byPhone = async (column: 'phone' | 'secondPhone') =>
      phone
        ? this.database.guardian.findMany({
            where: { [column]: { startsWith: phone } },
            select: { id: true },
            take: 200,
          })
        : [];

    // Each lookup has its own index. One condition over both tables would read every family.
    const [byName, guardianIds, first, second] = await Promise.all([
      idsByName(this.database, 'children', q),
      idsByName(this.database, 'guardians', q),
      byPhone('phone'),
      byPhone('secondPhone'),
    ]);
    const guardians = [...guardianIds, ...first.map(({ id }) => id), ...second.map(({ id }) => id)];
    const linked = guardians.length
      ? await this.database.childGuardian.findMany({
          where: { guardianId: { in: guardians } },
          select: { childId: true },
          take: 200,
        })
      : [];
    const number = /^\d{1,9}$/.test(typed) ? [Number(typed)] : [];
    return [...new Set([...number, ...byName, ...linked.map(({ childId }) => childId)])];
  }

  async create(actor: StaffActor, input: ChildInput) {
    const { guardian, evenIfRegistered, ...fields } = input;
    this.checkBirthDate(fields.birthDate);
    if (!evenIfRegistered) await this.warnIfRegistered(fields.fullName, fields.birthDate);

    return this.database.write(async (tx) => {
      const child = await tx.child.create({ data: { ...fields, searchName: searchable(fields.fullName) } });
      await this.audit.record(tx, actor, { action: 'created', type: 'Child', id: child.id, after: fields });
      const guardianId = await this.guardians.link(tx, actor, child.id, guardian);
      await tx.child.update({ where: { id: child.id }, data: { primaryGuardianId: guardianId } });
      return { id: child.id };
    });
  }

  /** Medical background is left out for anyone who may not see it. */
  async open(actor: StaffActor, id: number) {
    const child = await this.database.child.findUnique({
      where: { id },
      include: {
        guardians: { include: { guardian: true }, orderBy: { guardianId: 'asc' } },
      },
    });
    if (!child) throw notFound();
    // One line per sitting is enough to know who looked.
    if ((await this.redis.set(`opened:${actor.id}:${id}`, 1, 'EX', 600, 'NX')) === 'OK') {
      await this.audit.record(this.database, actor, { action: 'opened', type: 'Child', id });
    }

    const { searchName: _, chronicConditions, currentMedicines, allergiesReviewedAt, guardians, ...rest } = child;
    return {
      ...rest,
      guardians: guardians.map(({ guardian, relationship, canConsent }) => ({
        id: guardian.id,
        fullName: guardian.fullName,
        phone: guardian.phone,
        secondPhone: guardian.secondPhone,
        address: guardian.address,
        version: guardian.version,
        relationship,
        canConsent,
        primary: guardian.id === child.primaryGuardianId,
      })),
      health: actor.can.has('allergy') ? { chronicConditions, currentMedicines, allergiesReviewedAt } : undefined,
    };
  }

  async update(actor: StaffActor, id: number, { version, ...input }: ChildUpdate) {
    if (input.birthDate) this.checkBirthDate(input.birthDate);
    const data = { ...input, ...(input.fullName ? { searchName: searchable(input.fullName) } : {}) };
    return this.database.write((tx) => this.save(tx, actor, id, version, data, 'changed'));
  }

  async updateHealth(actor: StaffActor, id: number, { version, ...input }: HealthUpdate) {
    return this.database.write((tx) => this.save(tx, actor, id, version, input, 'health_changed'));
  }

  async archive(actor: StaffActor, id: number, { archived, version }: Archive) {
    return this.database.write(async (tx) => {
      const open: VisitStatus[] = ['REQUESTED', 'SCHEDULED', 'CHECKED_IN', 'WITH_DOCTOR'];
      if (archived && (await tx.visit.count({ where: { childId: id, status: { in: open } } }))) {
        throw new Problem('has_open_visits', 409);
      }
      const data = { archivedAt: archived ? new Date() : null };
      return this.save(tx, actor, id, version, data, archived ? 'archived' : 'restored');
    });
  }

  /** Saves only over the version the person was looking at. */
  private async save(
    tx: Tx,
    actor: StaffActor,
    id: number,
    version: number,
    data: Prisma.ChildUncheckedUpdateManyInput,
    action: string,
  ) {
    const before = await tx.child.findUnique({ where: { id } });
    if (!before) throw notFound();
    const saved = await tx.child.updateMany({ where: { id, version }, data: { ...data, version: { increment: 1 } } });
    if (!saved.count) throw outdated();
    await this.audit.record(tx, actor, { action, type: 'Child', id, before, after: data });
    return { version: version + 1 };
  }

  private checkBirthDate(date: Date): void {
    const today = localDay(new Date(), this.config.timezone);
    const born = isoDay(date);
    if (born > today) throw new Problem('check_fields', 422, { birthDate: 'in_the_future' });
    if (Number(today.slice(0, 4)) - Number(born.slice(0, 4)) > 21) {
      throw new Problem('check_fields', 422, { birthDate: 'too_old' });
    }
  }

  /** Same birthday and same first name: probably the same child. */
  private async warnIfRegistered(fullName: string, birthDate: Date): Promise<void> {
    const [first] = searchable(fullName).split(' ');
    const matches = await this.database.child.findMany({
      where: { birthDate, OR: [{ searchName: first }, { searchName: { startsWith: `${first} ` } }] },
      select: summary,
      take: 5,
    });
    if (matches.length) throw new Problem('maybe_registered', 409, undefined, { matches });
  }
}
