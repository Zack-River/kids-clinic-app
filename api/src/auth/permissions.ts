import type { Role } from '../generated/prisma/enums.js';

/** What each role may do. Anything not listed is refused. */
const desk = [
  'family.read',
  'family.write',
  'visit.read',
  'visit.write',
  'money.take',
  'message.read',
  'vaccine.read',
] as const;
const clinic = [
  'staff.manage',
  'settings.manage',
  'audit.read',
  'report.read',
  'ledger.write',
  'stock.write',
  'catalogue.write',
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
] as const;

export type Permission = (typeof desk | typeof clinic | typeof medical | typeof nursing)[number];

const roles: Record<Role, readonly Permission[]> = {
  OWNER: [...clinic, ...desk],
  MANAGER: [...clinic, ...desk],
  DOCTOR: medical,
  NURSE: nursing,
  RECEPTION: desk,
};

/** An owner sees medical notes only when also a practitioner. */
export function permissionsOf(user: { role: Role; isPractitioner: boolean }): Set<Permission> {
  return new Set([...roles[user.role], ...(user.isPractitioner ? medical : [])]);
}
