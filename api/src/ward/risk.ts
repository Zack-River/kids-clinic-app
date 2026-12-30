import type { Tx } from '../database/database.service.js';
import { Prisma } from '../generated/prisma/client.js';

export interface BedRisk {
  bedId: number;
  roomId: number;
  /** An earlier patient left it on the bed, or someone in the room has it now. */
  kind: 'BED' | 'ROOM';
  caseId: number;
  admissionId: number;
  disease: { id: number; nameAr: string; nameEn: string };
  until: Date | null;
}
interface Row {
  bedId: number;
  roomId: number;
  kind: 'BED' | 'ROOM';
  caseId: number;
  admissionId: number;
  diseaseId: number;
  nameAr: string;
  nameEn: string;
  until: Date | null;
}
export interface RiskFilter {
  bedId?: number;
  roomId?: number;
  departmentId?: number;
  /** Whose place is chosen. What they have themselves, or already lie beside, is no new risk to them. */
  forAdmission?: number;
}

/** The beds that may still carry a disease. The rule itself is the view `bed_risks`. */
export async function bedRisks(
  tx: Pick<Tx, '$queryRaw'>,
  { bedId, roomId, departmentId, forAdmission }: RiskFilter = {},
): Promise<BedRisk[]> {
  const where = [
    Prisma.sql`(k.until IS NULL OR k.until > ${new Date()})`,
    ...(bedId ? [Prisma.sql`k.bed_id = ${bedId}`] : []),
    ...(roomId ? [Prisma.sql`b.room_id = ${roomId}`] : []),
    ...(departmentId ? [Prisma.sql`r.department_id = ${departmentId}`] : []),
    ...(forAdmission
      ? [
          Prisma.sql`k.admission_id <> ${forAdmission}`,
          Prisma.sql`NOT EXISTS (SELECT 1 FROM disease_cases own
            WHERE own.admission_id = ${forAdmission} AND own.disease_id = k.disease_id AND own.withdrawn_at IS NULL)`,
          Prisma.sql`(k.until IS NOT NULL OR NOT EXISTS (SELECT 1 FROM bed_stays here JOIN beds mine ON mine.id = here.bed_id
            WHERE here.admission_id = ${forAdmission} AND here.status = 'OCCUPIED' AND mine.room_id = b.room_id))`,
        ]
      : []),
  ];
  const rows = await tx.$queryRaw<Row[]>`
    SELECT k.bed_id AS bedId, b.room_id AS roomId, k.kind, k.case_id AS caseId, k.admission_id AS admissionId,
      k.disease_id AS diseaseId, d.name_ar AS nameAr, d.name_en AS nameEn, k.until
    FROM bed_risks k JOIN beds b ON b.id = k.bed_id JOIN rooms r ON r.id = b.room_id JOIN diseases d ON d.id = k.disease_id
    WHERE ${Prisma.join(where, ' AND ')}
    ORDER BY k.bed_id, k.kind, k.until DESC, k.case_id`;
  // Two parts joined in one view give wider numbers, which cannot be sent as JSON.
  return rows.map(({ bedId: bed, roomId: room, kind, caseId, admissionId, diseaseId, nameAr, nameEn, until }) => ({
    bedId: Number(bed),
    roomId: Number(room),
    kind,
    caseId: Number(caseId),
    admissionId: Number(admissionId),
    disease: { id: Number(diseaseId), nameAr, nameEn },
    until: until && new Date(until),
  }));
}

/** One line for each bed, kind and disease, the longest first. Reception learns that care is needed, not why. */
export function shownRisks(risks: BedRisk[], seesDisease: boolean) {
  const shown = new Map<
    string,
    { bedId: number; kind: 'BED' | 'ROOM'; disease: BedRisk['disease'] | null; until: Date | null }
  >();
  for (const { bedId, kind, disease, until } of risks) {
    const key = `${bedId} ${kind} ${seesDisease ? disease.id : ''}`;
    if (!shown.has(key))
      shown.set(key, { bedId, kind, disease: seesDisease ? disease : null, until: seesDisease ? until : null });
  }
  return [...shown.values()];
}
