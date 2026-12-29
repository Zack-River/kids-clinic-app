import { addDays } from '../common/clock.js';

export interface PlannedDose {
  id: number;
  vaccineId: number;
  doseNumber: number;
  dueAgeDays: number;
  minAgeDays: number;
  minGapDays: number | null;
}

/** Days are texts such as 2026-07-01, so they compare in order. */
export interface GivenDose {
  vaccineId: number;
  doseNumber: number | null;
  givenOn: string;
}

export interface DueDose {
  scheduleId: number;
  vaccineId: number;
  doseNumber: number;
  dueOn: string;
  state: 'late' | 'due' | 'later';
}

/** Used when a schedule names no gap: four weeks between two doses of one vaccine. */
export const usualGapDays = 28;
export const gapOf = (dose: Pick<PlannedDose, 'minGapDays'>): number => dose.minGapDays ?? usualGapDays;

const latest = (...days: string[]): string => days.reduce((a, b) => (a > b ? a : b));

/**
 * The doses a patient still needs. A dose waits for the one before it, so when
 * one is given late, or is still missing today, every later one moves too.
 */
export function dueDoses(birth: string, today: string, plan: PlannedDose[], given: GivenDose[]): DueDose[] {
  const due: DueDose[] = [];
  const vaccines = Map.groupBy(
    [...plan].sort((a, b) => a.doseNumber - b.doseNumber),
    ({ vaccineId }) => vaccineId,
  );
  for (const [vaccineId, doses] of vaccines) {
    let before: string | undefined;
    for (const dose of doses) {
      const done = given.find((one) => one.vaccineId === vaccineId && one.doseNumber === dose.doseNumber);
      if (done) {
        before = done.givenOn;
        continue;
      }
      const planned = addDays(birth, dose.dueAgeDays);
      const dueOn = before ? latest(planned, addDays(before, gapOf(dose))) : planned;
      const state = dueOn < today ? 'late' : dueOn === today ? 'due' : 'later';
      due.push({ scheduleId: dose.id, vaccineId, doseNumber: dose.doseNumber, dueOn, state });
      before = latest(dueOn, today);
    }
  }
  return due.sort((a, b) => a.dueOn.localeCompare(b.dueOn) || a.vaccineId - b.vaccineId);
}
