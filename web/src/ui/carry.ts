import { type PointerEvent, useEffect, useRef, useState } from 'react';

interface Carried {
  id: number;
  x: number;
  y: number;
  /** The place under the pointer that takes it. */
  over: string | null;
}
/** How long a finger rests before it lifts something, so that a swipe still scrolls the page. */
const holdFor = 350;

/**
 * Carries something to a place marked with `data-drop`: at once with a mouse, after a short hold with a finger.
 * Escape puts it back.
 */
export function useCarry(onDrop: (id: number, place: string) => void) {
  const [carried, setCarried] = useState<Carried | null>(null);
  const finish = useRef<(() => void) | null>(null);
  useEffect(() => () => finish.current?.(), []);

  const lift = (id: number) => (down: PointerEvent) => {
    if (down.button !== 0 || finish.current) return;
    const isMouse = down.pointerType === 'mouse';
    const { clientX: fromX, clientY: fromY, pointerId } = down;
    const listening = new AbortController();
    const { signal } = listening;
    let state: 'resting' | 'carried' | 'put back' = 'resting';

    const show = (x: number, y: number) => {
      state = 'carried';
      const place = document.elementFromPoint(x, y)?.closest<HTMLElement>('[data-drop]');
      const over = place?.dataset.drop ?? null;
      setCarried({ id, x, y, over });
      return over;
    };
    const timer = isMouse ? undefined : setTimeout(() => show(fromX, fromY), holdFor);
    const end = () => {
      clearTimeout(timer);
      listening.abort();
      finish.current = null;
      setCarried(null);
    };
    finish.current = end;

    window.addEventListener(
      'pointermove',
      (move) => {
        if (move.pointerId !== pointerId || state === 'put back') return;
        if (state === 'resting' && Math.hypot(move.clientX - fromX, move.clientY - fromY) < 8) return;
        // A finger that moves before it has rested is scrolling.
        if (state === 'resting' && !isMouse) end();
        else show(move.clientX, move.clientY);
      },
      { signal },
    );
    window.addEventListener(
      'pointerup',
      (up) => {
        if (up.pointerId !== pointerId) return;
        const place = state === 'carried' ? show(up.clientX, up.clientY) : null;
        if (state !== 'resting') {
          // The click that follows belongs to the drag, and must not open the patient.
          const swallow = (click: Event) => {
            click.preventDefault();
            click.stopPropagation();
          };
          window.addEventListener('click', swallow, { capture: true, once: true });
          setTimeout(() => window.removeEventListener('click', swallow, { capture: true }));
        }
        end();
        if (place) onDrop(id, place);
      },
      { signal },
    );
    window.addEventListener('pointercancel', end, { signal });
    window.addEventListener(
      'keydown',
      ({ key }) => {
        if (key !== 'Escape' || state !== 'carried') return;
        state = 'put back';
        setCarried(null);
      },
      { signal },
    );
    window.addEventListener('touchmove', (move) => state === 'carried' && move.preventDefault(), {
      signal,
      passive: false,
    });
    // A long press on a link would open the menu of the phone.
    if (!isMouse) window.addEventListener('contextmenu', (menu) => menu.preventDefault(), { signal });
  };
  return { carried, lift };
}
