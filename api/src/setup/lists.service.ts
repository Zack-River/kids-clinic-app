import { Injectable } from '@nestjs/common';
import { AuditService } from '../audit/audit.service.js';
import type { StaffActor } from '../auth/actor.js';
import { checked } from '../common/input.js';
import type { z } from 'zod';
import { notFound, Problem } from '../common/problem.js';
import { DatabaseService, type Tx } from '../database/database.service.js';
import type { DepartmentKind } from '../generated/prisma/enums.js';
import { type BedsInput, type ListName, listNames, lists, type NeedsInput, starts } from './setup.schemas.js';

type Values = Record<string, unknown>;
/** The few calls that every list needs, the same for each table. */
interface Rows {
  findMany(query: object): Promise<object[]>;
  findUnique(query: object): Promise<Record<string, unknown> | null>;
  create(query: object): Promise<{ id: number }>;
  update(query: object): Promise<object>;
}

const tables = {
  departments: 'department',
  services: 'service',
  rooms: 'room',
  theatres: 'theatre',
  equipment: 'equipment',
  procedures: 'procedure',
  tests: 'testType',
  diseases: 'disease',
  insurers: 'insurer',
} as const satisfies Record<ListName, string>;
const more: Partial<Record<ListName, object>> = {
  rooms: { beds: { select: { id: true, label: true, state: true }, orderBy: { id: 'asc' } } },
  procedures: { equipment: { select: { equipment: true } } },
};
/** A room stands in a ward, and a theatre in an operating department. */
const home: Partial<Record<ListName, DepartmentKind>> = { rooms: 'WARD', theatres: 'THEATRE' };

@Injectable()
export class ListsService {
  constructor(
    private readonly database: DatabaseService,
    private readonly audit: AuditService,
  ) {}

  read(list: string) {
    const name = this.known(list);
    return this.rows(this.database, name).findMany({ include: more[name], orderBy: { id: 'asc' }, take: 2000 });
  }

  async add(actor: StaffActor, list: string, body: unknown) {
    const name = this.known(list);
    const data = checked<Values>(lists[name] as z.ZodType<Values>, { ...starts[name], ...(body as object) });
    return this.database.write(async (tx) => {
      await this.check(tx, name, data);
      const { id } = await this.rows(tx, name).create({ data });
      await this.audit.record(tx, actor, { action: 'created', type: this.subject(name), id, after: data });
      return { id };
    });
  }

  async change(actor: StaffActor, list: string, id: number, body: unknown): Promise<void> {
    const name = this.known(list);
    const read = checked<Values>((lists[name] as z.ZodObject).partial() as z.ZodType<Values>, body);
    // Only what was sent changes. Reading fills some missing fields with nothing.
    const data = Object.fromEntries(Object.entries(read).filter(([key]) => key in (body as object)));
    await this.database.write(async (tx) => {
      const before = await this.rows(tx, name).findUnique({ where: { id } });
      if (!before) throw notFound();
      await this.check(tx, name, { ...before, ...data });
      await this.rows(tx, name).update({ where: { id }, data });
      await this.audit.record(tx, actor, { action: 'changed', type: this.subject(name), id, before, after: data });
    });
  }

  /** Adds beds to a room, numbered on from the last one. */
  async addBeds(actor: StaffActor, roomId: number, { count }: BedsInput) {
    return this.database.write(async (tx) => {
      const room = await tx.room.findUnique({ where: { id: roomId }, include: { beds: { select: { label: true } } } });
      if (!room) throw notFound();
      const last = Math.max(0, ...room.beds.map(({ label }) => Number(label) || 0));
      const labels = Array.from({ length: count }, (_, index) => String(last + index + 1));
      await tx.bed.createMany({ data: labels.map((label) => ({ roomId, label })) });
      await this.audit.record(tx, actor, { action: 'beds_added', type: 'Room', id: roomId, after: { labels } });
      return { labels };
    });
  }

  /** The equipment that a procedure cannot do without. */
  async setNeeds(actor: StaffActor, procedureId: number, { equipmentIds }: NeedsInput): Promise<void> {
    await this.database.write(async (tx) => {
      const before = await tx.procedureEquipment.findMany({ where: { procedureId } });
      await tx.procedureEquipment.deleteMany({ where: { procedureId } });
      await tx.procedureEquipment.createMany({
        data: [...new Set(equipmentIds)].map((equipmentId) => ({ procedureId, equipmentId })),
      });
      await this.audit.record(tx, actor, {
        action: 'changed',
        type: 'Procedure',
        id: procedureId,
        before: { equipmentIds: before.map(({ equipmentId }) => equipmentId) },
        after: { equipmentIds },
      });
    });
  }

  private async check(tx: Tx, name: ListName, data: Record<string, unknown>): Promise<void> {
    if (data.departmentId) {
      const department = await tx.department.findUnique({ where: { id: Number(data.departmentId) } });
      if (!department || (home[name] && department.kind !== home[name])) {
        throw new Problem('check_fields', 422, { departmentId: 'wrong_department' });
      }
    }
    const ordered = (low: string, high: string) => {
      if (data[low] != null && data[high] != null && Number(data[low]) > Number(data[high]))
        throw new Problem('check_fields', 422, { [high]: 'ends_before_start' });
    };
    ordered('low', 'high');
    ordered('hiddenDays', 'watchDays');
    ordered('criticalLow', 'criticalHigh');
    if (name === 'theatres' && Number(data.openMinute) >= Number(data.closeMinute))
      throw new Problem('check_fields', 422, { closeMinute: 'ends_before_start' });
  }

  private known(list: string): ListName {
    if (!listNames.includes(list as ListName)) throw notFound();
    return list as ListName;
  }
  private rows = (tx: Tx, name: ListName) => tx[tables[name]] as unknown as Rows;
  private subject = (name: ListName) => tables[name][0].toUpperCase() + tables[name].slice(1);
}
