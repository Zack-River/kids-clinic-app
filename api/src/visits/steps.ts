import type { VisitStatus } from '../generated/prisma/enums.js';

/** Where a visit may go from each state. Drawn in docs/ARCHITECTURE.md. */
export const steps: Record<VisitStatus, VisitStatus[]> = {
  REQUESTED: ['SCHEDULED', 'CANCELLED'],
  SCHEDULED: ['CHECKED_IN', 'CANCELLED', 'NO_SHOW'],
  CHECKED_IN: ['WITH_DOCTOR', 'CANCELLED'],
  WITH_DOCTOR: ['COMPLETED', 'CHECKED_IN'],
  NO_SHOW: ['CHECKED_IN'],
  COMPLETED: [],
  CANCELLED: [],
};
