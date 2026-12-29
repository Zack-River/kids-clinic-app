import { Injectable } from '@nestjs/common';
import { daysBetween, localDay } from '../common/clock.js';
import { notFound } from '../common/problem.js';
import { AppConfig } from '../config.js';
import { DatabaseService } from '../database/database.service.js';
import { GrowthIndicator } from '../generated/prisma/enums.js';
import { lines, lmsAt, percentile, valueAt, zScore } from './lms.js';

const source = {
  name: 'CDC Growth Charts, 2000',
  url: 'https://www.cdc.gov/growthcharts/cdc-data-files.htm',
  note: 'Source: CDC, free of charge on its website. Use here does not imply endorsement by CDC, HHS or the U.S. Government.',
};
const measured = { WEIGHT_FOR_AGE: 'weightKg', HEIGHT_FOR_AGE: 'heightCm', HEAD_FOR_AGE: 'headCm' } as const;
const round = (value: number, digits = 2) => Number(value.toFixed(digits));

/** A patient's measurements beside patients of the same age and sex. */
@Injectable()
export class GrowthService {
  constructor(
    private readonly config: AppConfig,
    private readonly database: DatabaseService,
  ) {}

  async ofPatient(patientId: number) {
    const patient = await this.database.patient.findUnique({ where: { id: patientId } });
    if (!patient) throw notFound();
    const [measurements, references] = await Promise.all([
      this.database.measurement.findMany({
        where: { visit: { patientId } },
        include: { visit: { select: { startsAt: true } } },
        orderBy: { takenAt: 'asc' },
        take: 500,
      }),
      this.database.growthReference.findMany({ where: { sex: patient.sex }, orderBy: { ageDays: 'asc' } }),
    ]);
    const ageOn = (moment: Date) => daysBetween(patient.birthDate, new Date(localDay(moment, this.config.timezone)));

    const charts = Object.values(GrowthIndicator).map((indicator) => {
      const rows = references
        .filter((row) => row.indicator === indicator)
        .map(({ ageDays, l, m, s }) => ({ ageDays, l: Number(l), m: Number(m), s: Number(s) }));
      const points = measurements.flatMap((row) => {
        const value = row[measured[indicator]];
        if (value === null) return [];
        const ageDays = ageOn(row.visit.startsAt);
        const at = lmsAt(rows, ageDays);
        const z = at && zScore(at, Number(value));
        const place =
          z === undefined ? { z: null, percentile: null } : { z: round(z), percentile: round(percentile(z), 1) };
        return [
          {
            visitId: row.visitId,
            on: localDay(row.visit.startsAt, this.config.timezone),
            ageDays,
            value: Number(value),
            ...place,
          },
        ];
      });
      const curves = rows.map((row) => ({
        ageDays: row.ageDays,
        ...(Object.fromEntries(Object.entries(lines).map(([name, z]) => [name, round(valueAt(row, z))])) as Record<
          keyof typeof lines,
          number
        >),
      }));
      return { indicator, points, curves };
    });
    return { source, charts };
  }
}
