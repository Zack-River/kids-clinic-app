import { type KeyboardEvent, type PointerEvent, useEffect, useRef, useState } from 'react';
import { useText } from '../lib/language.tsx';
import { Button } from '../ui/basics.tsx';
import { Head } from '../ui/giraffe.tsx';
import { Picture, type PictureName } from './pictures.tsx';

const [wide, tall] = [360, 420];
const [mouth, reach] = [330, 40];
const seconds = 45;
const key = 'clinic-feed-best';
const points = { leaf: 1, flower: 2, apple: 3, chilli: -2 } as const;
type Food = keyof typeof points & PictureName;

interface Thing {
  id: number;
  food: Food;
  x: number;
  y: number;
  speed: number;
}
interface World {
  x: number;
  things: Thing[];
  score: number;
  left: number;
  /** Seconds until something else falls. */
  next: number;
  made: number;
}
/** What the fingers or the arrow keys ask for. */
interface Wish {
  to: number | null;
  push: number;
}

const start: World = { x: wide / 2, things: [], score: 0, left: seconds, next: 0.3, made: 0 };
const inside = (x: number) => Math.min(wide - 30, Math.max(30, x));
const part = (dice: number, times: number) => (dice * times) % 1;
const foodFor = (dice: number): Food =>
  dice < 0.55 ? 'leaf' : dice < 0.75 ? 'flower' : dice < 0.86 ? 'apple' : 'chilli';

/** The world a moment later. Everything speeds up a little towards the end. */
function step(world: World, time: number, { to, push }: Wish, dice: number): World {
  const left = Math.max(0, world.left - time);
  const x = inside(to ?? world.x + push * 340 * time);
  let { score, next, made } = world;
  const things: Thing[] = [];
  for (const thing of world.things) {
    const y = thing.y + thing.speed * time;
    if (y >= mouth && thing.y < mouth + 30 && Math.abs(thing.x - x) < reach) {
      score = Math.max(0, score + points[thing.food]);
    } else if (y < tall + 30) things.push({ ...thing, y });
  }
  next -= time;
  if (next <= 0) {
    const haste = 1 - left / seconds;
    next = 0.95 - 0.4 * haste;
    things.push({
      id: made++,
      food: foodFor(dice),
      x: 30 + part(dice, 997) * (wide - 60),
      y: -30,
      speed: 95 + 70 * haste + 45 * part(dice, 7919),
    });
  }
  return { x, things, score, left, next, made };
}

/** Leaves fall and the giraffe eats them. A round is short, and nobody loses. */
export function Feed({ isCalled }: { isCalled: boolean }) {
  const { t, number } = useText();
  const [world, setWorld] = useState(start);
  const [state, setState] = useState<'new' | 'on' | 'paused'>('new');
  const [best, setBest] = useState(() => Number(localStorage.getItem(key)) || 0);
  const wish = useRef<Wish>({ to: null, push: 0 });
  const field = useRef<HTMLDivElement>(null);
  const isOver = world.left === 0;
  const isRunning = state === 'on' && !isOver && !isCalled;

  useEffect(() => {
    if (!isRunning) return;
    let last = performance.now();
    let frame = requestAnimationFrame(function tick(now) {
      // A slow phone gets a slower game, never a jump.
      const time = Math.min(50, Math.max(0, now - last)) / 1000;
      last = now;
      const [asked, dice] = [{ ...wish.current }, Math.random()];
      setWorld((world) => step(world, time, asked, dice));
      frame = requestAnimationFrame(tick);
    });
    const hide = () => document.hidden && setState('paused');
    document.addEventListener('visibilitychange', hide);
    return () => {
      cancelAnimationFrame(frame);
      document.removeEventListener('visibilitychange', hide);
    };
  }, [isRunning]);

  const isBest = isOver && world.score > best;
  function play() {
    if (isBest) {
      localStorage.setItem(key, String(world.score));
      setBest(world.score);
    }
    if (state !== 'paused') setWorld(start);
    wish.current = { to: null, push: 0 };
    setState('on');
    field.current?.focus({ preventScroll: true });
    // On a phone the giraffe stands below the edge of the screen.
    field.current?.scrollIntoView({ block: 'nearest' });
  }
  function point(event: PointerEvent<HTMLDivElement>) {
    if (!isRunning) return;
    const box = event.currentTarget.getBoundingClientRect();
    wish.current = { to: ((event.clientX - box.left) / box.width) * wide, push: 0 };
  }
  function press(event: KeyboardEvent, isDown: boolean) {
    const push = { ArrowLeft: -1, ArrowRight: 1 }[event.key];
    if (!push || !isRunning) return;
    event.preventDefault();
    if (isDown) wish.current = { to: null, push };
    else if (wish.current.push === push) wish.current = { to: null, push: 0 };
  }

  return (
    <div className="feed">
      <p className="feed-top">
        <span>
          {t('play.points')} <b>{number(world.score)}</b>
        </span>
        <span>
          {t('play.time')} <b>{number(Math.ceil(world.left))}</b>
        </span>
        <span>
          {t('play.best')} <b>{number(Math.max(best, isOver ? world.score : 0))}</b>
        </span>
      </p>
      <div
        ref={field}
        className="meadow"
        dir="ltr"
        role="application"
        aria-label={t('play.feed')}
        aria-describedby="feed-how"
        tabIndex={0}
        onPointerDown={point}
        onPointerMove={point}
        onKeyDown={(event) => press(event, true)}
        onKeyUp={(event) => press(event, false)}
      >
        <svg viewBox={`0 0 ${wide} ${tall}`} aria-hidden="true">
          <circle cx="306" cy="58" r="26" fill="#ffd88a" />
          <path d="M0 330Q90 270 190 318T360 300V420H0z" fill="#b9e2d2" />
          <path d="M0 380Q120 345 220 372T360 362V420H0z" fill="#8fcfb6" />
          {world.things.map(({ id, food, x, y }) => (
            <g key={id} transform={`translate(${x - 20} ${y - 20})`}>
              <Picture name={food} />
            </g>
          ))}
          <g className="eater" transform={`translate(${world.x - 40} ${mouth - 10}) scale(2)`}>
            <path d="M13 32h14l3 40H10z" fill="#ffb491" />
            <path d="M14 40l6 2-3 5zM22 38l5 3-5 3z" fill="#ec6f45" />
            <Head />
          </g>
        </svg>
        {!isRunning && !isCalled && (
          <div className="over-meadow" dir="auto">
            {isOver && (
              <p role="status">
                <strong>{t('play.over', { p: number(world.score) })}</strong>
                {isBest && <span>{t('play.new-best')}</span>}
              </p>
            )}
            <Button look="main" onClick={play}>
              {t(state === 'paused' ? 'play.go-on' : isOver ? 'play.again' : 'play.start')}
            </Button>
          </div>
        )}
      </div>
      <p id="feed-how" className="muted">
        {t('play.feed-how')}
      </p>
      {isRunning && <Button onClick={() => setState('paused')}>{t('play.pause')}</Button>}
    </div>
  );
}
