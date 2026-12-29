import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';
import { ApiError, call, useRead } from '../lib/api.ts';
import { LanguageSwitch, useText } from '../lib/language.tsx';
import type { Clinic } from '../lib/types.ts';
import { Button, Loading, Notice, Page } from '../ui/basics.tsx';
import { Field, Form, Pick } from '../ui/form.tsx';
import { Giraffe } from '../ui/giraffe.tsx';
import { Arrivals, type Found, type Ticket } from './arrivals.tsx';
import { TurnTime } from './day.tsx';

type View =
  | { at: 'start' }
  | { at: 'who' }
  | { at: 'choose'; found: Found }
  | { at: 'ticket'; ticket: Ticket }
  | { at: 'called' };

/** After this long without a touch, the next family must not see the last one. */
const quiet = 60_000;

/** The screen at the entrance. A family checks in or takes a turn, and leaves with a number and a link. */
export function GatePage() {
  const { t, language } = useText();
  const { data: clinic } = useRead<Clinic>('/clinic', 60_000);
  const gate = useRead<{ name: string; code: { picture: string; until: string } }>('/gate', 60_000);
  const [view, setView] = useState<View>({ at: 'start' });
  const start = () => setView({ at: 'start' });
  const isBusy = view.at !== 'start';

  useEffect(() => {
    if (!isBusy) return;
    let timer = setTimeout(start, quiet);
    const touched = () => {
      clearTimeout(timer);
      timer = setTimeout(start, quiet);
    };
    const signs = ['pointerdown', 'keydown'] as const;
    for (const sign of signs) document.addEventListener(sign, touched);
    return () => {
      clearTimeout(timer);
      for (const sign of signs) document.removeEventListener(sign, touched);
    };
  }, [isBusy]);

  const ask = async (kind: 'NEW_FAMILY' | 'HELP') => {
    await call('POST', '/gate/call', { kind });
    setView({ at: 'called' });
  };

  const closed = gate.error?.status === 401 || gate.error?.status === 403;
  return (
    <main className="board gate">
      <Page title={clinic?.name ?? t('gate')} note={t('gate.welcome')} actions={<LanguageSwitch />}>
        <section className="card">
          {closed ? (
            <>
              <Notice tone="warn">{t('gate.closed')}</Notice>
              <Link to="/sign-in">{t('staff.door')}</Link>
            </>
          ) : !gate.data ? (
            <Loading />
          ) : view.at === 'start' ? (
            <div className="gate-start">
              <div className="choices">
                <Button look="main" onClick={() => setView({ at: 'who' })}>
                  {t('gate.start')}
                </Button>
                <Button onClick={() => void ask('NEW_FAMILY')}>{t('gate.new')}</Button>
                <Button look="quiet" onClick={() => void ask('HELP')}>
                  {t('gate.help')}
                </Button>
              </div>
              <figure>
                <img src={gate.data.code.picture} alt={t('gate.scan')} width="180" height="180" />
                <figcaption>{t('gate.scan')}</figcaption>
              </figure>
            </div>
          ) : view.at === 'who' ? (
            <Who key={language} onFound={(found) => setView({ at: 'choose', found })} onBack={start} />
          ) : view.at === 'choose' ? (
            <>
              <Arrivals
                found={view.found}
                send={async (one) => setView({ at: 'ticket', ticket: await call<Ticket>('POST', '/gate/arrive', one) })}
              />
              <div className="row end">
                <Button look="quiet" onClick={start}>
                  {t('gate.stop')}
                </Button>
              </div>
            </>
          ) : view.at === 'ticket' ? (
            <TicketView ticket={view.ticket} onDone={start} />
          ) : (
            <div className="ticket" role="status">
              <h2>{t('gate.called')}</h2>
              <p>{t('gate.called-note')}</p>
              <Button look="main" onClick={start}>
                {t('gate.done')}
              </Button>
            </div>
          )}
        </section>
      </Page>
      <Giraffe />
    </main>
  );
}

const upTo = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, index) => from + index);

function Who({ onFound, onBack }: { onFound: (found: Found) => void; onBack: () => void }) {
  const { t, code, number, today } = useText();
  const { data: clinic } = useRead<Clinic>('/clinic');
  const oldest = clinic?.patients === 'EVERYONE' ? 110 : 18;
  const year = Number(today().slice(0, 4));
  return (
    <Form<{ phone?: string; day?: string; month?: string; year?: string }>
      action={t('gate.next')}
      submit={async (values) => {
        const missing = (['day', 'month', 'year'] as const).filter((name) => !values[name]);
        if (missing.length)
          throw new ApiError(422, {
            code: 'check_fields',
            fields: Object.fromEntries(missing.map((name) => [name, 'needed'])),
          });
        const two = (text = '') => text.padStart(2, '0');
        const birthDate = `${values.year}-${two(values.month)}-${two(values.day)}`;
        onFound(await call<Found>('POST', '/gate/find', { phone: values.phone, birthDate }));
      }}
      more={
        <Button look="quiet" onClick={onBack}>
          {t('gate.stop')}
        </Button>
      }
    >
      <Field
        label={t('gate.phone')}
        name="phone"
        type="tel"
        inputMode="tel"
        dir="ltr"
        autoComplete="off"
        wide
        autoFocus
      />
      <fieldset className="wide birth">
        <legend>{t('gate.birth')}</legend>
        <Pick
          label={t('gate.day')}
          name="day"
          empty="–"
          options={upTo(1, 31).map((value) => ({ value, title: number(value) }))}
        />
        <Pick
          label={t('gate.month')}
          name="month"
          empty="–"
          options={upTo(1, 12).map((value) => ({ value, title: code('month', String(value)) }))}
        />
        <Pick
          label={t('gate.year')}
          name="year"
          empty="–"
          options={upTo(year - oldest, year)
            .toReversed()
            .map((value) => ({ value, title: String(value) }))}
        />
      </fieldset>
    </Form>
  );
}

function TicketView({ ticket, onDone }: { ticket: Ticket; onDone: () => void }) {
  const { t, number } = useText();
  const done = useRef<HTMLHeadingElement>(null);
  useEffect(() => done.current?.focus(), []);
  return (
    <div className="ticket">
      <h2 ref={done} tabIndex={-1}>
        {t('turn.mine')}
      </h2>
      <p className="big-code">{number(ticket.number)}</p>
      <p>
        {ticket.doctor} <TurnTime turn={ticket.turn} />
      </p>
      <img src={ticket.picture} alt={t('gate.follow')} width="180" height="180" />
      <p>{t('gate.follow')}</p>
      <Button look="main" onClick={onDone}>
        {t('gate.done')}
      </Button>
    </div>
  );
}
