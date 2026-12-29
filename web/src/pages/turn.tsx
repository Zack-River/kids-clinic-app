import { useEffect, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Link, useParams } from 'react-router';
import { useRead } from '../lib/api.ts';
import { LanguageSwitch, useText } from '../lib/language.tsx';
import type { Clinic, VisitStatus } from '../lib/types.ts';
import { myNumber } from '../play/my-number.ts';
import { Button, Loaded, Notice, Page } from '../ui/basics.tsx';
import { Dialog } from '../ui/form.tsx';
import { Mark } from '../ui/giraffe.tsx';
import type { Tracked } from './arrivals.tsx';
import { TurnTime } from './day.tsx';
import { useBoard } from './queue.tsx';

const path: VisitStatus[] = ['CHECKED_IN', 'WITH_DOCTOR', 'COMPLETED'];

/** One family follows its own turn, from the entrance to the end. The page shows no name. */
export function TurnPage() {
  const { t } = useText();
  const { key } = useParams();
  const { data: clinic } = useRead<Clinic>('/clinic');
  const address = `/turns/${key}`;
  const tracked = useRead<Tracked>(address, 30_000);
  const board = useBoard();
  const client = useQueryClient();
  useEffect(() => {
    if (board) void client.invalidateQueries({ queryKey: [address] });
  }, [board, client, address]);

  return (
    <div className="parent">
      <header>
        <Link to="/parent" className="brand">
          <Mark />
          <strong>{clinic?.name}</strong>
        </Link>
        <div className="row">
          <LanguageSwitch />
        </div>
      </header>
      {clinic?.notice && <p className="announce">{clinic.notice}</p>}
      <main>
        <Page title={t('tracker')}>
          <Loaded from={tracked}>{(turn) => <Following turn={turn} />}</Loaded>
        </Page>
      </main>
    </div>
  );
}

function Following({ turn }: { turn: Tracked }) {
  const { t, code, number, time } = useText();
  const { status, before, backBy } = turn;
  const isCalled = status === 'WITH_DOCTOR';
  const place = path.indexOf(status);

  const news = isCalled
    ? t('turn.now')
    : status === 'COMPLETED'
      ? t('tracker.finished')
      : status !== 'CHECKED_IN'
        ? t('tracker.ask')
        : before
          ? t('turn.before', { n: before })
          : t('turn.next');
  return (
    <>
      <section className="card ticket">
        <p className="big-code">{number(turn.number)}</p>
        <p>{turn.doctor}</p>
        <p role="status" className={isCalled ? 'news called' : 'news'}>
          {news} {status === 'CHECKED_IN' && <TurnTime turn={turn.turn} />}
        </p>
        {backBy && <Notice tone="good">{t('tracker.back', { time: time(backBy) })}</Notice>}
        {place >= 0 && (
          <ol className="track">
            {path.map((step, index) => (
              <li
                key={step}
                className={index < place || status === 'COMPLETED' ? 'past' : index === place ? 'here' : ''}
                aria-current={index === place ? 'step' : undefined}
              >
                {code('tracker', step)}
              </li>
            ))}
          </ol>
        )}
        {status === 'CHECKED_IN' && <p className="muted">{t('tracker.keep-open')}</p>}
      </section>
      {status === 'CHECKED_IN' && (
        <p className="invite">
          <Mark />
          <span>
            <strong>{t('play.invite')}</strong>
            <Link to="/play" onClick={() => myNumber.set(String(turn.number))}>
              {t('play.open')}
            </Link>
          </span>
        </p>
      )}
      {isCalled && <Called turn={turn} />}
    </>
  );
}

/** Shown at each call until the family answers it. */
function Called({ turn }: { turn: Tracked }) {
  const { t, number } = useText();
  const [seen, setSeen] = useState(false);
  useEffect(() => void navigator.vibrate?.([300, 150, 300, 150, 300]), []);
  if (seen) return null;
  return (
    <Dialog title={t('turn.now')} onClose={() => setSeen(true)}>
      <p className="big-code">{number(turn.number)}</p>
      <p>{turn.doctor}</p>
      <div className="row end">
        <Button look="main" onClick={() => setSeen(true)}>
          {t('turn.coming')}
        </Button>
      </div>
    </Dialog>
  );
}
