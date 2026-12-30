import { Injectable } from '@nestjs/common';
import { notFound } from '../common/problem.js';
import { CacheService } from '../database/cache.service.js';
import { DatabaseService } from '../database/database.service.js';
import { guess, learn, type Learned, type Past, type Trial, tryOut } from './guess.js';
import { symptoms } from './known.js';
import { readSymptoms } from './read.js';

const day = 86_400_000;
const learnDays = 3 * 365;
const mostNotes = 10_000;
/** Below this an illness is not worth reading. */
const leastChance = 0.05;
const shown = 4;
const feverFrom = 38;

const nameOf = new Map(symptoms.map(({ id, nameAr, nameEn }) => [id, { id, nameAr, nameEn }]));

/** What a visit may be about, from its symptoms and from what this place has seen before. */
@Injectable()
export class IllnessService {
  constructor(
    private readonly database: DatabaseService,
    private readonly cache: CacheService,
  ) {}

  async possible(visitId: number, text: string) {
    const visit = await this.database.visit.findUnique({
      where: { id: visitId },
      select: {
        startsAt: true,
        patient: { select: { birthDate: true } },
        measurement: { select: { temperatureC: true } },
      },
    });
    if (!visit) throw notFound();
    const { has, hasNot } = readSymptoms(text);
    const ageYears = (visit.startsAt.getTime() - visit.patient.birthDate.getTime()) / (365.25 * day);
    // The thermometer is believed before the words.
    const measured = visit.measurement?.temperatureC;
    const heat = measured ? Number(measured) : null;
    if (heat !== null) {
      const [yes, not] = heat >= feverFrom ? [has, hasNot] : [hasNot, has];
      yes.add('fever');
      not.delete('fever');
    }
    const dangers = symptoms.filter(({ id, isDanger }) => isDanger && has.has(id)).map(({ id }) => nameOf.get(id)!);
    const isHotBaby = heat !== null && ((ageYears < 0.25 && heat >= 38) || (ageYears < 0.5 && heat >= 39));
    const { learned, trial } = await this.model();
    const isUrgent = dangers.length > 0 || isHotBaby;
    const list = (ids: Iterable<string>) => [...ids].map((id) => nameOf.get(id)!);
    return {
      found: list([...has].filter((id) => !dangers.some((one) => one.id === id))),
      absent: list(hasNot),
      dangers,
      isHotBaby,
      /** Nothing minor is offered beside a sign of danger. */
      possible: isUrgent
        ? []
        : guess(learned, { has, hasNot, ageYears })
            .filter(({ chance }) => chance >= leastChance)
            .slice(0, shown)
            .map(({ because, ...one }) => ({ ...one, because: list(because) })),
      learnedFrom: learned.notes,
      trial,
    };
  }

  private model(): Promise<{ learned: Learned; trial: Trial | null }> {
    return this.cache.keep('illnessModel', null, async () => {
      const now = Date.now();
      const rows = await this.database.$queryRaw<
        { symptoms: string; label: string; code: string | null; signedAt: Date; birthDate: Date }[]
      >`
        SELECT c.symptoms, d.label, d.icd_code AS code, c.signed_at AS signedAt, p.birth_date AS birthDate
        FROM (SELECT id, visit_id, symptoms, signed_at FROM consultations
              WHERE signed_at >= ${new Date(now - learnDays * day)} ORDER BY signed_at DESC LIMIT ${mostNotes}) c
        JOIN diagnoses d ON d.consultation_id = c.id AND d.position = 1
        JOIN visits v ON v.id = c.visit_id JOIN patients p ON p.id = v.patient_id
        WHERE c.symptoms IS NOT NULL`;
      const known = new Map<string, string[]>();
      const read = (text: string) => {
        const old = known.get(text);
        if (old) return old;
        const found = [...readSymptoms(text).has];
        known.set(text, found);
        return found;
      };
      const notes: Past[] = rows.map(({ symptoms: text, label, code, signedAt, birthDate }) => ({
        label,
        code,
        has: read(text),
        ageYears: (new Date(signedAt).getTime() - new Date(birthDate).getTime()) / (365.25 * day),
        daysAgo: (now - new Date(signedAt).getTime()) / day,
      }));
      return { learned: learn(notes), trial: tryOut(notes) };
    });
  }
}
