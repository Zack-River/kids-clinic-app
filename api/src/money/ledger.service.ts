import { Injectable } from '@nestjs/common';
import { AuditService } from '../audit/audit.service.js';
import type { StaffActor } from '../auth/actor.js';
import { notFound, Problem } from '../common/problem.js';
import { DatabaseService } from '../database/database.service.js';
import type { Entry, VoidEntry } from './money.schemas.js';

/** Income and costs that belong to no visit: rent, supplies, salaries. */
@Injectable()
export class LedgerService {
  constructor(
    private readonly database: DatabaseService,
    private readonly audit: AuditService,
  ) {}

  async list(from: string, to: string) {
    const rows = await this.database.ledgerEntry.findMany({
      where: { entryDate: { gte: new Date(from), lte: new Date(to) } },
      include: { createdBy: { select: { name: true } }, voidedBy: { select: { name: true } } },
      orderBy: [{ entryDate: 'desc' }, { id: 'desc' }],
      take: 1000,
    });
    return rows.map((row) => ({ ...row, amount: Number(row.amount) }));
  }

  add(actor: StaffActor, input: Entry) {
    return this.database.write(async (tx) => {
      const data = { ...input, entryDate: new Date(input.entryDate), createdById: actor.id };
      const entry = await tx.ledgerEntry.create({ data });
      await this.audit.record(tx, actor, { action: 'created', type: 'LedgerEntry', id: entry.id, after: input });
      return { id: entry.id };
    });
  }

  void(actor: StaffActor, id: number, { reason }: VoidEntry) {
    return this.database.write(async (tx) => {
      const saved = await tx.ledgerEntry.updateMany({
        where: { id, voidedAt: null },
        data: { voidedAt: new Date(), voidedById: actor.id, voidReason: reason },
      });
      if (!saved.count) {
        if (await tx.ledgerEntry.count({ where: { id } })) throw new Problem('already_closed', 409);
        throw notFound();
      }
      await this.audit.record(tx, actor, { action: 'removed', type: 'LedgerEntry', id, after: { reason } });
    });
  }
}
