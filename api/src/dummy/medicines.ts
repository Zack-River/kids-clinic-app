import { pairKey, type Side } from '../prescriptions/pair-check.js';
import type { Prisma } from '../generated/prisma/client.js';

type Db = Prisma.TransactionClient;
const source = 'Dummy value, not medical advice';

/** Invented medicines that show the warnings between two. Adds nothing a second time. */
export async function fillPairs(db: Db): Promise<boolean> {
  if (await db.medicinePair.count()) return false;
  const doctor = await db.user.findFirst({ where: { isPractitioner: true, isActive: true }, orderBy: { id: 'desc' } });
  if (!doctor) return false;

  const family = async (name: string) =>
    (await db.drugFamily.upsert({ where: { name }, create: { name }, update: {} })).id;
  const [antiInflammatory, aceInhibitors, statins] = [
    await family('anti-inflammatory'),
    await family('ace inhibitors'),
    await family('statins'),
  ];
  const made: Record<string, number> = {};
  const add = async (
    name: string,
    form: 'TABLET' | 'SYRUP',
    mg: number,
    rest: { familyId?: number; isAntibiotic?: boolean } = {},
  ) => {
    const { id } = await db.ingredient.upsert({ where: { name }, create: { name, ...rest }, update: {} });
    made[name] = id;
    const strengthLabel = form === 'SYRUP' ? `${mg} mg / 5 ml` : `${mg} mg`;
    const about = { name: `Sample ${name}`, form, strengthLabel };
    await db.medicine.upsert({
      where: { name_form_strengthLabel: about },
      create: {
        ...about,
        route: 'ORAL',
        perAmount: form === 'SYRUP' ? 5 : 1,
        ingredients: { create: { ingredientId: id, strengthMg: mg } },
      },
      update: {},
    });
  };
  await add('ibuprofen', 'SYRUP', 100, { familyId: antiInflammatory });
  await add('warfarin', 'TABLET', 5);
  await add('clarithromycin', 'SYRUP', 125, { isAntibiotic: true });
  await add('simvastatin', 'TABLET', 20, { familyId: statins });
  await add('enalapril', 'TABLET', 10, { familyId: aceInhibitors });
  await add('spironolactone', 'TABLET', 25);

  const rows: [Side, Side, string, string, { isForbidden?: boolean; daysAfter?: number }?][] = [
    [
      { familyId: antiInflammatory },
      { ingredientId: made.warfarin },
      'خطر نزيف أكبر',
      'A higher risk of bleeding',
      { daysAfter: 2 },
    ],
    [
      { ingredientId: made.clarithromycin },
      { ingredientId: made.simvastatin },
      'خطر تلف في العضلات',
      'A risk of muscle damage',
      { isForbidden: true },
    ],
    [
      { familyId: aceInhibitors },
      { ingredientId: made.spironolactone },
      'قد يرتفع البوتاسيوم إلى حد خطر',
      'Potassium may rise to a dangerous level',
    ],
    [{ familyId: antiInflammatory }, { familyId: aceInhibitors }, 'حمل أكبر على الكلى', 'More strain on the kidneys'],
  ];
  for (const [one, two, riskAr, riskEn, rest] of rows) {
    await db.medicinePair.create({
      data: {
        ...one,
        otherIngredientId: two.ingredientId,
        otherFamilyId: two.familyId,
        pairKey: pairKey(one, two),
        riskAr,
        riskEn,
        ...rest,
        source,
        approvedById: doctor.id,
        approvedAt: new Date(),
      },
    });
  }
  return true;
}
