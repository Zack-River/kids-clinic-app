import { Injectable } from '@nestjs/common';
import { AuditService } from '../audit/audit.service.js';
import type { StaffActor } from '../auth/actor.js';
import { notFound, Problem } from '../common/problem.js';
import { DatabaseService, lock } from '../database/database.service.js';
import type { CaseInput, WithdrawCase } from './disease.schemas.js';
import { exposedTo, hotSpots, type Lying } from './outbreak.js';
import { bedRisks } from './risk.js';

const hour = 3_600_000;
const day = 24 * hour;
const overviewDays = 180;
/** Whatever is found sooner than this after someone came in was most likely brought along. */
const settledDays = 2;
const shownStays = 200;

const disease = {
  select: { id: true, nameAr: true, nameEn: true, spread: true, hiddenDays: true, watchDays: true, surfaceDays: true },
};
const patient = { select: { id: true, fullName: true, birthDate: true, sex: true } } as const;
const place = {
  select: {
    id: true,
    label: true,
    room: {
      select: { id: true, name: true, kind: true, department: { select: { id: true, nameAr: true, nameEn: true } } },
    },
  },
} as const;
const lain = { status: { in: ['OCCUPIED' as const, 'ENDED' as const] } };

/** Major diseases, the beds they passed through, and who else was there. */
@Injectable()
export class DiseaseService {
  constructor(
    private readonly database: DatabaseService,
    private readonly audit: AuditService,
  ) {}

  add(actor: StaffActor, admissionId: number, { diseaseId, note, ...times }: CaseInput) {
    return this.database.write(async (tx) => {
      if (!(await lock(tx, 'admissions', admissionId))) throw notFound();
      const { admittedAt } = await tx.admission.findUniqueOrThrow({ where: { id: admissionId } });
      // A result may arrive after the patient has left, so a stay that is over still takes one.
      if (!admittedAt) throw new Problem('not_admitted', 409);
      if (!(await tx.disease.count({ where: { id: diseaseId, isActive: true } })))
        throw new Problem('check_fields', 422, { diseaseId: 'needed' });
      if (await tx.diseaseCase.count({ where: { admissionId, diseaseId, withdrawnAt: null } }))
        throw new Problem('disease_known', 409);
      const now = new Date();
      const foundAt = times.foundAt ?? now;
      const contagiousFrom = times.contagiousFrom ?? new Date(Math.min(admittedAt.getTime(), foundAt.getTime()));
      if (foundAt.getTime() > now.getTime() + 60_000)
        throw new Problem('check_fields', 422, { foundAt: 'in_the_future' });
      if (contagiousFrom > foundAt) throw new Problem('check_fields', 422, { contagiousFrom: 'ends_before_start' });
      const { id } = await tx.diseaseCase.create({
        data: { admissionId, diseaseId, note, foundAt, contagiousFrom, recordedById: actor.id },
      });
      const after = { diseaseId, foundAt, contagiousFrom };
      await this.audit.record(tx, actor, { action: 'disease_found', type: 'Admission', id: admissionId, after });
      return { id };
    });
  }

  withdraw(actor: StaffActor, id: number, { reason }: WithdrawCase): Promise<void> {
    return this.database.write(async (tx) => {
      if (!(await lock(tx, 'disease_cases', id))) throw notFound();
      const found = await tx.diseaseCase.findUniqueOrThrow({ where: { id } });
      if (found.withdrawnAt) throw new Problem('already_closed', 409);
      await tx.diseaseCase.update({ where: { id }, data: { withdrawnAt: new Date(), withdrawReason: reason } });
      await this.audit.record(tx, actor, {
        action: 'disease_withdrawn',
        type: 'Admission',
        id: found.admissionId,
        after: { diseaseId: found.diseaseId, reason },
      });
    });
  }

  async history(id: number) {
    const now = Date.now();
    const bed = await this.database.bed.findUnique({
      where: { id },
      select: { ...place.select, state: true, disinfectedAt: true },
    });
    if (!bed) throw notFound();
    const yearAgo = now - 365 * day;
    const [stays, changes, year, risks] = await Promise.all([
      this.database.bedStay.findMany({
        where: { bedId: id, ...lain },
        select: {
          id: true,
          status: true,
          startsAt: true,
          endsAt: true,
          admission: {
            select: {
              id: true,
              patient,
              diseaseCases: {
                where: { withdrawnAt: null },
                select: { id: true, foundAt: true, contagiousFrom: true, disease },
                orderBy: { foundAt: 'asc' },
              },
            },
          },
        },
        orderBy: { startsAt: 'desc' },
        take: shownStays,
      }),
      this.database.auditLog.findMany({
        where: { subjectType: 'Bed', subjectId: id, action: 'bed_state' },
        select: { id: true, actorName: true, newValues: true, createdAt: true },
        orderBy: { id: 'desc' },
        take: 50,
      }),
      this.database.bedStay.findMany({
        where: { bedId: id, ...lain, OR: [{ endsAt: { gt: new Date(yearAgo) } }, { status: 'OCCUPIED' }] },
        select: { status: true, startsAt: true, endsAt: true },
      }),
      bedRisks(this.database, { bedId: id }),
    ]);
    // Someone counts for this bed only when they could already pass the disease on while they lay in it.
    const rows = stays.map(({ admission: { diseaseCases, ...admission }, ...stay }) => ({
      ...stay,
      endsAt: stay.status === 'OCCUPIED' ? null : stay.endsAt,
      admission,
      cases: diseaseCases
        .filter(({ contagiousFrom }) => stay.status === 'OCCUPIED' || contagiousFrom <= stay.endsAt)
        .map(({ contagiousFrom: _, ...one }) => one),
    }));
    const since = year.reduce((least, { startsAt }) => Math.min(least, startsAt.getTime()), now);
    const observed = Math.max(day, now - Math.max(since, yearAgo));
    const used = year.reduce(
      (sum, one) =>
        sum + (one.status === 'OCCUPIED' ? now : one.endsAt.getTime()) - Math.max(yearAgo, one.startsAt.getTime()),
      0,
    );
    const isInUse = rows.some(({ status }) => status === 'OCCUPIED');
    return {
      ...bed,
      stays: rows,
      changes: changes.map(({ id: changeId, actorName, newValues, createdAt }) => ({
        id: Number(changeId),
        by: actorName,
        state: (newValues as { state?: string } | null)?.state ?? null,
        disinfected: Boolean((newValues as { disinfected?: boolean } | null)?.disinfected),
        at: createdAt,
      })),
      staysInYear: year.length,
      usedShare: Math.min(1, used / observed),
      /** What earlier patients may have left on the bed. */
      caution: isInUse
        ? []
        : risks.flatMap(({ kind, caseId, disease: carried, until }) =>
            kind === 'BED' ? [{ id: caseId, disease: carried, until }] : [],
          ),
    };
  }

  async exposed(id: number) {
    const now = Date.now();
    const found = await this.database.diseaseCase.findUnique({
      where: { id },
      include: {
        disease,
        recordedBy: { select: { name: true, title: true } },
        admission: {
          select: {
            id: true,
            status: true,
            patient,
            stays: { where: lain, include: { bed: place }, orderBy: { startsAt: 'asc' } },
          },
        },
      },
    });
    if (!found) throw notFound();
    const { admission, recordedById: _, ...one } = found;
    const { surfaceDays, watchDays } = one.disease;
    const source = admission.stays.map((stay) => lying({ ...stay, roomId: stay.bed.room.id }, now));
    const from = Math.min(...source.map((stay) => Math.max(stay.from, one.contagiousFrom.getTime())), now);
    const rooms = [...new Set(source.map(({ roomId }) => roomId))];
    const others = await this.database.bedStay.findMany({
      where: {
        ...lain,
        bed: { roomId: { in: rooms } },
        admission: { patientId: { not: admission.patient.id } },
        OR: [{ endsAt: { gte: new Date(from) } }, { status: 'OCCUPIED' }],
      },
      select: {
        status: true,
        startsAt: true,
        endsAt: true,
        bedId: true,
        admissionId: true,
        bed: { select: { roomId: true } },
      },
    });
    const exposures = exposedTo(
      source,
      others.map(({ bed, ...stay }) => lying({ ...stay, roomId: bed.roomId }, now)),
      { contagiousFrom: one.contagiousFrom.getTime(), surfaceDays },
    );
    const people = await this.database.admission.findMany({
      where: { id: { in: exposures.map(({ admissionId }) => admissionId) } },
      select: {
        id: true,
        status: true,
        patient,
        stays: { where: { status: 'OCCUPIED' }, select: { bed: place } },
        diseaseCases: {
          where: { diseaseId: one.diseaseId, withdrawnAt: null },
          select: { id: true, foundAt: true },
        },
      },
    });
    const personOf = new Map(people.map((person) => [person.id, person]));
    return {
      ...one,
      admission: {
        ...admission,
        stays: admission.stays.map(({ id: stayId, bed, startsAt, endsAt, status }) => ({
          id: stayId,
          bed,
          startsAt,
          endsAt: status === 'OCCUPIED' ? null : endsAt,
        })),
      },
      exposed: exposures.map(({ admissionId, hours, nextInBed, lastAt }) => {
        const { stays, diseaseCases, ...person } = personOf.get(admissionId)!;
        const watchUntil = new Date(lastAt + watchDays * day);
        return {
          ...person,
          hours: Math.round(hours),
          nextInBed,
          lastAt: new Date(lastAt),
          watchUntil,
          isWatched: watchUntil.getTime() > now,
          bed: stays[0]?.bed ?? null,
          foundAt: diseaseCases[0]?.foundAt ?? null,
        };
      }),
    };
  }

  async overview() {
    const now = Date.now();
    const start = new Date(now - overviewDays * day);
    const [cases, stays] = await Promise.all([
      this.database.diseaseCase.findMany({
        where: { withdrawnAt: null, foundAt: { gte: start } },
        select: {
          id: true,
          foundAt: true,
          diseaseId: true,
          disease,
          admission: {
            select: {
              id: true,
              status: true,
              admittedAt: true,
              patient,
              stays: { where: lain, select: { status: true, startsAt: true, endsAt: true, bed: place } },
            },
          },
        },
        orderBy: [{ foundAt: 'desc' }, { id: 'desc' }],
        take: 2000,
      }),
      this.database.$queryRaw<{ roomId: number; wardId: number; seconds: string }[]>`
        SELECT r.id AS roomId, r.department_id AS wardId,
          SUM(TIMESTAMPDIFF(SECOND, GREATEST(s.starts_at, ${start}), IF(s.status = 'OCCUPIED', ${new Date(now)}, s.ends_at))) AS seconds
        FROM bed_stays s JOIN beds b ON b.id = s.bed_id JOIN rooms r ON r.id = b.room_id
        WHERE s.status IN ('OCCUPIED', 'ENDED') AND (s.status = 'OCCUPIED' OR s.ends_at > ${start}) AND r.kind <> 'ISOLATION'
        GROUP BY r.id, r.department_id`,
    ]);
    const rows = cases.map(({ admission: { stays: beds, ...admission }, ...one }) => {
      const spent = new Map<number, { bed: (typeof beds)[number]['bed']; time: number }>();
      // Where the patient lay longest before the disease was found. A move into isolation comes after it was caught.
      for (const { bed, startsAt, endsAt, status } of beds) {
        const until = status === 'OCCUPIED' ? one.foundAt : new Date(Math.min(endsAt.getTime(), one.foundAt.getTime()));
        const time = until.getTime() - startsAt.getTime();
        if (time > 0 && bed.room.kind !== 'ISOLATION')
          spent.set(bed.room.id, { bed, time: (spent.get(bed.room.id)?.time ?? 0) + time });
      }
      const [longest] = [...spent.values()].toSorted((a, b) => b.time - a.time);
      return {
        ...one,
        admission,
        bed: longest?.bed ?? beds[0]?.bed ?? null,
        caughtHere:
          one.foundAt.getTime() - admission.admittedAt!.getTime() >=
          Math.max(settledDays, one.disease.hiddenDays) * day,
      };
    });
    const roomOf = new Map(rows.flatMap(({ bed }) => (bed ? [[bed.room.id, bed.room]] : [])));
    const spots = [...Map.groupBy(rows, ({ diseaseId }) => diseaseId).values()].flatMap((same) => {
      const here = Map.groupBy(
        same.filter(({ caughtHere, bed }) => caughtHere && bed),
        ({ bed }) => bed!.room.id,
      );
      const counted = stays.map(({ roomId, wardId, seconds }) => ({
        roomId: Number(roomId),
        wardId: Number(wardId),
        nights: Number(seconds) / 86_400,
        cases: here.get(Number(roomId))?.length ?? 0,
      }));
      return hotSpots(counted).map(({ roomId, cases: count, expected, chance }) => ({
        disease: same[0].disease,
        room: roomOf.get(roomId)!,
        cases: count,
        expected,
        chance,
      }));
    });
    return { days: overviewDays, spots, cases: rows.map(({ diseaseId: _, ...one }) => one).slice(0, 300) };
  }
}

const lying = (
  stay: { admissionId: number; bedId: number; roomId: number; startsAt: Date; endsAt: Date; status: string },
  now: number,
): Lying => ({
  admissionId: stay.admissionId,
  bedId: stay.bedId,
  roomId: stay.roomId,
  from: stay.startsAt.getTime(),
  to: stay.status === 'OCCUPIED' ? now : stay.endsAt.getTime(),
});
