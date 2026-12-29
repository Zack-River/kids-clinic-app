import type { SafetyStep } from '../generated/prisma/enums.js';

/** The three pauses of the World Health Organization's surgical safety checklist (2009), in short. */
export const checklist: Record<SafetyStep, readonly string[]> = {
  SIGN_IN: ['identity', 'consent', 'site_marked', 'allergies_known', 'airway_checked', 'blood_planned'],
  TIME_OUT: ['team_named', 'patient_confirmed', 'antibiotic_given', 'risks_said', 'images_shown'],
  SIGN_OUT: ['procedure_named', 'counts_right', 'samples_labelled', 'recovery_planned'],
};
export const stepOf = new Map(
  Object.entries(checklist).flatMap(([step, items]) => items.map((item) => [item, step as SafetyStep] as const)),
);
