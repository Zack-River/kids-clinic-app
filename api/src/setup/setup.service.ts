import { Injectable } from '@nestjs/common';
import { AuditService } from '../audit/audit.service.js';
import type { StaffActor } from '../auth/actor.js';
import { neverInPosition, type Permission, permissions, practitionerOnly } from '../auth/permissions.js';
import { forbidden, notFound, Problem } from '../common/problem.js';
import { DatabaseService, type Tx } from '../database/database.service.js';
import { SettingsService } from '../settings/settings.service.js';
import { type Profile, profiles } from './profiles.js';
import type { PositionInput } from './setup.schemas.js';

export const inPositions = permissions.filter((one) => !neverInPosition.has(one) && !practitionerOnly.has(one));

/** Makes the app fit the place: ready-made starts, and the owner's own positions. */
@Injectable()
export class SetupService {
  constructor(
    private readonly database: DatabaseService,
    private readonly audit: AuditService,
    private readonly settings: SettingsService,
  ) {}

  profiles() {
    return Object.entries(profiles).map(([key, { name, size, patients, modules, departments, fields }]) => ({
      key,
      nameAr: name[0],
      nameEn: name[1],
      size,
      patients,
      modules,
      departments: departments.map(({ name: [nameAr, nameEn] }) => ({ nameAr, nameEn })),
      fields: fields.length,
    }));
  }

  /** Turns the right parts on and adds what is missing. It never removes or changes what is already there. */
  async apply(actor: StaffActor, key: string) {
    if (actor.role !== 'OWNER') throw forbidden('owner_only');
    if (!Object.hasOwn(profiles, key)) throw notFound();
    const { size, patients, modules, colour, departments, fields } = profiles[key];
    const { visit_fee } = await this.settings.save(actor, { size, patients, modules, colour: colour as 'teal' });
    return this.database.write(async (tx) => {
      const added = await this.fill(tx, { departments, fields }, visit_fee);
      await this.audit.record(tx, actor, {
        action: 'profile_applied',
        type: 'Settings',
        after: { profile: key, ...added },
      });
      return added;
    });
  }

  async fill(tx: Tx, { departments, fields }: Pick<Profile, 'departments' | 'fields'>, price: number) {
    const added = { departments: 0, services: 0, fields: 0 };
    const idOf = new Map<string, number>();
    for (const { name, kind, services = [] } of departments) {
      const [nameAr, nameEn] = name;
      const found = await tx.department.findUnique({ where: { kind_nameEn: { kind, nameEn } } });
      const { id } = found ?? (await tx.department.create({ data: { nameAr, nameEn, kind } }));
      if (!found) added.departments++;
      idOf.set(nameEn, id);
      const known = new Set(
        (await tx.service.findMany({ where: { departmentId: id }, select: { nameEn: true } })).map((one) => one.nameEn),
      );
      const missing = services.filter(([, en]) => !known.has(en));
      await tx.service.createMany({
        data: missing.map(([ar, en, minutes]) => ({ nameAr: ar, nameEn: en, minutes, price, departmentId: id })),
      });
      added.services += missing.length;
    }
    const known = new Set(
      (await tx.customField.findMany({ select: { place: true, nameEn: true } })).map(
        (one) => `${one.place} ${one.nameEn}`,
      ),
    );
    for (const [
      position,
      { place, name, kind, unit, range, options = [], in: inside, isMedical = true },
    ] of fields.entries()) {
      if (known.has(`${place} ${name[1]}`)) continue;
      await tx.customField.create({
        data: {
          place,
          kind,
          unit,
          position,
          isMedical,
          nameAr: name[0],
          nameEn: name[1],
          minimum: range?.[0],
          maximum: range?.[1],
          departmentId: inside ? idOf.get(inside) : null,
          options: { create: options.map(([nameAr, nameEn]) => ({ nameAr, nameEn })) },
        },
      });
      added.fields++;
    }
    return added;
  }

  async positions() {
    const rows = await this.database.position.findMany({
      include: { permissions: true, _count: { select: { staff: true } } },
      orderBy: { id: 'asc' },
    });
    return {
      choices: inPositions,
      positions: rows.map(({ permissions: given, _count, ...row }) => ({
        ...row,
        staff: _count.staff,
        permissions: given.map(({ permission }) => permission),
      })),
    };
  }

  addPosition(actor: StaffActor, { permissions: given, ...data }: PositionInput) {
    this.checkPosition(actor, given);
    return this.database.write(async (tx) => {
      const { id } = await tx.position.create({
        data: { ...data, permissions: { create: [...new Set(given)].map((permission) => ({ permission })) } },
      });
      await this.audit.record(tx, actor, {
        action: 'created',
        type: 'Position',
        id,
        after: { ...data, permissions: given },
      });
      return { id };
    });
  }

  /** Counts at once for everyone who holds it, because each request reads it again. */
  changePosition(actor: StaffActor, id: number, { permissions: given, ...data }: PositionInput): Promise<void> {
    this.checkPosition(actor, given);
    return this.database.write(async (tx) => {
      const before = await tx.position.findUnique({ where: { id }, include: { permissions: true } });
      if (!before) throw notFound();
      if (!data.isActive && (await tx.user.count({ where: { positionId: id, isActive: true } })))
        throw new Problem('position_in_use', 409);
      await tx.position.update({ where: { id }, data });
      await tx.positionPermission.deleteMany({ where: { positionId: id } });
      await tx.positionPermission.createMany({
        data: [...new Set(given)].map((permission) => ({ positionId: id, permission })),
      });
      await this.audit.record(tx, actor, {
        action: 'changed',
        type: 'Position',
        id,
        before: { ...before, permissions: before.permissions.map(({ permission }) => permission) },
        after: { ...data, permissions: given },
      });
    });
  }

  private checkPosition(actor: StaffActor, given: string[]): void {
    if (actor.role !== 'OWNER') throw forbidden('owner_only');
    if (!given.every((one) => inPositions.includes(one as Permission)))
      throw new Problem('check_fields', 422, { permissions: 'not_in_a_position' });
  }
}
