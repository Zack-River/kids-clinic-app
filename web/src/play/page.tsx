import { useEffect, useState } from 'react';
import { Link, Navigate, useParams } from 'react-router';
import { useRead } from '../lib/api.ts';
import { LanguageSwitch, useText } from '../lib/language.tsx';
import type { Clinic } from '../lib/types.ts';
import { TurnTime } from '../pages/day.tsx';
import { useBoard } from '../pages/queue.tsx';
import { Button, Page, Tabs } from '../ui/basics.tsx';
import { Dialog } from '../ui/form.tsx';
import { Mark } from '../ui/giraffe.tsx';
import { Feed } from './feed.tsx';
import { myNumber } from './my-number.ts';
import { Pairs } from './pairs.tsx';

/** Games for a family that waits. The page watches the queue for them, so nobody misses their turn. */
export function PlayPage() {
  const { t, number } = useText();
  const { tab } = useParams();
  const { data: clinic } = useRead<Clinic>('/clinic');
  const board = useBoard();
  const [mine, setMine] = useState(myNumber.get);
  /** The number whose call the family has already seen. */
  const [seen, setSeen] = useState('');
  const call = board?.now.find((one) => String(one.number) === mine);
  const isCalled = Boolean(call) && seen !== mine;
  const place = board?.waiting.find((one) => String(one.number) === mine);
  const before = place ? board!.waiting.filter((one) => one.doctor === place.doctor && one.number < place.number) : [];

  useEffect(() => {
    if (isCalled) navigator.vibrate?.([300, 150, 300, 150, 300]);
  }, [isCalled]);

  const news = !mine
    ? t('turn.why')
    : call
      ? t('turn.now')
      : place
        ? before.length
          ? t('turn.before', { n: before.length })
          : t('turn.next')
        : board
          ? t('turn.unknown')
          : t('loading');

  if (clinic && !clinic.modules.includes('games')) return <Navigate to="/" replace />;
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
      <main>
        <Page title={t('play')}>
          <section className="card my-turn" aria-label={t('queue')}>
            <p>
              {t('queue.now')}
              <span className="row">
                {board?.now.length
                  ? board.now.map((one) => (
                      <b key={one.number} className="turn">
                        {number(one.number)}
                      </b>
                    ))
                  : t('queue.nobody')}
              </span>
            </p>
            <label>
              {t('turn.mine')}
              <input
                inputMode="numeric"
                maxLength={3}
                value={mine}
                onChange={({ target }) => {
                  const typed = target.value.replace(/\D/g, '').replace(/^0+/, '');
                  myNumber.set(typed);
                  setMine(typed);
                }}
              />
            </label>
            <p role="status" className={call ? 'news called' : 'news'}>
              {news} {!call && <TurnTime turn={place?.turn} />}
            </p>
          </section>
          <Tabs
            label={t('play')}
            items={[
              { to: '/play', title: t('play.feed') },
              { to: '/play/pairs', title: t('play.pairs') },
            ]}
          />
          <section className="card">{tab === 'pairs' ? <Pairs /> : <Feed isCalled={isCalled} />}</section>
        </Page>
      </main>
      {isCalled && (
        <Dialog title={t('turn.now')} onClose={() => setSeen(mine)}>
          <p className="big-code">{mine}</p>
          <p>{call!.doctor}</p>
          <div className="row end">
            <Button look="main" onClick={() => setSeen(mine)}>
              {t('turn.coming')}
            </Button>
          </div>
        </Dialog>
      )}
    </div>
  );
}
