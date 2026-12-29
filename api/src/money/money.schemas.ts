import { z } from 'zod';
import { optionalText, text, version } from '../common/input.js';

const amount = z.number().positive().max(1_000_000).multipleOf(0.01);
const method = z.enum(['CASH', 'CARD', 'TRANSFER', 'WALLET']);

export const Pay = z.object({ amount, method, note: optionalText(255), requestKey: z.uuid() });
export type Pay = z.infer<typeof Pay>;
export const Refund = z.object({ note: text(255), requestKey: z.uuid() });
export type Refund = z.infer<typeof Refund>;
export const Fee = z.object({ fee: z.number().min(0).max(100_000).multipleOf(0.01), reason: text(255), version });
export type Fee = z.infer<typeof Fee>;
export const DayInput = z.object({ day: z.iso.date().optional() });
export type DayInput = z.infer<typeof DayInput>;

export const Entry = z.object({
  type: z.enum(['INCOME', 'EXPENSE']),
  title: text(255),
  amount,
  entryDate: z.iso.date(),
  note: optionalText(500),
});
export type Entry = z.infer<typeof Entry>;
export const VoidEntry = z.object({ reason: text(255) });
export type VoidEntry = z.infer<typeof VoidEntry>;

/** Both days count. Up to a year at a time. */
export const Range = z.object({ from: z.iso.date().optional(), to: z.iso.date().optional() });
export type Range = z.infer<typeof Range>;
