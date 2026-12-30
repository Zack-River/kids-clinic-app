/**
 * The answers that Redis keeps: the slow ones, and those that every screen asks for again and again.
 * `tables` is everything the answer is read from. A change in any of them ends it at once, and
 * api/test/cache.spec.ts fails when a table is missing here. `seconds` limits what ages by itself.
 */
export const kept = {
  map: {
    tables: ['departments', 'rooms', 'beds', 'bed_stays', 'admissions', 'patients', 'users'],
    seconds: 300,
  },
  alerts: {
    tables: [
      'admissions',
      'bed_stays',
      'beds',
      'rooms',
      'patients',
      'vital_signs',
      'ward_medicines',
      'ward_doses',
      'medicines',
    ],
    seconds: 20,
  },
  outlook: { tables: ['departments', 'rooms', 'beds', 'admissions'], seconds: 600 },
  diseases: {
    tables: ['disease_cases', 'diseases', 'admissions', 'patients', 'bed_stays', 'beds', 'rooms', 'departments'],
    seconds: 600,
  },
  dashboard: { tables: ['visits', 'payments'], seconds: 60 },
  theatreUse: { tables: ['theatres', 'surgeries'], seconds: 600 },
  growth: { tables: ['settings', 'patients', 'visits', 'measurements', 'growth_references'], seconds: 600 },
  illness: { tables: ['consultations', 'diagnoses'], seconds: 600 },
  vaccineNeed: {
    tables: [
      'vaccines',
      'vaccine_schedule',
      'vaccine_batches',
      'stock_moves',
      'patients',
      'guardians',
      'vaccinations',
      'settings',
    ],
    seconds: 600,
  },
  lateVaccines: { tables: ['vaccines', 'vaccine_schedule', 'patients', 'guardians', 'vaccinations'], seconds: 600 },
  /** Learned again every hour, not after every note, because one note changes almost nothing. */
  illnessModel: { tables: [], seconds: 3600 },
} satisfies Record<string, { tables: string[]; seconds: number }>;
