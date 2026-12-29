import { useEffect, useState } from 'react';
import { useText } from '../lib/language.tsx';
import { Button } from '../ui/basics.tsx';
import { Mark } from '../ui/giraffe.tsx';
import { Picture, type PictureName, pictureNames } from './pictures.tsx';

function mix<T>(list: T[]): T[] {
  const mixed = [...list];
  for (let last = mixed.length - 1; last > 0; last--) {
    const other = Math.floor(Math.random() * (last + 1));
    [mixed[last], mixed[other]] = [mixed[other], mixed[last]];
  }
  return mixed;
}
const deal = (pairs: number) => {
  const chosen = mix(pictureNames).slice(0, pairs);
  return mix([...chosen, ...chosen]);
};
const first = 6;

/** Two of each picture lie face down. For small children too: there is no clock. */
export function Pairs() {
  const { t, code, number } = useText();
  const [cards, setCards] = useState(() => deal(first));
  const [open, setOpen] = useState<number[]>([]);
  const [found, setFound] = useState<PictureName[]>([]);
  const [tries, setTries] = useState(0);
  const pairs = cards.length / 2;
  const isDone = found.length === pairs;

  useEffect(() => {
    if (open.length < 2) return;
    const timer = setTimeout(() => setOpen([]), 1200);
    return () => clearTimeout(timer);
  }, [open]);

  function turn(index: number) {
    if (open.includes(index) || found.includes(cards[index])) return;
    const now = open.length === 2 ? [index] : [...open, index];
    if (now.length === 2) {
      setTries(tries + 1);
      if (cards[now[0]] === cards[now[1]]) {
        setFound([...found, cards[index]]);
        return setOpen([]);
      }
    }
    setOpen(now);
  }
  function again(count: number) {
    setCards(deal(count));
    setOpen([]);
    setFound([]);
    setTries(0);
  }

  return (
    <div className="pairs">
      <p className="feed-top" role="status">
        <span>
          {t('pairs.found')} <b>{`${number(found.length)} / ${number(pairs)}`}</b>
        </span>
        <span>
          {t('pairs.tries')} <b>{number(tries)}</b>
        </span>
      </p>
      <ul>
        {cards.map((picture, index) => {
          const isFound = found.includes(picture);
          const isOpen = isFound || open.includes(index);
          return (
            <li key={index}>
              <button
                type="button"
                className={['flip', isOpen && 'open', isFound && 'found'].filter(Boolean).join(' ')}
                aria-label={`${t('pairs.card', { p: index + 1 })}: ${isOpen ? code('picture', picture) : t('pairs.closed')}`}
                onClick={() => turn(index)}
              >
                {isOpen ? (
                  <svg viewBox="0 0 40 40" aria-hidden="true">
                    <Picture name={picture} />
                  </svg>
                ) : (
                  <Mark />
                )}
              </button>
            </li>
          );
        })}
      </ul>
      {isDone ? (
        <div className="row pairs-end">
          <strong role="status">{t('pairs.done')}</strong>
          <Button look="main" onClick={() => again(pictureNames.length)}>
            {t('play.again')}
          </Button>
        </div>
      ) : (
        <p className="muted">{t('pairs.how')}</p>
      )}
    </div>
  );
}
