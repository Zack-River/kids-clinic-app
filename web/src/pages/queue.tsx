import { useEffect, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useText } from '../lib/language.tsx';
import { Page } from '../ui/basics.tsx';
import { Giraffe } from '../ui/giraffe.tsx';

interface Row {
  number: number;
  doctor: string;
}
interface Board {
  day: string;
  now: Row[];
  waiting: Row[];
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

/** Reads the visits again when the waiting room changes. */
export function useLiveVisits(): void {
  const board = useBoard();
  const client = useQueryClient();
  useEffect(() => {
    if (board)
      void client.invalidateQueries({ predicate: ({ queryKey }) => String(queryKey[0]).startsWith('/visits') });
  }, [board, client]);
}

/** The screen on the waiting-room wall. Numbers only. */
export function QueuePage() {
  const { t } = useText();
  const board = useBoard();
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
            {board?.waiting.map(({ number, doctor }) => (
              <li key={number}>
                <b>{number}</b> <span>{doctor}</span>
              </li>
            ))}
          </ol>
        </section>
      </Page>
      <Giraffe />
    </main>
  );
}
