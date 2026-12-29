import { z } from 'zod';
import { id, optionalText, text, version } from '../common/input.js';

const timing = {
  timesPerDay: z.number().int().min(1).max(24),
  durationDays: z.number().int().min(1).max(365),
  instructions: optionalText(255),
};
const amount = z.number().positive().max(10_000).multipleOf(0.001);

const Item = z
  .object({
    /** From the list, or typed by hand with its dose as text. */
    medicineId: id.optional(),
    medicineName: text(200).optional(),
    amountPerDose: amount.optional(),
    doseText: text(100).optional(),
    ...timing,
    antibioticReason: optionalText(255),
    overrideReason: optionalText(255),
  })
  .superRefine((item, context) => {
    const need = (path: string) => context.addIssue({ code: 'custom', message: 'needed', path: [path] });
    if (item.medicineId ? !item.amountPerDose : !item.doseText) need(item.medicineId ? 'amountPerDose' : 'doseText');
    if (!item.medicineId && !item.medicineName) need('medicineName');
  });
export type ItemInput = z.infer<typeof Item>;

const items = z.array(Item).min(1).max(15);
export const CheckInput = z.object({ items });
export type CheckInput = z.infer<typeof CheckInput>;

export const PrescriptionInput = z.object({
  items,
  note: optionalText(2000),
  allergiesConfirmed: z.boolean().default(false),
});
export type PrescriptionInput = z.infer<typeof PrescriptionInput>;

export const Dispense = z.object({ version });
export type Dispense = z.infer<typeof Dispense>;
export const Cancel = z.object({ reason: text(255), version });
export type Cancel = z.infer<typeof Cancel>;

export const TemplateInput = z.object({
  name: text(100),
  note: optionalText(2000),
  items: z
    .array(
      z
        .object({
          medicineId: id,
          amountPerDose: amount.nullish(),
          amountPerKg: z.number().positive().max(100).nullish(),
          ...timing,
        })
        .refine((item) => Boolean(item.amountPerDose) !== Boolean(item.amountPerKg), {
          message: 'choose_one',
          path: ['amountPerKg'],
        }),
    )
    .min(1)
    .max(15),
});
export type TemplateInput = z.infer<typeof TemplateInput>;
