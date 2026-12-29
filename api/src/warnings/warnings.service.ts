import { Injectable } from '@nestjs/common';
import { searchable } from '../common/arabic.js';
import { addDays, dayBounds, daysBetween, isoDay, localDay } from '../common/clock.js';
import { AppConfig } from '../config.js';
import { DatabaseService } from '../database/database.service.js';
import type { GrowthIndicator, Sex } from '../generated/prisma/enums.js';
import { type Lms, lmsAt, percentile, zScore } from '../growth/lms.js';
import { SettingsService } from '../settings/settings.service.js';
import { StockService } from '../vaccines/stock.service.js';
import { VaccinationsService } from '../vaccines/vaccinations.service.js';
import { VaccineScheduleService } from '../vaccines/schedule.service.js';
import { driftOf } from './growth-drift.js';
import { type IllnessCount, risesOf } from './illness-rise.js';
import { stockNeed } from './stock-need.js';

const recentDays = 7;
const beforeDays = 56;
const stockDays = 60;
const measured = { WEIGHT_FOR_AGE: 'weightKg', HEIGHT_FOR_AGE: 'heightCm', HEAD_FOR_AGE: 'headCm' } as const;
const byDate = (one: string, two: string) => daysBetween(new Date(one), new Date(two));

/** Looks through the whole clinic for what nobody sees in one visit. A warning asks for a look, it decides nothing. */
@Injectable()
export class WarningsService {
  constructor(
    private readonly config: AppConfig,
    private readonly database: DatabaseService,
    private readonly stock: StockService,
    private readonly schedule: VaccineScheduleService,
    private readonly vaccinations: VaccinationsService,
    private readonly settings: SettingsService,
  ) {}

  /** Patients measured lately whose line leaves their own curve. The largest change comes first. */
  async growth() {
    if (!(await this.settings.open()).has('growth')) return [];
    const zone = this.config.timezone;
    const today = this.today();
    const lately = dayBounds(addDays(today, -60), zone).from;
    const patients = await this.database.patient.findMany({
      where: { archivedAt: null, visits: { some: { startsAt: { gte: lately }, measurement: { isNot: null } } } },
      select: {
        id: true,
        fullName: true,
        birthDate: true,
        sex: true,
        visits: {
          where: { startsAt: { gte: dayBounds(addDays(today, -460), zone).from }, measurement: { isNot: null } },
          select: { startsAt: true, measurement: { select: { weightKg: true, heightCm: true, headCm: true } } },
          orderBy: { startsAt: 'asc' },
        },
      },
      take: 5000,
    });
    if (!patients.length) return [];
    const curves = new Map<string, Lms[]>();
    for (const { indicator, sex, ageDays, l, m, s } of await this.database.growthReference.findMany({
      orderBy: { ageDays: 'asc' },
    })) {
      const key = keyOf(indicator, sex);
      const row = { ageDays, l: Number(l), m: Number(m), s: Number(s) };
      const rows = curves.get(key);
      if (rows) rows.push(row);
      else curves.set(key, [row]);
    }

    return patients
      .flatMap(({ visits, ...patient }) =>
        (Object.keys(measured) as GrowthIndicator[]).flatMap((indicator) => {
          const rows = curves.get(keyOf(indicator, patient.sex)) ?? [];
          const points = visits.flatMap(({ startsAt, measurement }) => {
            const value = measurement?.[measured[indicator]];
            if (value == null) return [];
            const ageDays = daysBetween(patient.birthDate, new Date(localDay(startsAt, zone)));
            const at = lmsAt(rows, ageDays);
            return at ? [{ ageDays, z: zScore(at, Number(value)) }] : [];
          });
          const drift = driftOf(points);
          if (!drift) return [];
          const { reachesAtDays, from, to, days, change } = drift;
          return [
            {
              patient: { ...patient, birthDate: isoDay(patient.birthDate) },
              indicator,
              isFall: change < 0,
              change,
              from: Math.round(percentile(from)),
              to: Math.round(percentile(to)),
              days,
              points: drift.points,
              reachesOn: reachesAtDays === undefined ? null : addDays(isoDay(patient.birthDate), reachesAtDays),
            },
          ];
        }),
      )
      .toSorted((one, two) => Math.abs(two.change) - Math.abs(one.change))
      .slice(0, 100);
  }

  /** Illnesses seen more in the last week than the eight weeks before explain. */
  async illness() {
    const zone = this.config.timezone;
    const today = this.today();
    const split = dayBounds(addDays(today, 1 - recentDays), zone).from;
    const from = dayBounds(addDays(today, 1 - recentDays - beforeDays), zone).from;
    const [visits, found] = await Promise.all([
      this.database.$queryRaw<{ recent: bigint; before: bigint }[]>`
        SELECT COUNT(CASE WHEN signed_at >= ${split} THEN 1 END) AS recent,
          COUNT(CASE WHEN signed_at < ${split} THEN 1 END) AS \`before\`
        FROM consultations WHERE signed_at >= ${from}`,
      this.database.$queryRaw<{ label: string; icdCode: string | null; recent: bigint; before: bigint }[]>`
        SELECT d.label, MIN(d.icd_code) AS icdCode, COUNT(CASE WHEN c.signed_at >= ${split} THEN 1 END) AS recent,
          COUNT(CASE WHEN c.signed_at < ${split} THEN 1 END) AS \`before\`
        FROM consultations c JOIN diagnoses d ON d.consultation_id = c.id
        WHERE c.signed_at >= ${from} GROUP BY d.label`,
    ]);
    // One illness typed two ways is still one illness.
    const illnesses = new Map<string, IllnessCount>();
    for (const { label, icdCode, recent, before } of found) {
      const key = icdCode ?? searchable(label);
      const known = illnesses.get(key) ?? { label, recent: 0, before: 0 };
      illnesses.set(key, {
        label: known.label,
        recent: known.recent + Number(recent),
        before: known.before + Number(before),
      });
    }
    const [{ recent, before }] = visits;
    return {
      from: addDays(today, 1 - recentDays),
      rises: risesOf([...illnesses.values()], Number(recent), Number(before)).map((rise) => ({
        ...rise,
        expected: Number(rise.expected.toFixed(1)),
      })),
    };
  }

  /** What the coming weeks need from the fridge, by vaccine. */
  async vaccines() {
    const today = this.today();
    const [stock, plan] = await Promise.all([this.stock.list(), this.schedule.current(this.database, today)]);
    const vaccineOf = new Map(plan.map(({ id, vaccineId }) => [id, vaccineId]));
    const about = { underYears: 18, limit: 20_000 };
    const [due, stillMissing, given] = await Promise.all([
      this.vaccinations.waiting({ ...about, from: addDays(today, -60), to: addDays(today, stockDays) }),
      this.vaccinations.waiting({ ...about, from: addDays(today, -120), to: addDays(today, -30) }),
      this.database.vaccination.count({
        where: {
          voidedAt: null,
          givenElsewhere: false,
          givenOn: { gte: new Date(addDays(today, -120)), lte: new Date(addDays(today, -30)) },
        },
      }),
    ]);
    // The share of due doses that this clinic really gave. With no past it starts at four of five.
    const comes = (given + 4) / (given + stillMissing.length + 5);
    return {
      days: stockDays,
      comes,
      vaccines: stock
        .map(({ id, name, usable, batches }) => {
          const { emptyOn, wasted, ...need } = stockNeed(
            due
              .filter(({ scheduleId }) => vaccineOf.get(scheduleId) === id)
              .map(({ dueOn }) => ({ day: byDate(today, dueOn) })),
            batches
              .filter(({ state }) => state !== 'expired')
              .map(({ expiresOn, ...batch }) => ({ ...batch, lasts: byDate(today, expiresOn) })),
            comes,
            stockDays,
            id,
          );
          return {
            id,
            name,
            usable,
            ...need,
            emptyOn: emptyOn === undefined ? null : addDays(today, emptyOn),
            wasted: wasted.map(({ lasts, ...batch }) => ({ ...batch, expiresOn: addDays(today, lasts) })),
          };
        })
        .toSorted((one, two) => two.shortChance - one.shortChance || one.name.localeCompare(two.name)),
    };
  }

  private today = (): string => localDay(new Date(), this.config.timezone);
}

const keyOf = (indicator: GrowthIndicator, sex: Sex) => `${indicator}:${sex}`;
