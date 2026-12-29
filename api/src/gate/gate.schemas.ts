import { z } from 'zod';
import { id, text } from '../common/input.js';

export const NewGate = z.object({ name: text(60) });
export type NewGate = z.infer<typeof NewGate>;

export const WhoIsHere = z.object({ phone: text(30), birthDate: z.iso.date() });
export type WhoIsHere = z.infer<typeof WhoIsHere>;

/** With a doctor it takes a turn without a booking. */
export const Arrival = z.object({ pass: text(500), doctorId: id.optional() });
export type Arrival = z.infer<typeof Arrival>;

export const Scan = z.object({ code: text(60) });
export type Scan = z.infer<typeof Scan>;
export const ScannedArrival = Arrival.extend(Scan.shape);
export type ScannedArrival = z.infer<typeof ScannedArrival>;

export const GateCall = z.object({ kind: z.enum(['NEW_FAMILY', 'HELP']) });
export type GateCall = z.infer<typeof GateCall>;
