import { useState } from 'react';
import { useRead, useReport, useSend } from '../lib/api.ts';
import { useText } from '../lib/language.tsx';
import { doctorName } from '../lib/names.ts';
import type { Person, Turn, VisitStatus } from '../lib/types.ts';
import { Badge, Card, Loaded, Table } from '../ui/basics.tsx';
import { DialogButton, Form } from '../ui/form.tsx';
import { Numbers } from '../ui/numbers.tsx';

interface DayPerson {
  visitId: number;
  status: VisitStatus;
  turn: Turn | null;
  /** The chance that a patient who is still expected does not come. */
  miss: number | null;
}
interface DoctorDay {
  doctor: Person;
  closesAt: string | null;
  finish: Turn | null;
  lateChance: number | null;
  people: DayPerson[];
}

/** The predictions of today. They move with the clock, so they are read again each minute. */
export const useDay = (isWanted = true) => useRead<DoctorDay[]>(isWanted ? '/day' : null, 60_000);

/** When a patient will probably be called. */
export function TurnTime({ turn }: { turn: Turn | null | undefined }) {
  const { t, time } = useText();
  if (!turn) return null;
  return <small className="when">{t('turn.between', { from: time(turn.from), to: time(turn.to) })}</small>;
}

/** When each doctor will probably finish. */
export function Finishing() {
  const { t, time, number } = useText();
  const { data = [] } = useDay();
  const busy = data.filter(({ finish }) => finish);
  if (!busy.length) return null;
  return (
    <Card title={t('day.finish')}>
      <ul className="lines">
        {busy.map(({ doctor, finish, lateChance, closesAt }) => (
          <li key={doctor.id}>
            <strong>{doctorName(doctor)}</strong>{' '}
            {t('turn.between', { from: time(finish!.from), to: time(finish!.to) })}{' '}
            {closesAt && lateChance !== null && lateChance >= 0.2 && (
              <Badge tone="warn">{t('day.late', { p: number(lateChance * 100, 0), time: time(closesAt) })}</Badge>
            )}
          </li>
        ))}
      </ul>
    </Card>
  );
}

interface PlannedMove {
  visitId: number;
  version: number;
  patient: { id: number; fullName: string };
  guardian: { fullName: string; phone: string | null } | null;
  startsAt: string;
  newStartsAt: string;
}
interface Plan {
  doctor: Person;
  before: { waiting: number };
  after: { waiting: number };
  moves: PlannedMove[];
}

/** Offers later times when a doctor runs late. Nothing changes before reception has called the families. */
export function Plans() {
  const { t, number } = useText();
  const { data = [] } = useRead<Plan[]>('/day/plans', 60_000);
  return data.map((plan) => (
    <Card
      key={plan.doctor.id}
      title={t('plan.title', { name: doctorName(plan.doctor) })}
      actions={
        <DialogButton title={t('plan.open')} look="main">
          {(close) => <PlanCalls plan={plan} close={close} />}
        </DialogButton>
      }
    >
      <p>
        {t('plan.gain', {
          before: number(plan.before.waiting, 0),
          after: number(plan.after.waiting, 0),
          calls: plan.moves.length,
        })}
      </p>
      <p className="muted">{t('plan.note')}</p>
    </Card>
  ));
}

function PlanCalls({ plan, close }: { plan: Plan; close: () => void }) {
  const { t, time } = useText();
  const send = useSend();
  // The families hear these times on the phone, so a newer plan must not change them meanwhile.
  const [{ moves }] = useState(plan);
  const [refused, setRefused] = useState<number[]>([]);
  const agreed = moves.filter(({ visitId }) => !refused.includes(visitId));
  return (
    <Form
      action={t('plan.save', { n: agreed.length })}
      submit={async () => {
        await send.mutateAsync({
          path: '/visits/move-all',
          body: {
            moves: agreed.map(({ visitId, version, newStartsAt }) => ({ visitId, version, startsAt: newStartsAt })),
          },
        });
        close();
      }}
    >
      <p className="wide">{t('plan.how')}</p>
      <ul className="calls wide">
        {moves.map(({ visitId, patient, guardian, startsAt, newStartsAt }) => (
          <li key={visitId}>
            <label className="check">
              <input
                type="checkbox"
                checked={!refused.includes(visitId)}
                onChange={({ target }) =>
                  setRefused(target.checked ? refused.filter((id) => id !== visitId) : [...refused, visitId])
                }
              />
              <span>
                <strong>{patient.fullName}</strong>
                {t('plan.move', { from: time(startsAt), to: time(newStartsAt) })}
              </span>
            </label>
            {guardian?.phone && (
              <a href={`tel:${guardian.phone}`} dir="ltr">
                {guardian.phone}
              </a>
            )}
          </li>
        ))}
      </ul>
    </Form>
  );
}

interface Quality {
  turns: { visits: number; error: number; ruleError: number; inside: number; width: number } | null;
  missed: { visits: number; error: number; averageError: number; isUsed: boolean } | null;
}

/** Tells the owner how far the predictions can be trusted, in this clinic and lately. */
export function Predictions() {
  const { t, number } = useText();
  const quality = useReport<Quality>('/day/quality');
  const minutes = (value: number) => t('minutes', { n: number(value, 1) });
  return (
    <Loaded from={quality}>
      {({ turns, missed }) => (
        <>
          <Card title={t('quality.turns')}>
            <p className="muted">{t('quality.turns-note')}</p>
            {turns ? (
              <>
                <Numbers
                  items={[
                    { title: t('quality.error'), value: minutes(turns.error) },
                    { title: t('quality.rule'), value: minutes(turns.ruleError) },
                    { title: t('quality.inside'), value: `${number(turns.inside * 100, 0)}%` },
                    { title: t('quality.width'), value: minutes(turns.width) },
                  ]}
                />
                <p>{t(turns.error < turns.ruleError ? 'quality.better' : 'quality.worse')}</p>
              </>
            ) : (
              <p>{t('quality.none')}</p>
            )}
          </Card>
          <Card title={t('quality.missed')}>
            <p>{t(!missed ? 'quality.none' : missed.isUsed ? 'quality.learned' : 'quality.average')}</p>
            {missed && (
              <Table
                label={t('quality.missed')}
                empty=""
                rows={[
                  { id: 'own', name: t('quality.chosen'), error: missed.error },
                  { id: 'average', name: t('quality.plain'), error: missed.averageError },
                ]}
                columns={[
                  { title: t('quality.way'), show: (row) => <strong>{row.name}</strong> },
                  { title: t('quality.brier'), show: (row) => number(row.error, 3), isNumber: true },
                ]}
              />
            )}
          </Card>
        </>
      )}
    </Loaded>
  );
}
