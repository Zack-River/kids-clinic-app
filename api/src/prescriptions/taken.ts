import { localDay } from '../common/clock.js';
import type { Tx } from '../database/database.service.js';
import type { Prisma } from '../generated/prisma/client.js';
import type { CheckedMedicine } from './dose-check.js';
import type { Taken } from './pair-check.js';

const day = 86_400_000;
/** The longest prescription and the longest rule after it. */
const reachBack = (365 + 90) * day;

export const withIngredients = { ingredients: { include: { ingredient: true } } } as const;
type Medicine = Prisma.MedicineGetPayload<{ include: typeof withIngredients }>;

export const forCheck = ({ route, perAmount, ingredients }: Medicine): CheckedMedicine => ({
  route,
  perAmount: Number(perAmount),
  ingredients: ingredients.map(({ ingredient, strengthMg }) => ({
    id: ingredient.id,
    name: ingredient.name,
    familyId: ingredient.familyId,
    strengthMg: Number(strengthMg),
  })),
});

export type TakenDose = Taken & { amountPerDose: number | null; timesPerDay: number };

/** What the patient takes or took lately: every doctor's prescriptions, and the orders of every stay. */
export async function takenBy(tx: Tx, patientId: number, zone: string): Promise<TakenDose[]> {
  // The database rounds a time to the nearest second, so one of just now may read as a moment ahead.
  const now = new Date(Math.ceil(Date.now() / 1000) * 1000);
  const since = new Date(now.getTime() - reachBack);
  const lines = await tx.prescriptionItem.findMany({
    where: {
      medicineId: { not: null },
      prescription: { cancelledAt: null, createdAt: { gte: since }, consultation: { visit: { patientId } } },
    },
    include: { medicine: { include: withIngredients }, prescription: { select: { createdAt: true } } },
  });
  const orders = await tx.wardMedicine.findMany({
    where: { admission: { patientId }, endsAt: { gte: since } },
    include: { medicine: { include: withIngredients }, admission: { select: { endedAt: true } } },
  });
  const entry = (medicine: Medicine, name: string, start: Date, end: Date, canStop: boolean) => ({
    medicine: forCheck(medicine),
    name,
    from: (start.getTime() - now.getTime()) / day,
    to: (end.getTime() - now.getTime()) / day,
    until: localDay(end, zone),
    canStop,
  });
  const all = [
    ...lines.map(({ medicine, medicineName, prescription, durationDays, amountPerDose, timesPerDay }) => ({
      ...entry(
        medicine!,
        medicineName,
        prescription.createdAt,
        new Date(prescription.createdAt.getTime() + durationDays * day),
        false,
      ),
      amountPerDose: amountPerDose && Number(amountPerDose),
      timesPerDay,
    })),
    ...orders.map(({ medicine, startsAt, endsAt, stoppedAt, admission, amountPerDose, everyHours }) => {
      const ends = [endsAt, stoppedAt, admission.endedAt].flatMap((end) => end?.getTime() ?? []);
      const name = `${medicine.name} ${medicine.strengthLabel}`;
      return {
        ...entry(medicine, name, startsAt, new Date(Math.min(...ends)), true),
        amountPerDose: Number(amountPerDose),
        timesPerDay: 24 / everyHours,
      };
    }),
  ];
  // An order stopped before its first dose was never taken.
  return all.filter(({ from, to }) => to > from);
}
