import { Injectable } from '@nestjs/common';
import { AuditService } from '../audit/audit.service.js';
import type { StaffActor } from '../auth/actor.js';
import { addDays, isoDay, localDay } from '../common/clock.js';
import { notFound, Problem } from '../common/problem.js';
import { AppConfig } from '../config.js';
import { DatabaseService, lock, type Tx } from '../database/database.service.js';
import { SettingsService } from '../settings/settings.service.js';
import type { Receive, StockChange } from './vaccines.schemas.js';

/** Stock is never a stored number. It is the sum of its moves, so the two cannot disagree. */
@Injectable()
export class StockService {
  constructor(
    private readonly config: AppConfig,
    private readonly database: DatabaseService,
    private readonly audit: AuditService,
    private readonly settings: SettingsService,
  ) {}

  /** Every vaccine with its batches, and what needs attention. */
  async list() {
    const today = localDay(new Date(), this.config.timezone);
    const { low_stock, expiry_days } = await this.settings.read();
    const [vaccines, sums] = await Promise.all([
      this.database.vaccine.findMany({
        where: { isActive: true },
        select: {
          id: true,
          name: true,
          batches: { select: { id: true, batchNumber: true, expiresOn: true }, orderBy: { expiresOn: 'asc' } },
        },
        orderBy: { name: 'asc' },
      }),
      this.database.stockMove.groupBy({ by: ['batchId'], _sum: { changeBy: true } }),
    ]);
    const left = new Map(sums.map(({ batchId, _sum }) => [batchId, _sum.changeBy ?? 0]));
    const soon = addDays(today, expiry_days);
    return vaccines.map(({ batches, ...vaccine }) => {
      const held = batches
        .map((batch) => {
          const expiresOn = isoDay(batch.expiresOn);
          const state = expiresOn < today ? 'expired' : expiresOn <= soon ? 'expiring' : 'good';
          return { ...batch, expiresOn, left: left.get(batch.id) ?? 0, state };
        })
        .filter((batch) => batch.left > 0);
      const usable = held.filter(({ state }) => state !== 'expired').reduce((total, batch) => total + batch.left, 0);
      return { ...vaccine, usable, low: usable <= low_stock, batches: held };
    });
  }

  async history(batchId: number) {
    const moves = await this.database.stockMove.findMany({
      where: { batchId },
      include: { user: { select: { name: true } } },
      orderBy: { id: 'desc' },
      take: 200,
    });
    if (!moves.length) throw notFound();
    return moves;
  }

  receive(actor: StaffActor, { vaccineId, batchNumber, expiresOn, count, note }: Receive) {
    if (expiresOn < localDay(new Date(), this.config.timezone)) {
      throw new Problem('check_fields', 422, { expiresOn: 'in_the_past' });
    }
    return this.database.write(async (tx) => {
      const key = { vaccineId_batchNumber: { vaccineId, batchNumber } };
      const batch = await tx.vaccineBatch.upsert({
        where: key,
        create: { vaccineId, batchNumber, expiresOn: new Date(expiresOn) },
        update: {},
      });
      if (isoDay(batch.expiresOn) !== expiresOn) {
        throw new Problem(
          'check_fields',
          422,
          { expiresOn: 'differs_from_batch' },
          { expiresOn: isoDay(batch.expiresOn) },
        );
      }
      await tx.stockMove.create({
        data: { batchId: batch.id, changeBy: count, reason: 'RECEIVED', note, userId: actor.id },
      });
      await this.audit.record(tx, actor, {
        action: 'stock_received',
        type: 'VaccineBatch',
        id: batch.id,
        after: { count },
      });
      return { id: batch.id };
    });
  }

  change(actor: StaffActor, batchId: number, { reason, count, note }: StockChange) {
    return this.database.write(async (tx) => {
      const before = await this.hold(tx, batchId);
      if (reason !== 'COUNTED' && count > before.left)
        throw new Problem('not_enough', 409, undefined, { left: before.left });
      const changeBy = reason === 'COUNTED' ? count - before.left : -count;
      if (changeBy) await tx.stockMove.create({ data: { batchId, changeBy, reason, note, userId: actor.id } });
      const left = before.left + changeBy;
      await this.audit.record(tx, actor, {
        action: 'stock_changed',
        type: 'VaccineBatch',
        id: batchId,
        before: { left: before.left },
        after: { left, reason, note },
      });
      return { left };
    });
  }

  /** Holds a batch and counts it, so two people cannot both take the last dose. */
  async hold(tx: Tx, batchId: number) {
    if (!(await lock(tx, 'vaccine_batches', batchId))) throw notFound();
    const batch = await tx.vaccineBatch.findUniqueOrThrow({ where: { id: batchId } });
    const { _sum } = await tx.stockMove.aggregate({ where: { batchId }, _sum: { changeBy: true } });
    return { vaccineId: batch.vaccineId, expiresOn: isoDay(batch.expiresOn), left: _sum.changeBy ?? 0 };
  }
}
