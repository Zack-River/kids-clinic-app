import { Injectable } from '@nestjs/common';
import { AuditService } from '../audit/audit.service.js';
import type { StaffActor } from '../auth/actor.js';
import { addDays, localDay } from '../common/clock.js';
import { forbidden, notFound, outdated, Problem } from '../common/problem.js';
import { AppConfig } from '../config.js';
import { DatabaseService, lock, type Tx } from '../database/database.service.js';
import type { Admission, Bed, Prisma } from '../generated/prisma/client.js';
import type { BedState } from '../generated/prisma/enums.js';
import { assignBeds, mixedUntil, whyNot } from './assign.js';
import type {
  AdmissionFilter,
  AdmissionInput,
  AdmissionUpdate,
  AdmitInput,
  BedChoice,
  BedPlan,
  BedStateInput,
  CancelAdmission,
  Discharge,
  MapFilter,
  RisksFilter,
} from './beds.schemas.js';
import { bedRisks, shownRisks } from '../ward/risk.js';
import { forecast } from './occupancy.js';

const hour = 3_600_000;
const day = 24 * hour;
/** Past stays that teach the forecast. */
const learnDays = 365;
const arriveDays = 60;
/** Nobody can lie in these until someone says that they are ready. */
const stopped: BedState[] = ['REPAIR', 'BROKEN', 'REMOVED'];

const person = { select: { id: true, name: true, title: true } } as const;
const inBed = {
  where: { status: { in: ['RESERVED' as const, 'OCCUPIED' as const] } },
  select: {
    id: true,
    status: true,
    startsAt: true,
    endsAt: true,
    bed: { select: { id: true, label: true, room: { select: { id: true, name: true, departmentId: true } } } },
  },
};
const shown = {
  id: true,
  kind: true,
  status: true,
  roomKind: true,
  priority: true,
  expectedFrom: true,
  expectedTo: true,
  admittedAt: true,
  endedAt: true,
  outcome: true,
  version: true,
  patient: { select: { id: true, fullName: true, birthDate: true, sex: true } },
  department: { select: { id: true, nameAr: true, nameEn: true } },
  doctor: person,
  stays: inBed,
} as const satisfies Prisma.AdmissionSelect;

export const yearsOld = (birthDate: Date, at = new Date()) => (at.getTime() - birthDate.getTime()) / (365.25 * day);

const leavesAt = ({ expectedTo }: Pick<Admission, 'expectedTo'>, now: Date) =>
  new Date(Math.max(expectedTo.getTime(), now.getTime() + hour));
/** The stays that hold a bed in this time. Someone who should have left but is still there keeps it. */
const clashing = (startsAt: Date, endsAt: Date) =>
  ({
    startsAt: { lt: endsAt },
    OR: [
      { status: 'RESERVED', endsAt: { gt: startsAt } },
      { status: 'OCCUPIED', OR: [{ endsAt: { gt: startsAt } }, ...(startsAt <= new Date() ? [{}] : [])] },
    ],
  }) satisfies Prisma.BedStayWhereInput;

/** Who waits for a bed, who lies in which one, and where the next should go. */
@Injectable()
export class BedsService {
  constructor(
    private readonly config: AppConfig,
    private readonly database: DatabaseService,
    private readonly audit: AuditService,
  ) {}

  list({ status, departmentId, patientId, before, size }: AdmissionFilter) {
    const isOpen = status === 'WAITING' || status === 'ADMITTED';
    return this.database.admission.findMany({
      where: { status: patientId ? undefined : status, departmentId, patientId, id: { lt: before } },
      select: shown,
      orderBy: isOpen && !patientId ? [{ priority: 'asc' }, { expectedFrom: 'asc' }, { id: 'asc' }] : { id: 'desc' },
      take: size,
    });
  }

  /** Every room with its beds and who lies there, for the map on the wall. */
  /** With a room, only that room and its ward. */
  async map({ departmentId, roomId }: MapFilter) {
    const inRooms = { id: roomId, departmentId };
    const [wards, rooms, stays] = await Promise.all([
      this.database.department.findMany({
        where: { kind: 'WARD', isActive: true, id: departmentId, rooms: roomId ? { some: { id: roomId } } : undefined },
        select: { id: true, nameAr: true, nameEn: true, location: true },
        orderBy: { id: 'asc' },
      }),
      this.database.room.findMany({
        where: { ...inRooms, isActive: true },
        include: { beds: { orderBy: { id: 'asc' } } },
        orderBy: { id: 'asc' },
      }),
      this.database.bedStay.findMany({
        where: {
          status: { in: ['RESERVED', 'OCCUPIED'] },
          bed: departmentId || roomId ? { room: inRooms } : undefined,
        },
        select: {
          bedId: true,
          status: true,
          startsAt: true,
          endsAt: true,
          admission: {
            select: {
              id: true,
              priority: true,
              patient: { select: { id: true, fullName: true, sex: true, birthDate: true } },
              doctor: person,
            },
          },
        },
        orderBy: { startsAt: 'asc' },
      }),
    ]);
    const staysOf = Map.groupBy(stays, ({ bedId }) => bedId);
    return wards.map((ward) => {
      const own = rooms.filter((room) => room.departmentId === ward.id);
      const beds = own.flatMap((room) => room.beds);
      const taken = beds.filter(({ id }) => staysOf.get(id)?.some(({ status }) => status === 'OCCUPIED')).length;
      return {
        ...ward,
        beds: beds.filter(({ state }) => state !== 'REMOVED').length,
        taken,
        free: beds.filter(({ id, state }) => state === 'READY' && !staysOf.has(id)).length,
        rooms: own.map(({ nightPrice, beds: inside, ...room }) => ({
          ...room,
          nightPrice: Number(nightPrice),
          beds: inside.map(({ id, label, state }) => {
            const all = (staysOf.get(id) ?? []).map(({ bedId: _, ...stay }) => stay);
            return {
              id,
              label,
              state,
              now: all.find(({ status }) => status === 'OCCUPIED') ?? null,
              next: all.filter(({ status }) => status === 'RESERVED'),
            };
          }),
        })),
      };
    });
  }

  /** Beds that may still carry a disease, for one patient or for anyone. */
  async risks(actor: StaffActor, { admissionId, ...place }: RisksFilter) {
    const found = await bedRisks(this.database, { ...place, forAdmission: admissionId });
    return shownRisks(found, actor.can.has('ward'));
  }

  async create(actor: StaffActor, input: AdmissionInput) {
    return this.database.write((tx) => this.request(tx, actor, input));
  }

  /** Also used by emergency, inside its own change. */
  async request(tx: Tx, actor: StaffActor, input: AdmissionInput): Promise<{ id: number }> {
    if (!(await lock(tx, 'patients', input.patientId))) throw notFound();
    const patient = await tx.patient.findUniqueOrThrow({ where: { id: input.patientId } });
    if (patient.archivedAt) throw new Problem('patient_archived', 409);
    if (await tx.admission.count({ where: { openPatientId: input.patientId } }))
      throw new Problem('has_open_stay', 409);
    await this.checkDoctor(tx, input.doctorId);
    if (!(await tx.department.count({ where: { id: input.departmentId, kind: 'WARD', isActive: true } })))
      throw new Problem('check_fields', 422, { departmentId: 'wrong_department' });
    const { id } = await tx.admission.create({
      data: { ...input, openPatientId: input.patientId, createdById: actor.id },
      select: { id: true },
    });
    await this.audit.record(tx, actor, { action: 'bed_requested', type: 'Admission', id, after: { ...input } });
    return { id };
  }

  update(actor: StaffActor, id: number, { version, ...data }: AdmissionUpdate) {
    return this.database.write(async (tx) => {
      const before = await this.hold(tx, id, version);
      if (before.status !== 'WAITING' && before.status !== 'ADMITTED') throw new Problem('wrong_step', 409);
      if (data.reason && !actor.can.has('ward')) throw forbidden();
      if (data.doctorId) await this.checkDoctor(tx, data.doctorId);
      const from = before.admittedAt ?? before.expectedFrom;
      if (data.expectedTo && data.expectedTo <= from)
        throw new Problem('check_fields', 422, { expectedTo: 'ends_before_start' });
      await this.save(tx, before, data);
      if (data.expectedTo) {
        const stay = await tx.bedStay.findUnique({ where: { openAdmissionId: id } });
        // Staying longer must not run into someone who was promised this bed.
        if (stay) {
          await lock(tx, 'beds', stay.bedId);
          if (stay.status === 'RESERVED') await this.refuseOverlap(tx, stay.bedId, stay.startsAt, data.expectedTo, id);
          await tx.bedStay.update({ where: { id: stay.id }, data: { endsAt: data.expectedTo } });
        }
      }
      await this.audit.record(tx, actor, { action: 'changed', type: 'Admission', id, before, after: data });
    });
  }

  /** Keeps a bed for someone who still waits. A new choice replaces the earlier one. */
  reserve(actor: StaffActor, id: number, choice: BedChoice): Promise<void> {
    return this.database.write((tx) => this.keep(tx, actor, id, choice));
  }

  /** The whole plan or nothing, so nobody loses the bed that another person's place depends on. */
  reserveAll(actor: StaffActor, { choices }: BedPlan): Promise<void> {
    return this.database.write(async (tx) => {
      for (const { admissionId, ...choice } of choices.toSorted((one, two) => one.admissionId - two.admissionId))
        await this.keep(tx, actor, admissionId, choice);
    });
  }

  private async keep(tx: Tx, actor: StaffActor, id: number, { bedId, version, despiteRisk }: BedChoice): Promise<void> {
    const admission = await this.hold(tx, id, version);
    if (admission.status !== 'WAITING') throw new Problem('wrong_step', 409);
    await this.releaseReservation(tx, id);
    const { nightPrice } = await this.fit(tx, admission, bedId);
    const risk = await this.weigh(tx, actor, id, bedId, despiteRisk);
    const startsAt = new Date(Math.max(admission.expectedFrom.getTime(), Date.now()));
    const endsAt = new Date(Math.max(admission.expectedTo.getTime(), startsAt.getTime() + day));
    await this.refuseOverlap(tx, bedId, startsAt, endsAt, id);
    await tx.bedStay.create({
      data: {
        admissionId: id,
        openAdmissionId: id,
        bedId,
        status: 'RESERVED',
        startsAt,
        endsAt,
        nightPrice,
        placedById: actor.id,
      },
    });
    await this.save(tx, admission, {});
    await this.audit.record(tx, actor, { action: 'bed_reserved', type: 'Admission', id, after: { bedId, ...risk } });
  }

  /** The patient is here and goes to the bed that was kept, or to another free one. */
  admit(actor: StaffActor, id: number, { bedId, version, despiteRisk }: AdmitInput): Promise<void> {
    return this.database.write(async (tx) => {
      const admission = await this.hold(tx, id, version);
      if (admission.status !== 'WAITING') throw new Problem('wrong_step', 409);
      const kept = await tx.bedStay.findUnique({ where: { openAdmissionId: id } });
      const wanted = bedId ?? kept?.bedId;
      if (!wanted) throw new Problem('check_fields', 422, { bedId: 'needed' });
      await this.releaseReservation(tx, id);
      const now = new Date();
      const risk = await this.weigh(tx, actor, id, wanted, despiteRisk);
      await this.occupy(tx, actor, admission, wanted, now);
      await this.save(tx, admission, { status: 'ADMITTED', admittedAt: now });
      await this.audit.record(tx, actor, {
        action: 'admitted',
        type: 'Admission',
        id,
        after: { bedId: wanted, ...risk },
      });
    });
  }

  /** The old bed goes to cleaning, and the nights in each bed keep their own price. */
  move(actor: StaffActor, id: number, { bedId, version, despiteRisk }: BedChoice): Promise<void> {
    return this.database.write(async (tx) => {
      const admission = await this.hold(tx, id, version);
      if (admission.status !== 'ADMITTED') throw new Problem('wrong_step', 409);
      const now = new Date();
      const from = await tx.bedStay.findUniqueOrThrow({ where: { openAdmissionId: id } });
      if (from.bedId === bedId) throw new Problem('same_bed', 409);
      // Both beds are held in one order, so two patients who swap wards cannot block each other.
      for (const one of [from.bedId, bedId].toSorted((a, b) => a - b)) await lock(tx, 'beds', one);
      // Weighed before leaving, because whoever shares the room already is not at new risk.
      const risk = await this.weigh(tx, actor, id, bedId, despiteRisk);
      await this.leave(tx, id, now);
      await this.occupy(tx, actor, admission, bedId, now);
      await this.save(tx, admission, {});
      await this.audit.record(tx, actor, {
        action: 'bed_changed',
        type: 'Admission',
        id,
        before: { bedId: from.bedId },
        after: { bedId, ...risk },
      });
    });
  }

  discharge(actor: StaffActor, id: number, { outcome, summary, version }: Discharge): Promise<void> {
    return this.database.write(async (tx) => {
      const admission = await this.hold(tx, id, version);
      if (admission.status !== 'ADMITTED') throw new Problem('wrong_step', 409);
      const busy = await tx.surgery.count({
        where: { admissionId: id, status: { in: ['SCHEDULED', 'IN_THEATRE', 'RECOVERY'] } },
      });
      if (busy) throw new Problem('has_open_surgery', 409);
      const now = new Date();
      await this.leave(tx, id, now);
      await tx.wardMedicine.updateMany({
        where: { admissionId: id, stoppedAt: null, endsAt: { gt: now } },
        data: { stoppedAt: now, stopReason: 'Discharged' },
      });
      await this.save(tx, admission, { status: 'DISCHARGED', outcome, summary, endedAt: now, openPatientId: null });
      await this.audit.record(tx, actor, { action: 'discharged', type: 'Admission', id, after: { outcome } });
    });
  }

  cancel(actor: StaffActor, id: number, { reason, version }: CancelAdmission): Promise<void> {
    return this.database.write(async (tx) => {
      const admission = await this.hold(tx, id, version);
      if (admission.status !== 'WAITING') throw new Problem('wrong_step', 409);
      await this.releaseReservation(tx, id);
      await this.save(tx, admission, { status: 'CANCELLED', endedAt: new Date(), openPatientId: null });
      await this.audit.record(tx, actor, { action: 'cancelled', type: 'Admission', id, after: { reason } });
    });
  }

  setState(actor: StaffActor, bedId: number, { state, disinfected }: BedStateInput): Promise<void> {
    if (disinfected && !actor.can.has('ward')) throw forbidden();
    return this.database.write(async (tx) => {
      if (!(await lock(tx, 'beds', bedId))) throw notFound();
      const bed = await tx.bed.findUniqueOrThrow({ where: { id: bedId } });
      const open = await tx.bedStay.count({
        where: { bedId, status: stopped.includes(state) ? { in: ['RESERVED', 'OCCUPIED'] } : 'OCCUPIED' },
      });
      if (open) throw new Problem('bed_taken', 409);
      const disinfectedAt = disinfected ? new Date() : undefined;
      await tx.bed.update({ where: { id: bedId }, data: { state, disinfectedAt } });
      const [before, after] = [{ state: bed.state }, { state, ...(disinfected && { disinfected }) }];
      await this.audit.record(tx, actor, { action: 'bed_state', type: 'Bed', id: bedId, before, after });
    });
  }

  /** The best bed for everyone who should come in by tomorrow, chosen together. */
  async suggest() {
    const now = Date.now();
    const [waiting, beds, occupied, risks] = await Promise.all([
      this.database.admission.findMany({
        where: {
          status: 'WAITING',
          expectedFrom: { lte: new Date(now + day) },
          stays: { none: { status: 'RESERVED' } },
        },
        select: shown,
        orderBy: [{ priority: 'asc' }, { expectedFrom: 'asc' }],
        take: 80,
      }),
      this.database.bed.findMany({
        where: {
          state: 'READY',
          room: { isActive: true },
          stays: {
            none: { OR: [{ status: 'OCCUPIED' }, { status: 'RESERVED', startsAt: { lt: new Date(now + 3 * day) } }] },
          },
        },
        include: { room: true },
        orderBy: { id: 'asc' },
      }),
      this.presentIn(this.database),
      bedRisks(this.database),
    ]);
    const risky = new Set(risks.map(({ bedId }) => bedId));
    const { placed } = assignBeds(
      waiting.map((one) => ({
        id: one.id,
        departmentId: one.department.id,
        roomKind: one.roomKind,
        sex: one.patient.sex,
        ageYears: yearsOld(one.patient.birthDate),
        priority: one.priority,
        late: Math.max(0, (now - one.expectedFrom.getTime()) / hour),
      })),
      beds.map(({ id, roomId, room }) => ({
        id,
        roomId,
        departmentId: room.departmentId,
        kind: room.kind,
        guests: room.guests,
        present: occupied.get(roomId) ?? [],
        isRisky: risky.has(id),
      })),
    );
    const bedOf = new Map(beds.map((bed) => [bed.id, bed]));
    const placeOf = new Map(placed.map((one) => [one.needId, one]));
    return waiting.map((admission) => {
      const place = placeOf.get(admission.id);
      const bed = place && bedOf.get(place.bedId)!;
      return {
        admission,
        bed: bed ? { id: bed.id, label: bed.label, room: bed.room.name, departmentId: bed.room.departmentId } : null,
        otherWard: place?.otherWard ?? false,
        otherKind: place?.otherKind ?? false,
        isRisky: place ? risky.has(place.bedId) : false,
      };
    });
  }

  /** Where one patient may lie now, by the same rules that a move is checked with. */
  async choices(id: number) {
    const now = new Date();
    const admission = await this.database.admission.findUnique({
      where: { id },
      include: { patient: { select: { sex: true, birthDate: true } } },
    });
    if (!admission) throw notFound();
    if (admission.status !== 'WAITING' && admission.status !== 'ADMITTED') throw new Problem('wrong_step', 409);
    const [beds, occupied] = await Promise.all([
      this.database.bed.findMany({
        where: {
          state: 'READY',
          room: { isActive: true },
          stays: { none: { admissionId: { not: id }, ...clashing(now, leavesAt(admission, now)) } },
          NOT: { stays: { some: { admissionId: id, status: 'OCCUPIED' } } },
        },
        include: { room: { include: { department: { select: { id: true, nameAr: true, nameEn: true } } } } },
        orderBy: [{ roomId: 'asc' }, { id: 'asc' }],
      }),
      this.presentIn(this.database, undefined, id),
    ]);
    const { roomKind, departmentId, patient, version } = admission;
    const need = { roomKind, sex: patient.sex, ageYears: yearsOld(patient.birthDate) };
    const isAway = (bed: (typeof beds)[number]) => Number(bed.room.departmentId !== departmentId);
    return {
      version,
      beds: beds
        .filter(({ roomId, room }) => !whyNot(need, { ...room, present: occupied.get(roomId) ?? [] }))
        .toSorted((one, two) => isAway(one) - isAway(two))
        .map(({ id: bedId, label, room }) => ({
          id: bedId,
          label,
          room: { id: room.id, name: room.name, department: room.department },
        })),
    };
  }

  /** How full each ward will be in the next two weeks. */
  async outlook() {
    const now = Date.now();
    const zone = this.config.timezone;
    const [wards, open, past, urgent] = await Promise.all([
      this.database.department.findMany({
        where: { kind: 'WARD', isActive: true },
        select: {
          id: true,
          nameAr: true,
          nameEn: true,
          rooms: {
            where: { isActive: true },
            select: { _count: { select: { beds: { where: { state: { notIn: stopped } } } } } },
          },
        },
        orderBy: { id: 'asc' },
      }),
      this.database.admission.findMany({
        where: { status: { in: ['WAITING', 'ADMITTED'] } },
        select: { departmentId: true, status: true, admittedAt: true, expectedFrom: true },
      }),
      this.database.$queryRaw<{ id: number; days: Prisma.Decimal }[]>`
        SELECT department_id AS id, TIMESTAMPDIFF(MINUTE, admitted_at, ended_at) / 1440 AS days
        FROM admissions WHERE ended_at >= ${new Date(now - learnDays * day)} AND admitted_at IS NOT NULL
        ORDER BY ended_at DESC LIMIT 20000`,
      this.database.$queryRaw<{ id: number; count: bigint }[]>`
        SELECT department_id AS id, COUNT(*) AS count FROM admissions
        WHERE kind = 'EMERGENCY' AND admitted_at >= ${new Date(now - arriveDays * day)} GROUP BY department_id`,
    ]);
    const today = localDay(new Date(now), zone);
    const pastOf = Map.groupBy(past, ({ id }) => Number(id));
    const urgentOf = new Map(urgent.map(({ id, count }) => [Number(id), Number(count)]));
    return wards.map(({ rooms, ...ward }) => {
      const beds = rooms.reduce((sum, { _count }) => sum + _count.beds, 0);
      const own = open.filter(({ departmentId }) => departmentId === ward.id);
      const inside = own.flatMap(({ admittedAt }) => (admittedAt ? [(now - admittedAt.getTime()) / day] : []));
      const planned = own.flatMap(({ status, expectedFrom }) =>
        status === 'WAITING' ? [Math.max(0, (expectedFrom.getTime() - now) / day)] : [],
      );
      const pastDays = (pastOf.get(ward.id) ?? []).map(({ days }) => Number(days));
      const perDay = (urgentOf.get(ward.id) ?? 0) / arriveDays;
      const days = forecast({ beds, inside, planned, perDay, pastDays }).map(({ ahead, ...one }) => ({
        day: addDays(today, ahead),
        ...one,
      }));
      return { ...ward, beds, inside: inside.length, learnedFrom: pastDays.length, days };
    });
  }

  /** Stops until someone who knows the risk decides. What they decided against is kept in the log. */
  private async weigh(tx: Tx, actor: StaffActor, admissionId: number, bedId: number, despiteRisk: boolean) {
    const risks = await bedRisks(tx, { bedId, forAdmission: admissionId });
    if (!risks.length) return {};
    if (!despiteRisk)
      throw new Problem('bed_risk', 409, undefined, {
        admissionId,
        risks: shownRisks(risks, actor.can.has('ward')),
      });
    return { despiteRisk: [...new Set(risks.map(({ disease }) => disease.id))] };
  }

  /** Refuses the bed when it is not free, not clean, or not right for this patient. */
  private async occupy(tx: Tx, actor: StaffActor, admission: Admission, bedId: number, now: Date): Promise<void> {
    const { state, nightPrice } = await this.fit(tx, admission, bedId);
    if (state !== 'READY') throw new Problem('bed_not_ready', 409);
    const endsAt = leavesAt(admission, now);
    await this.refuseOverlap(tx, bedId, now, endsAt, admission.id);
    await tx.bedStay.create({
      data: {
        admissionId: admission.id,
        openAdmissionId: admission.id,
        bedId,
        occupiedBedId: bedId,
        status: 'OCCUPIED',
        startsAt: now,
        endsAt,
        nightPrice,
        placedById: actor.id,
      },
    });
  }

  private async leave(tx: Tx, admissionId: number, now: Date): Promise<void> {
    const stay = await tx.bedStay.findUniqueOrThrow({ where: { openAdmissionId: admissionId } });
    await lock(tx, 'beds', stay.bedId);
    await tx.bedStay.update({
      where: { id: stay.id },
      data: { status: 'ENDED', endsAt: now, occupiedBedId: null, openAdmissionId: null },
    });
    await tx.bed.update({ where: { id: stay.bedId }, data: { state: 'CLEANING' } });
  }

  private async releaseReservation(tx: Tx, admissionId: number): Promise<void> {
    await tx.bedStay.updateMany({
      where: { openAdmissionId: admissionId, status: 'RESERVED' },
      data: { status: 'CANCELLED', openAdmissionId: null },
    });
  }

  /** Holds the bed, then checks the room against the patient and those already in it. */
  private async fit(tx: Tx, admission: Admission, bedId: number): Promise<Bed & { nightPrice: Prisma.Decimal }> {
    if (!(await lock(tx, 'beds', bedId))) throw notFound();
    const { room, ...bed } = await tx.bed.findUniqueOrThrow({ where: { id: bedId }, include: { room: true } });
    if (stopped.includes(bed.state) || !room.isActive) throw new Problem('bed_not_ready', 409);
    // Held too, or a man and a woman could enter two beds of one empty room together.
    await lock(tx, 'rooms', room.id);
    const patient = await tx.patient.findUniqueOrThrow({ where: { id: admission.patientId } });
    const present = (await this.presentIn(tx, room.id, admission.id)).get(room.id) ?? [];
    const problem = whyNot(
      { roomKind: admission.roomKind, sex: patient.sex, ageYears: yearsOld(patient.birthDate) },
      { ...room, present },
    );
    if (problem) throw new Problem(problem, 409);
    return { ...bed, nightPrice: room.nightPrice };
  }

  /** The sex of the older patients in each room. Young children share with anyone. */
  private async presentIn(tx: Tx, roomId?: number, except?: number) {
    const stays = await tx.bedStay.findMany({
      where: { status: 'OCCUPIED', bed: roomId ? { roomId } : undefined, admissionId: { not: except } },
      select: {
        bed: { select: { roomId: true } },
        admission: { select: { patient: { select: { sex: true, birthDate: true } } } },
      },
    });
    const rooms = new Map<number, ('MALE' | 'FEMALE')[]>();
    for (const { bed, admission } of stays) {
      if (yearsOld(admission.patient.birthDate) < mixedUntil) continue;
      const inside = rooms.get(bed.roomId);
      if (inside) inside.push(admission.patient.sex);
      else rooms.set(bed.roomId, [admission.patient.sex]);
    }
    return rooms;
  }

  private async refuseOverlap(tx: Tx, bedId: number, startsAt: Date, endsAt: Date, except: number): Promise<void> {
    const clash = await tx.bedStay.findFirst({
      where: { bedId, admissionId: { not: except }, ...clashing(startsAt, endsAt) },
      select: { status: true, startsAt: true, endsAt: true },
    });
    if (clash) throw new Problem('bed_taken', 409, undefined, { ...clash });
  }

  private async checkDoctor(tx: Tx, id: number): Promise<void> {
    if (!(await tx.user.count({ where: { id, isPractitioner: true, isActive: true } })))
      throw new Problem('check_fields', 422, { doctorId: 'not_a_doctor' });
  }

  private async hold(tx: Tx, id: number, version: number): Promise<Admission> {
    if (!(await lock(tx, 'admissions', id))) throw notFound();
    const admission = await tx.admission.findUniqueOrThrow({ where: { id } });
    if (admission.version !== version) throw outdated();
    return admission;
  }

  private async save(tx: Tx, { id }: Admission, data: Prisma.AdmissionUncheckedUpdateInput): Promise<void> {
    await tx.admission.update({ where: { id }, data: { ...data, version: { increment: 1 } } });
  }
}
