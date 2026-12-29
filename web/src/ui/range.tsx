import { useState } from 'react';
import { search } from '../lib/api.ts';
import { useText } from '../lib/language.tsx';

const presets = ['week', 'days30', 'days90', 'month', 'last-month'] as const;
type Preset = (typeof presets)[number];

const shift = (day: string, days: number) =>
  new Date(Date.parse(`${day}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);

function rangeOf(preset: Preset, today: string): { from: string; to: string } {
  const month = `${today.slice(0, 8)}01`;
  if (preset === 'month') return { from: month, to: today };
  if (preset === 'last-month') {
    const to = shift(month, -1);
    return { from: `${to.slice(0, 8)}01`, to };
  }
  return { from: shift(today, { week: -6, days30: -29, days90: -89 }[preset]), to: today };
}

/** A period to look at: one of the usual ones, or any two days. */
export function useRange(first: Preset) {
  const { t, code, today } = useText();
  const [preset, setPreset] = useState<Preset | ''>(first);
  const [range, setRange] = useState(() => rangeOf(first, today()));
  const change = (part: 'from' | 'to', value: string) => {
    if (!value) return;
    setPreset('');
    setRange({ ...range, [part]: value });
  };
  const picker = (
    <div className="filters">
      <label className="usual">
        {t('range')}
        <select
          value={preset}
          onChange={({ target }) => {
            const chosen = target.value as Preset | '';
            setPreset(chosen);
            if (chosen) setRange(rangeOf(chosen, today()));
          }}
        >
          {presets.map((one) => (
            <option key={one} value={one}>
              {code('range', one)}
            </option>
          ))}
          <option value="">{t('range.own')}</option>
        </select>
      </label>
      <label>
        {t('from')}
        <input type="date" value={range.from} max={range.to} onChange={({ target }) => change('from', target.value)} />
      </label>
      <label>
        {t('to')}
        <input type="date" value={range.to} min={range.from} onChange={({ target }) => change('to', target.value)} />
      </label>
    </div>
  );
  return { query: search(range), picker };
}
