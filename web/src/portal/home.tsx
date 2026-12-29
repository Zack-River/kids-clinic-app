import { Link } from 'react-router';
import { useRead } from '../lib/api.ts';
import { useText } from '../lib/language.tsx';
import type { Turn, VisitStatus } from '../lib/types.ts';
import { TurnTime } from '../pages/day.tsx';
import { Card, Page, StatusBadge } from '../ui/basics.tsx';
import { Face } from '../ui/face.tsx';
import { Mark } from '../ui/giraffe.tsx';
import { useParent } from './shell.tsx';

export function ParentHome() {
  const { t, age, uses } = useText();
  const { name, patients } = useParent();
  return (
    <Page title={t('parent.hello', { name })}>
      <MyTurns />
      <ul className="patients">
        {patients.map((patient) => (
          <li key={patient.id}>
            <Link to={`/parent/patients/${patient.id}`}>
              <Face name={patient.fullName} id={patient.id} big />
              <span>
                <strong>{patient.fullName}</strong>
                <small>{age(patient.birthDate)}</small>
              </span>
            </Link>
          </li>
        ))}
      </ul>
      {uses('games') && (
        <p className="invite">
          <Mark />
          <span>
            <strong>{t('play.invite')}</strong>
            <Link to="/play">{t('play.open')}</Link>
          </span>
        </p>
      )}
      {!patients.length && <p className="muted">{t('none')}</p>}
    </Page>
  );
}

interface MyVisit {
  visitId: number;
  patient: string;
  doctor: string;
  queueNumber: number | null;
  status: VisitStatus;
  startsAt: string;
  turn: Turn | null;
}

/** Tells a family when to come, so they can wait at home. */
function MyTurns() {
  const { t, time, number } = useText();
  const { data = [] } = useRead<MyVisit[]>('/portal/today', 30_000);
  if (!data.length) return null;
  return (
    <Card title={t('my-turns')}>
      <ul className="turns">
        {data.map(({ visitId, patient, doctor, queueNumber, status, startsAt, turn }) => (
          <li key={visitId}>
            {queueNumber && <span className="turn">{number(queueNumber)}</span>}
            <span>
              <strong>{patient}</strong>
              {doctor} · {time(startsAt)}
              <TurnTime turn={turn} />
            </span>
            <StatusBadge status={status} />
          </li>
        ))}
      </ul>
      <p className="muted">{t('my-turns.note')}</p>
    </Card>
  );
}
