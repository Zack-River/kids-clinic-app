import { useEffect, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router';
import { useRead } from '../lib/api.ts';
import { useText } from '../lib/language.tsx';
import type { Clinic, Turn } from '../lib/types.ts';
import { Page } from '../ui/basics.tsx';
import { Giraffe } from '../ui/giraffe.tsx';
import { TurnTime } from './day.tsx';

interface Row {
  number: number;
  doctor: string;
}
interface Board {
  day: string;
  now: Row[];
  waiting: (Row & { turn: Turn | null })[];
}

/** Hears each change in the waiting room. The browser connects again by itself. */
export function useBoard(): Board | null {
  const [board, setBoard] = useState<Board | null>(null);
  useEffect(() => {
    const line = new EventSource('/api/queue/live');
    line.onmessage = ({ data }) => setBoard(JSON.parse(data) as Board);
    return () => line.close();
  }, []);
  return board;
}

/** Reads the visits and the predictions again when the waiting room changes. */
export function useLiveVisits(): void {
  const board = useBoard();
  const client = useQueryClient();
  useEffect(() => {
    if (board)
      void client.invalidateQueries({
        predicate: ({ queryKey: [path] }) => /^\/(visits|day|gate-calls)/.test(String(path)),
      });
  }, [board, client]);
}

/** The screen on the waiting-room wall. Numbers only. */
export function QueuePage() {
  const { t, uses } = useText();
  const board = useBoard();
  const { data: clinic } = useRead<Clinic>('/clinic', 60_000);
  const { data: invite } = useRead<{ link: string; picture: string }>(uses('games') ? '/queue/invite' : null);
  return (
    <main className="board">
      <Page title={t('queue')}>
        <section aria-live="polite" aria-label={t('queue.now')}>
          <h2>{t('queue.now')}</h2>
          <div className="now">
            {board?.now.length ? (
              board.now.map(({ number, doctor }) => (
                <p key={number}>
                  <b>{number}</b>
                  <span>{doctor}</span>
                </p>
              ))
            ) : (
              <p className="quiet">{t('queue.nobody')}</p>
            )}
          </div>
        </section>
        <section>
          <h2>{t('queue.next')}</h2>
          <ol className="waiting">
            {board?.waiting.map(({ number, doctor, turn }) => (
              <li key={number}>
                <b>{number}</b> <span>{doctor}</span>
                <TurnTime turn={turn} />
              </li>
            ))}
          </ol>
        </section>
        {clinic?.notice && <p className="announce">{clinic.notice}</p>}
        {uses('games') && (
          <p className="invite">
            {invite && <img src={invite.picture} alt={t('play.scan')} width="132" height="132" />}
            <span>
              <strong>{t('play.invite')}</strong>
              <Link to="/play">{t('play.open')}</Link>
            </span>
          </p>
        )}
      </Page>
      <Giraffe />
    </main>
  );
}
