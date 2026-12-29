import { useText } from '../lib/language.tsx';
import { Badge, Table, type Tone } from '../ui/basics.tsx';
import { Check, Field, Pick, useOptions } from '../ui/form.tsx';

export interface Signs {
  id: number;
  respiration: number;
  oxygen: number;
  onOxygen: boolean;
  systolic: number;
  diastolic: number | null;
  pulse: number;
  consciousness: string;
  temperatureC: string;
  pain: number | null;
  score: number | null;
  takenAt: string;
  takenBy: { name: string };
}
export const dangerTone: Record<string, Tone> = { low: 'good', watch: 'info', urgent: 'warn', emergency: 'bad' };

/** The seven signs of the early-warning score, and pain. */
export function SignsFields({ inside = '' }: { inside?: string }) {
  const { t } = useText();
  const options = useOptions();
  const whole = (name: 'respiration' | 'oxygen' | 'systolic' | 'diastolic' | 'pulse' | 'pain') => (
    <Field label={t(`sign.${name}`)} name={`${inside}${name}`} type="number" inputMode="numeric" />
  );
  return (
    <>
      {whole('respiration')}
      {whole('oxygen')}
      {whole('systolic')}
      {whole('diastolic')}
      {whole('pulse')}
      <Field
        label={t('measure.temperatureC')}
        name={`${inside}temperatureC`}
        type="number"
        inputMode="decimal"
        step="0.1"
      />
      <Pick
        label={t('sign.consciousness')}
        name={`${inside}consciousness`}
        options={options('conscious', ['ALERT', 'CONFUSED', 'VOICE', 'PAIN', 'UNRESPONSIVE'])}
      />
      {whole('pain')}
      <Check label={t('sign.onOxygen')} name={`${inside}onOxygen`} />
    </>
  );
}

export const scoreTone = (score: number): Tone => (score >= 7 ? 'bad' : score >= 5 ? 'warn' : score ? 'info' : 'good');

export function SignsTable({ rows }: { rows: Signs[] }) {
  const { t, code, day, time, number } = useText();
  return (
    <Table
      label={t('signs')}
      rows={rows}
      empty={t('signs.none')}
      columns={[
        { title: t('time'), show: (row) => `${day(row.takenAt)} ${time(row.takenAt)}` },
        {
          title: t('score'),
          phone: 'corner',
          show: (row) => (row.score === null ? '–' : <Badge tone={scoreTone(row.score)}>{row.score}</Badge>),
        },
        { title: t('sign.respiration'), show: (row) => row.respiration, isNumber: true },
        {
          title: t('sign.oxygen'),
          show: (row) => `${row.oxygen}%${row.onOxygen ? ` · ${t('sign.on-oxygen')}` : ''}`,
          isNumber: true,
        },
        {
          title: t('sign.pressure'),
          show: (row) => <bdi dir="ltr">{[row.systolic, row.diastolic].filter((one) => one !== null).join('/')}</bdi>,
          isNumber: true,
        },
        { title: t('sign.pulse'), show: (row) => row.pulse, isNumber: true },
        { title: t('measure.temperatureC'), show: (row) => number(Number(row.temperatureC), 1), isNumber: true },
        { title: t('sign.consciousness'), show: (row) => code('conscious', row.consciousness) },
        { title: t('who'), show: (row) => row.takenBy.name },
      ]}
    />
  );
}
