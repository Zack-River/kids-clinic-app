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
  const { t, age } = useText();
  const { name, children } = useParent();
  return (
    <Page title={t('parent.hello', { name })}>
      <MyTurns />
      <ul className="children">
        {children.map((child) => (
          <li key={child.id}>
            <Link to={`/parent/children/${child.id}`}>
              <Face name={child.fullName} id={child.id} big />
              <span>
                <strong>{child.fullName}</strong>
                <small>{age(child.birthDate)}</small>
              </span>
            </Link>
          </li>
        ))}
      </ul>
      <p className="invite">
        <Mark />
        <span>
          <strong>{t('play.invite')}</strong>
          <Link to="/play">{t('play.open')}</Link>
        </span>
      </p>
      {!children.length && <p className="muted">{t('none')}</p>}
    </Page>
  );
}

interface MyVisit {
  visitId: number;
  child: string;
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
        {data.map(({ visitId, child, doctor, queueNumber, status, startsAt, turn }) => (
          <li key={visitId}>
            {queueNumber && <span className="turn">{number(queueNumber)}</span>}
            <span>
              <strong>{child}</strong>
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
