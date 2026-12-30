import { Injectable } from '@nestjs/common';
import { z } from 'zod';
import { AuditService } from '../audit/audit.service.js';
import type { StaffActor } from '../auth/actor.js';
import { SignsInput } from '../beds/beds.schemas.js';
import { BedsService, yearsOld } from '../beds/beds.service.js';
import { id, optionalText, text, version } from '../common/input.js';
import { notFound, outdated, Problem } from '../common/problem.js';
import { DatabaseService, lock, type Tx } from '../database/database.service.js';
import type { EmergencyCase, Prisma } from '../generated/prisma/client.js';
import { adviseLevel, scoredFrom } from '../ward/score.js';
import { WardService } from '../ward/ward.service.js';

export const Arrival = z
  .object({ patientId: id.nullish(), knownAs: optionalText(150), complaint: text(500) })
  .refine((value) => value.patientId || value.knownAs, { message: 'needed', path: ['knownAs'] });
export type Arrival = z.infer<typeof Arrival>;
export const Triage = z.object({
  level: z.number().int().min(1).max(5),
  signs: SignsInput.nullish(),
  /** Why the level is less urgent than the signs say. */
  reason: optionalText(255),
  version,
});
export type Triage = z.infer<typeof Triage>;
export const Identify = z.object({ patientId: id, version });
export type Identify = z.infer<typeof Identify>;
export const Take = z.object({ version });
export type Take = z.infer<typeof Take>;
export const Close = z
  .object({
    outcome: z.enum(['HOME', 'ADMITTED', 'TRANSFERRED', 'LEFT', 'DIED']),
    note: optionalText(10_000),
    bed: z
      .object({
        departmentId: id,
        roomKind: z.enum(['WARD', 'PRIVATE', 'INTENSIVE', 'ISOLATION']).default('WARD'),
        days: z.number().int().min(1).max(60).default(3),
      })
      .nullish(),
    version,
  })
  .refine(({ outcome, bed }) => outcome !== 'ADMITTED' || bed, { message: 'needed', path: ['bed.departmentId'] });
export type Close = z.infer<typeof Close>;

const minute = 60_000;
/** The most minutes that each level should wait for a doctor. */
export const waitLimit = [0, 0, 10, 30, 60, 120];

/**
 * Who comes next. Levels 1 and 2 always go before the others, however long those wait. Everyone else gains by the share of their limit
 * that is used up, so a small complaint is not passed by for ever. Someone not yet looked at counts
 * as level 3 until a nurse has seen them.
 */
export function rank({ level, arrivedAt }: { level: number | null; arrivedAt: Date }, now: number): number {
  if (level === 1) return Infinity;
  const waited = (now - arrivedAt.getTime()) / minute;
  return waited / waitLimit[level ?? 3] + (level === 2 ? 1_000_000 : 0);
}

const shown = {
  id: true,
  patientId: true,
  knownAs: true,
  complaint: true,
  status: true,
  level: true,
  advised: true,
  arrivedAt: true,
  triagedAt: true,
  seenAt: true,
  closedAt: true,
  outcome: true,
  admissionId: true,
  version: true,
  patient: { select: { id: true, fullName: true, birthDate: true, sex: true } },
  doctor: { select: { id: true, name: true, title: true } },
} as const satisfies Prisma.EmergencyCaseSelect;

@Injectable()
export class EmergencyService {
  constructor(
    private readonly database: DatabaseService,
    private readonly audit: AuditService,
    private readonly beds: BedsService,
    private readonly ward: WardService,
  ) {}

  /** Everyone who is here, the next one first. */
  async board() {
    const now = Date.now();
    const rows = await this.database.emergencyCase.findMany({
      where: { status: { in: ['ARRIVED', 'WAITING', 'IN_CARE'] } },
      select: shown,
      orderBy: { arrivedAt: 'asc' },
      take: 500,
    });
    const waiting = rows
      .filter(({ status }) => status !== 'IN_CARE')
      .toSorted((one, two) => rank(two, now) - rank(one, now) || one.arrivedAt.getTime() - two.arrivedAt.getTime())
      .map((row) => {
        // The database rounds to a whole second, so someone who just came may seem to come in a moment.
        const waited = Math.max(0, Math.floor((now - row.arrivedAt.getTime()) / minute));
        const limit = waitLimit[row.level ?? 3];
        return { ...row, waited, limit, isLate: waited > limit };
      });
    return { waiting, inCare: rows.filter(({ status }) => status === 'IN_CARE') };
  }

  async one(caseId: number) {
    const found = await this.database.emergencyCase.findUnique({
      where: { id: caseId },
      select: {
        ...shown,
        note: true,
        triagedBy: { select: { name: true } },
        vitals: {
          include: { takenBy: { select: { name: true, title: true } } },
          orderBy: [{ takenAt: 'desc' }, { id: 'desc' }],
          take: 50,
        },
      },
    });
    if (!found) throw notFound();
    const allergies = found.patientId
      ? await this.database.allergy.findMany({
          where: { patientId: found.patientId, endedAt: null },
          select: { id: true, substance: true, severity: true },
        })
      : [];
    return {
      ...found,
      allergies,
      vitals: found.vitals.map((row) => ({ ...row, temperatureC: Number(row.temperatureC) })),
    };
  }

  /** Nobody waits for papers: a name to call, or "man, about 40", is enough. */
  arrive(actor: StaffActor, { patientId, knownAs, complaint }: Arrival) {
    return this.database.write(async (tx) => {
      const patient = patientId ? await this.patient(tx, patientId) : null;
      const data = { patientId, knownAs: patient?.fullName ?? knownAs!, complaint, createdById: actor.id };
      const { id: caseId } = await tx.emergencyCase.create({ data });
      await this.record(tx, actor, 'er_arrived', caseId, { patientId, complaint });
      return { id: caseId };
    });
  }

  /** The nurse decides. A level below what the signs advise needs a written reason. */
  triage(actor: StaffActor, caseId: number, { level, signs, reason, version: seen }: Triage) {
    return this.database.write(async (tx) => {
      const found = await this.hold(tx, caseId, seen);
      if (found.status !== 'ARRIVED' && found.status !== 'WAITING') throw new Problem('wrong_step', 409);
      const birthDate = found.patientId ? (await this.patient(tx, found.patientId)).birthDate : undefined;
      const isAdult = birthDate === undefined || yearsOld(birthDate) >= scoredFrom;
      const advised = signs && isAdult ? adviseLevel(signs) : null;
      if (advised !== null && level > advised && !reason)
        throw new Problem('check_fields', 422, { reason: 'needed' }, { advised });
      if (signs) await this.ward.takeSigns(tx, actor, { emergencyId: caseId }, birthDate, signs);
      const data = { level, advised: advised ?? found.advised, status: 'WAITING' as const };
      await this.save(tx, caseId, { ...data, triagedAt: new Date(), triagedById: actor.id });
      await this.record(tx, actor, 'er_triaged', caseId, { level, advised, ...(reason && { reason }) });
      return { advised };
    });
  }

  addSigns(actor: StaffActor, caseId: number, input: SignsInput) {
    return this.database.write(async (tx) => {
      const found = await this.hold(tx, caseId);
      if (found.status === 'CLOSED') throw new Problem('wrong_step', 409);
      const birthDate = found.patientId ? (await this.patient(tx, found.patientId)).birthDate : undefined;
      return this.ward.takeSigns(tx, actor, { emergencyId: caseId }, birthDate, input);
    });
  }

  identify(actor: StaffActor, caseId: number, { patientId, version: seen }: Identify): Promise<void> {
    return this.database.write(async (tx) => {
      const found = await this.hold(tx, caseId, seen);
      if (found.patientId) throw new Problem('already_known', 409);
      const { fullName } = await this.patient(tx, patientId);
      await this.save(tx, caseId, { patientId, knownAs: fullName });
      await this.record(tx, actor, 'er_identified', caseId, { patientId, knownAs: found.knownAs });
    });
  }

  take(actor: StaffActor, caseId: number, { version: seen }: Take): Promise<void> {
    return this.database.write(async (tx) => {
      const found = await this.hold(tx, caseId, seen);
      if (found.status === 'IN_CARE' || found.status === 'CLOSED') throw new Problem('wrong_step', 409);
      // At once means at once: the doctor who takes an unseen patient treats them as the most urgent.
      await this.save(tx, caseId, {
        status: 'IN_CARE',
        level: found.level ?? 1,
        doctorId: actor.id,
        seenAt: new Date(),
      });
      await this.record(tx, actor, 'er_taken', caseId, {});
    });
  }

  /** Ends the case. When the patient stays, the request for a bed is made in the same step. */
  close(actor: StaffActor, caseId: number, { outcome, note, bed, version: seen }: Close) {
    return this.database.write(async (tx) => {
      const found = await this.hold(tx, caseId, seen);
      if (found.status === 'CLOSED' || (found.status !== 'IN_CARE' && outcome !== 'LEFT'))
        throw new Problem('wrong_step', 409);
      let admissionId: number | undefined;
      if (outcome === 'ADMITTED') {
        if (!found.patientId) throw new Problem('who_is_it', 409);
        const now = new Date();
        const admission = await this.beds.request(tx, actor, {
          patientId: found.patientId,
          departmentId: bed!.departmentId,
          doctorId: actor.id,
          kind: 'EMERGENCY',
          reason: found.complaint,
          roomKind: bed!.roomKind,
          priority: Math.min(found.level ?? 3, 3),
          expectedFrom: now,
          expectedTo: new Date(now.getTime() + bed!.days * 86_400_000),
        });
        admissionId = admission.id;
      }
      await this.save(tx, caseId, { status: 'CLOSED', closedAt: new Date(), outcome, note, admissionId });
      await this.record(tx, actor, 'er_closed', caseId, { outcome });
      return { admissionId: admissionId ?? null };
    });
  }

  /** How many were seen within the limit of their level, over the last days. */
  async quality(days = 30) {
    const rows = await this.database.$queryRaw<
      { level: number; count: bigint; inTime: Prisma.Decimal; wait: Prisma.Decimal }[]
    >`
      SELECT level, COUNT(*) AS count, AVG(TIMESTAMPDIFF(SECOND, arrived_at, seen_at)) / 60 AS wait,
        SUM(TIMESTAMPDIFF(MINUTE, arrived_at, seen_at) <= ELT(level, 1, 10, 30, 60, 120)) AS inTime
      FROM emergency_cases WHERE arrived_at >= ${new Date(Date.now() - days * 86_400_000)} AND seen_at IS NOT NULL
      GROUP BY level ORDER BY level`;
    return rows.map(({ level, count, inTime, wait }) => ({
      level: Number(level),
      limit: waitLimit[Number(level)],
      seen: Number(count),
      inTime: Math.round((1000 * Number(inTime)) / Number(count)) / 10,
      averageWait: Math.round(Number(wait) * 10) / 10,
    }));
  }

  private async patient(tx: Tx, patientId: number) {
    const patient = await tx.patient.findUnique({ where: { id: patientId } });
    if (!patient) throw notFound();
    if (patient.archivedAt) throw new Problem('patient_archived', 409);
    return patient;
  }

  private async hold(tx: Tx, caseId: number, seen?: number): Promise<EmergencyCase> {
    if (!(await lock(tx, 'emergency_cases', caseId))) throw notFound();
    const found = await tx.emergencyCase.findUniqueOrThrow({ where: { id: caseId } });
    if (seen !== undefined && found.version !== seen) throw outdated();
    return found;
  }
  private async save(tx: Tx, caseId: number, data: Prisma.EmergencyCaseUncheckedUpdateInput): Promise<void> {
    await tx.emergencyCase.update({ where: { id: caseId }, data: { ...data, version: { increment: 1 } } });
  }
  private record = (tx: Tx, actor: StaffActor, action: string, caseId: number, after: Record<string, unknown>) =>
    this.audit.record(tx, actor, { action, type: 'EmergencyCase', id: caseId, after });
}
