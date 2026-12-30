import { type MouseEvent, useState } from 'react';
import { NavLink, Outlet, useNavigate } from 'react-router';
import { call, queryClient, useRead } from './lib/api.ts';
import { LanguageSwitch, useText } from './lib/language.tsx';
import { useCan, useMe } from './lib/session.tsx';
import type { Clinic, Permission } from './lib/types.ts';
import type { Word } from './lib/words.ts';
import { Button } from './ui/basics.tsx';
import { Face } from './ui/face.tsx';
import { Mark } from './ui/giraffe.tsx';
import { Icon } from './ui/icons.tsx';

type Item =
  | 'dashboard'
  | 'today'
  | 'emergency'
  | 'beds'
  | 'surgery'
  | 'tests'
  | 'patients'
  | 'vaccines'
  | 'warnings'
  | 'medicines'
  | 'money'
  | 'bills'
  | 'messages'
  | 'staff'
  | 'setup'
  | 'settings'
  | 'log';
/** Each page, and the permissions of which one is enough to open it. */
const items: [Item, ...Permission[]][] = [
  ['dashboard', 'report.read'],
  ['today', 'visit.read'],
  ['emergency', 'er.arrive'],
  ['beds', 'bed.read'],
  ['surgery', 'surgery.read'],
  ['tests', 'test.read'],
  ['patients', 'family.read'],
  ['vaccines', 'vaccine.read'],
  ['warnings', 'measure', 'medical', 'stock.write'],
  ['medicines', 'catalogue.write'],
  ['money', 'money.take'],
  ['bills', 'bill.write'],
  ['messages', 'message.read'],
  ['staff', 'staff.manage'],
  ['setup', 'settings.manage'],
  ['settings', 'settings.manage'],
  ['log', 'audit.read'],
];
const tourKey = 'clinic-tour-seen';

export function Shell() {
  const { t, code } = useText();
  const { data: clinic } = useRead<Clinic>('/clinic');
  const navigate = useNavigate();
  const me = useMe();
  const can = useCan();
  const [open, setOpen] = useState(false);
  const [chosen, setStep] = useState<number | null>();
  // The first visit on a device starts the tour by itself.
  const step = chosen === undefined ? (localStorage.getItem(tourKey) ? null : 0) : chosen;
  // Opening a page folds the card, so that it never hides the work.
  const [folded, setFolded] = useState(false);
  const mine = items.filter(([, ...permissions]) => permissions.some(can));

  function endTour() {
    localStorage.setItem(tourKey, '1');
    setStep(null);
  }
  function foldTour({ target }: MouseEvent) {
    const link = (target as Element).closest('a');
    if (step === null || !link || link.hash) return;
    localStorage.setItem(tourKey, '1');
    setStep(step);
    setFolded(true);
  }
  async function signOut() {
    await call('POST', '/auth/sign-out');
    queryClient.clear();
    void navigate('/sign-in');
  }
  const shown = step === null ? null : (mine[step]?.[0] ?? null);
  const spot = folded ? null : shown;

  return (
    <div className="shell" onClickCapture={foldTour}>
      <a className="skip" href="#content">
        {t('skip')}
      </a>
      <aside className={open || spot ? 'side open' : 'side'}>
        <div className="brand">
          <Mark />
          <strong>{clinic?.name}</strong>
          <button
            type="button"
            className="menu"
            aria-expanded={open}
            aria-controls="menu"
            onClick={() => setOpen(!open)}
          >
            {t('menu')}
          </button>
        </div>
        <nav id="menu" aria-label={t('menu')} onClick={() => setOpen(false)}>
          {mine.map(([item]) => (
            <NavLink
              key={item}
              to={`/${item}`}
              className={({ isActive }) => [isActive && 'active', spot === item && 'spot'].filter(Boolean).join(' ')}
            >
              <Icon name={item} />
              {t(`nav.${item}`)}
            </NavLink>
          ))}
        </nav>
      </aside>
      <div>
        <div className="top">
          <span className="clinic">{clinic?.name}</span>
          <div className="row">
            <NavLink to="/account">
              <Face name={me.name} id={me.id} />
              <span>
                <strong>{[me.title, me.name].filter(Boolean).join(' ')}</strong>
                <small>{code('role', me.role)}</small>
              </span>
            </NavLink>
            <LanguageSwitch />
            <button
              type="button"
              className="link"
              onClick={() => {
                setStep(0);
                setFolded(false);
              }}
            >
              {t('tour.again')}
            </button>
            <button type="button" className="link" onClick={signOut}>
              {t('sign-out')}
            </button>
          </div>
        </div>
        <main id="content" tabIndex={-1}>
          <Outlet />
        </main>
      </div>
      {step !== null && shown && folded && (
        <section className="tour folded" aria-label={t('tour')}>
          <Button look="main" onClick={() => setFolded(false)}>
            {t('tour.go-on')}
          </Button>
          <Button look="quiet" onClick={endTour}>
            {t('tour.skip')}
          </Button>
        </section>
      )}
      {step !== null && shown && !folded && (
        <section className="tour" aria-label={t('tour')} aria-live="polite">
          <p className="muted">{t('tour.step', { n: step + 1, all: mine.length })}</p>
          <h2>{t(`nav.${shown}`)}</h2>
          <p>{t(`tour.${shown}` as Word)}</p>
          <div className="row">
            <Button look="main" onClick={() => (step + 1 < mine.length ? setStep(step + 1) : endTour())}>
              {t(step + 1 < mine.length ? 'next' : 'tour.done')}
            </Button>
            <Button look="quiet" onClick={endTour}>
              {t('tour.skip')}
            </Button>
          </div>
        </section>
      )}
    </div>
  );
}
