import { useState } from 'react';
import { NavLink, Outlet, useNavigate } from 'react-router';
import { call, queryClient, useRead } from './lib/api.ts';
import { LanguageSwitch, useText } from './lib/language.tsx';
import { useCan, useMe } from './lib/session.tsx';
import type { Clinic, Permission } from './lib/types.ts';
import type { Word } from './lib/words.ts';
import { Button } from './ui/basics.tsx';

export function DemoBar() {
  const { data } = useRead<Clinic>('/clinic');
  const { t } = useText();
  return data?.demo ? <p className="demo-bar">{t('demo.bar')}</p> : null;
}

type Item =
  'dashboard' | 'today' | 'children' | 'vaccines' | 'medicines' | 'money' | 'messages' | 'staff' | 'settings' | 'log';
const items: [Item, Permission][] = [
  ['dashboard', 'report.read'],
  ['today', 'visit.read'],
  ['children', 'family.read'],
  ['vaccines', 'vaccine.read'],
  ['medicines', 'catalogue.write'],
  ['money', 'money.take'],
  ['messages', 'message.read'],
  ['staff', 'staff.manage'],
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
  // The first visit to a demo starts the tour by itself.
  const step = chosen === undefined ? (clinic?.demo && !localStorage.getItem(tourKey) ? 0 : null) : chosen;
  const mine = items.filter(([, permission]) => can(permission));

  function endTour() {
    localStorage.setItem(tourKey, '1');
    setStep(null);
  }
  async function signOut() {
    await call('POST', '/auth/sign-out');
    queryClient.clear();
    void navigate('/sign-in');
  }
  const shown = step === null ? null : mine[step][0];

  return (
    <div className="shell">
      <a className="skip" href="#content">
        {t('skip')}
      </a>
      <aside className={open || shown ? 'side open' : 'side'}>
        <div className="brand">
          <span className="mark" aria-hidden="true" />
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
              className={({ isActive }) => [isActive && 'active', shown === item && 'spot'].filter(Boolean).join(' ')}
            >
              {t(`nav.${item}`)}
            </NavLink>
          ))}
        </nav>
        <div className="who">
          <NavLink to="/account">
            <strong>{[me.title, me.name].filter(Boolean).join(' ')}</strong>
            <span>{code('role', me.role)}</span>
          </NavLink>
          <div className="row">
            <LanguageSwitch />
            {clinic?.demo && (
              <button type="button" className="link" onClick={() => setStep(0)}>
                {t('tour.again')}
              </button>
            )}
            <button type="button" className="link" onClick={signOut}>
              {t('sign-out')}
            </button>
          </div>
        </div>
      </aside>
      <main id="content" tabIndex={-1}>
        <Outlet />
      </main>
      {step !== null && shown && (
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
