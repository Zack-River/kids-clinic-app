import type { Role } from '../generated/prisma/enums.js';
import type { Module } from '../settings/shape.js';

/** What each role may do. Anything not listed is refused. */
const desk = [
  'family.read',
  'family.write',
  'visit.read',
  'visit.write',
  'money.take',
  'message.read',
  'vaccine.read',
  'bed.read',
  'admit',
  'surgery.read',
  'er.arrive',
  'bill.write',
] as const;
const clinic = [
  'staff.manage',
  'settings.manage',
  'audit.read',
  'report.read',
  'ledger.write',
  'stock.write',
  'catalogue.write',
  'surgery.plan',
] as const;
/** Notes, diagnoses, prescriptions and medical files. */
const medical = [
  'family.read',
  'visit.read',
  'visit.call',
  'measure',
  'allergy',
  'file.medical',
  'vaccine.read',
  'vaccine.give',
  'medical',
  'catalogue.write',
  'rules.approve',
  'bed.read',
  'admit',
  'ward',
  'discharge',
  'surgery.read',
  'surgery.plan',
  'surgery.team',
  'er.arrive',
  'er.care',
  'test.order',
  'test.read',
] as const;
const nursing = [
  'family.read',
  'visit.read',
  'visit.call',
  'measure',
  'allergy',
  'file.medical',
  'vaccine.read',
  'vaccine.give',
  'stock.write',
  'bed.read',
  'admit',
  'ward',
  'surgery.read',
  'surgery.team',
  'er.arrive',
  'er.care',
  'test.read',
  'test.result',
] as const;

export type Permission = (typeof desk | typeof clinic | typeof medical | typeof nursing)[number];
export const permissions = [...new Set<Permission>([...desk, ...clinic, ...medical, ...nursing])];

/** These need a practitioner, whatever position someone holds. */
export const practitionerOnly: ReadonlySet<Permission> = new Set([
  'medical',
  'rules.approve',
  'discharge',
  'test.order',
]);
/** These open the whole place, so a position never carries them. */
export const neverInPosition: ReadonlySet<Permission> = new Set(['staff.manage', 'settings.manage']);

const roles: Record<Role, readonly Permission[]> = {
  OWNER: [...clinic, ...desk],
  MANAGER: [...clinic, ...desk],
  DOCTOR: medical,
  NURSE: nursing,
  RECEPTION: desk,
};

/** The module that each permission belongs to. With the module off, nobody has it. */
const partOf: Partial<Record<Permission, Module>> = {
  'vaccine.read': 'vaccines',
  'vaccine.give': 'vaccines',
  'stock.write': 'vaccines',
  'bed.read': 'beds',
  admit: 'beds',
  ward: 'beds',
  discharge: 'beds',
  'surgery.read': 'surgery',
  'surgery.plan': 'surgery',
  'surgery.team': 'surgery',
  'er.arrive': 'emergency',
  'er.care': 'emergency',
  'test.order': 'tests',
  'test.read': 'tests',
  'test.result': 'tests',
  'bill.write': 'bills',
};

/**
 * A position replaces what the role gives. A practitioner keeps the medical part either way,
 * and an owner sees medical notes only when also a practitioner.
 */
export function permissionsOf(
  user: { role: Role; isPractitioner: boolean },
  open: ReadonlySet<Module>,
  position?: readonly string[],
): Set<Permission> {
  const base = (position as Permission[] | undefined) ?? roles[user.role];
  const all = [...base, ...(user.isPractitioner ? medical : [])];
  return new Set(
    all.filter((one) => {
      const part = partOf[one];
      return (!part || open.has(part)) && (user.isPractitioner || !practitionerOnly.has(one));
    }),
  );
}
