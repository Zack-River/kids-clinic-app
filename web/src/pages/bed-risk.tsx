import { useState } from 'react';
import { search, useRead } from '../lib/api.ts';
import { useText } from '../lib/language.tsx';
import type { Named } from '../lib/lists.ts';
import { Notice } from '../ui/basics.tsx';
import { Check, Pick } from '../ui/form.tsx';

/** A bed that may still carry a disease. Reception is told that care is needed, not which disease. */
export interface BedRisk {
  bedId: number;
  kind: 'BED' | 'ROOM';
  disease: Named | null;
  until: string | null;
}
export const useRisks = (filter: { roomId?: number; admissionId?: number }) =>
  useRead<BedRisk[]>(`/beds/risks${search(filter)}`, 30_000);

function RiskNotes({ risks }: { risks: BedRisk[] }) {
  const { t, named, day } = useText();
  return risks.map(({ kind, disease, until }) => (
    <Notice key={`${kind}${disease?.id}`} tone="warn">
      {!disease
        ? t(kind === 'BED' ? 'risk.bed' : 'risk.room')
        : kind === 'BED'
          ? t('risk.bed-disease', { disease: named(disease), day: day(until!) })
          : t('risk.room-disease', { disease: named(disease) })}
    </Notice>
  ));
}

/** Warns about one bed, and asks for a clear yes before anyone is placed there. */
export function RiskCheck({ risks }: { risks: BedRisk[] }) {
  const { t } = useText();
  if (!risks.length) return null;
  return (
    <div className="wide">
      <RiskNotes risks={risks} />
      <Check label={t('risk.despite')} name="despiteRisk" />
    </div>
  );
}

/** Chooses a bed for one patient. Beds without a warning come first. */
export function BedPicker({
  label,
  admissionId,
  first,
  within,
  options,
}: {
  label: string;
  admissionId: number;
  first?: number;
  /** The room that was asked for, when any bed in it will do. */
  within?: number;
  options: { value: number; title: string; roomId?: number }[];
}) {
  const { t } = useText();
  const { data: risks = [] } = useRisks({ admissionId });
  const [chosen, setChosen] = useState<number | undefined>(first);
  const isRisky = (bedId: number) => risks.some((one) => one.bedId === bedId);
  const sorted = options.toSorted((one, two) => Number(isRisky(one.value)) - Number(isRisky(two.value)));
  const value = options.some((one) => one.value === chosen)
    ? chosen
    : (sorted.find(({ roomId }) => within && roomId === within) ?? sorted[0])?.value;
  return (
    <>
      <Pick
        label={label}
        name="bedId"
        isNumber
        value={value}
        onChange={(bedId) => setChosen(Number(bedId))}
        options={sorted.map((one) =>
          isRisky(one.value) ? { ...one, title: `${one.title} · ${t('risk.short')}` } : one,
        )}
      />
      <RiskCheck key={value} risks={risks.filter(({ bedId }) => bedId === value)} />
    </>
  );
}
