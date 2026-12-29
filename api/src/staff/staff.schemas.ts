import { z } from 'zod';
import { id, optionalText, text } from '../common/input.js';

const role = z.enum(['OWNER', 'MANAGER', 'DOCTOR', 'NURSE', 'RECEPTION']);

export const StaffInput = z.object({
  role,
  name: text(100),
  title: optionalText(20),
  licenseNumber: optionalText(50),
  username: z
    .string()
    .trim()
    .toLowerCase()
    .regex(/^[a-z0-9._-]{3,50}$/),
  isPractitioner: z.boolean().default(false),
  departmentId: id.nullish(),
  positionId: id.nullish(),
});
export type StaffInput = z.infer<typeof StaffInput>;

export const StaffUpdate = z
  .object({
    role,
    name: text(100),
    title: z.string().trim().max(20).nullable(),
    licenseNumber: z.string().trim().max(50).nullable(),
    isPractitioner: z.boolean(),
    isActive: z.boolean(),
    departmentId: id.nullable(),
    positionId: id.nullable(),
  })
  .partial();
export type StaffUpdate = z.infer<typeof StaffUpdate>;
