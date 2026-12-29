import { type ReactNode, useEffect, useState } from 'react';
import { ApiError } from '../lib/api.ts';
import { useText } from '../lib/language.tsx';
import type { Turn, VisitStatus } from '../lib/types.ts';
import { Button, Failure, Notice } from '../ui/basics.tsx';

export interface Found {
  patients: {
    pass: string;
    name: string;
    visit: { startsAt: string; doctor: string; isHere: boolean; opensAt: string } | null;
  }[];
  doctors: { id: number; name: string; wait: number; isFull: boolean }[];
}
export interface Arriving {
  pass: string;
  doctorId?: number;
}
/** What anyone with the family's link may see. */
export interface Tracked {
  number: number;
  doctor: string;
  status: VisitStatus;
  before: number;
  turn: Turn | null;
  backBy: string | null;
}
export interface Ticket extends Tracked {
  key: string;
  picture: string;
}

/** For each patient: check in for the booked visit, or choose a doctor and take a turn. */
export function Arrivals({ found, send }: { found: Found; send: (one: Arriving) => Promise<unknown> }) {
  const { t, time } = useText();
  const [busy, setBusy] = useState(false);
  // Check-in opens by itself when its time comes.
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 15_000);
    return () => clearInterval(timer);
  }, []);
  const [error, setError] = useState<ApiError | null>(null);
  const press = async (one: Arriving) => {
    setBusy(true);
    setError(null);
    try {
      await send(one);
    } catch (problem) {
      if (!(problem instanceof ApiError)) throw problem;
      setError(problem);
    } finally {
      setBusy(false);
    }
  };
  const { doctors } = found;
  const choose = (pass: string): ReactNode => {
    if (!doctors.length) return <Notice tone="warn">{t('gate.no-doctor')}</Notice>;
    return (
      <>
        <p>{t('gate.choose')}</p>
        <ul className="doctors">
          {doctors.map(({ id, name, wait, isFull }) => (
            <li key={id}>
              <button type="button" disabled={busy || isFull} onClick={() => void press({ pass, doctorId: id })}>
                <strong>{name}</strong>
                <small>{isFull ? t('gate.full') : wait ? t('gate.wait', { n: wait }) : t('gate.no-wait')}</small>
              </button>
            </li>
          ))}
        </ul>
      </>
    );
  };
  return (
    <>
      {error && <Failure error={error} />}
      {found.patients.map(({ pass, name, visit }) => {
        const isEarly = visit && !visit.isHere && new Date(visit.opensAt).getTime() > now;
        return (
          <section key={pass} className="arrival" aria-label={name}>
            <h2>{name}</h2>
            {!visit && choose(pass)}
            {visit && (
              <p>
                {visit.doctor} · {time(visit.startsAt)}
              </p>
            )}
            {isEarly && <Notice tone="warn">{t('gate.early', { time: time(visit.opensAt) })}</Notice>}
            {visit && !isEarly && (
              <Button look="main" busy={busy} onClick={() => void press({ pass })}>
                {t(visit.isHere ? 'gate.show' : 'gate.here')}
              </Button>
            )}
          </section>
        );
      })}
    </>
  );
}
