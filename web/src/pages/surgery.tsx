import { useState } from 'react';
import { Link, useParams } from 'react-router';
import { type ApiError, useRead, useSend } from '../lib/api.ts';
import { useText } from '../lib/language.tsx';
import { useList } from '../lib/lists.ts';
import { doctorName } from '../lib/names.ts';
import { useCan } from '../lib/session.tsx';
import type { Person } from '../lib/types.ts';
import { Badge, Button, Card, Failure, Loaded, Notice, Page } from '../ui/basics.tsx';
import { Face } from '../ui/face.tsx';
import { Area, Check, DialogButton, Field, Form, Pick, ReasonButton, useOptions, When } from '../ui/form.tsx';
import { Questions } from './questions.tsx';
import { SurgeryBadge, type SurgeryLine, type SurgeryStatus, useProcedure } from './surgery-parts.tsx';
import { AllergyLine } from './visit.tsx';

type Pause = 'SIGN_IN' | 'TIME_OUT' | 'SIGN_OUT';
interface Surgery extends SurgeryLine {
  note: string | null;
  report: string | null;
  team: { part: string; user: Person }[];
  checks: { item: string; step: Pause; doneAt: string; doneBy: { name: string } }[];
  checklist: Record<Pause, string[]>;
}

export function SurgeryPage() {
  const { t, code, day, time, age } = useText();
  const can = useCan();
  const procedure = useProcedure();
  const surgery = useRead<Surgery>(`/surgeries/${useParams().id}`, 30_000);
  return (
    <Loaded from={surgery}>
      {(found) => {
        const isOpen = found.status === 'REQUESTED' || found.status === 'SCHEDULED';
        return (
          <Page
            title={found.patient.fullName}
            face={<Face name={found.patient.fullName} id={found.patient.id} big />}
            note={
              <>
                {age(found.patient.birthDate)} · {procedure(found)} <SurgeryBadge status={found.status} />
              </>
            }
            actions={<Steps surgery={found} />}
          >
            <Card title={t('surgery')} actions={isOpen && can('surgery.plan') && <Place surgery={found} />}>
              {found.cancelReason && (
                <Notice tone="warn">
                  {t('cancelled')}: {found.cancelReason}
                </Notice>
              )}
              <dl className="facts">
                <dt>{t('patient')}</dt>
                <dd>
                  <Link to={`/patients/${found.patient.id}`}>{t('patient.file')}</Link>
                  {found.admissionId && (
                    <>
                      {' · '}
                      <Link to={`/stays/${found.admissionId}`}>{t('stay')}</Link>
                    </>
                  )}
                </dd>
                <dt>{t('surgeon')}</dt>
                <dd>{doctorName(found.surgeon)}</dd>
                <dt>{t('urgency')}</dt>
                <dd>{code('urgency', found.urgency)}</dd>
                <dt>{t('surgery.wanted-by')}</dt>
                <dd>{day(found.wantedBy)}</dd>
                <dt>{t('theatre')}</dt>
                <dd>
                  {found.theatre && found.startsAt ? (
                    <>
                      <bdi>{found.theatre.name}</bdi> · {day(found.startsAt)} {time(found.startsAt)}
                    </>
                  ) : (
                    t('surgery.no-place')
                  )}
                </dd>
                <dt>{t('surgery.minutes')}</dt>
                <dd>{found.minutes}</dd>
                {found.enteredAt && (
                  <>
                    <dt>{t('surgery.entered')}</dt>
                    <dd>
                      {time(found.enteredAt)}
                      {found.leftAt && ` – ${time(found.leftAt)}`}
                    </dd>
                  </>
                )}
                {found.note && (
                  <>
                    <dt>{t('note')}</dt>
                    <dd className="lines">{found.note}</dd>
                  </>
                )}
                {found.report && (
                  <>
                    <dt>{t('surgery.report')}</dt>
                    <dd className="lines">{found.report}</dd>
                  </>
                )}
              </dl>
            </Card>
            {can('allergy') && <AllergyLine patientId={found.patient.id} />}
            <Card title={t('surgery.team')} actions={isOpen && can('surgery.plan') && <EditTeam surgery={found} />}>
              {found.team.length === 0 && <p className="muted">{t('surgery.no-team')}</p>}
              <dl className="facts">
                {found.team.map(({ part, user }) => [
                  <dt key={`${user.id}p`}>{code('part', part)}</dt>,
                  <dd key={user.id}>{doctorName(user)}</dd>,
                ])}
              </dl>
            </Card>
            {found.status !== 'CANCELLED' && <Checklist surgery={found} />}
            <Questions place="SURGERY" id={found.id} />
          </Page>
        );
      }}
    </Loaded>
  );
}

function Steps({ surgery: { id, status, version } }: { surgery: Surgery }) {
  const { t } = useText();
  const can = useCan();
  const send = useSend();
  const [error, setError] = useState<ApiError | null>(null);
  const go = (to: SurgeryStatus, more: object = {}) =>
    send.mutateAsync({ path: `/surgeries/${id}/step`, body: { to, version, ...more } });
  const step = (word: 'surgery.enter' | 'surgery.leave', to: SurgeryStatus) => (
    <Button
      look="main"
      busy={send.isPending}
      onClick={() => {
        setError(null);
        go(to).catch(setError);
      }}
    >
      {t(word)}
    </Button>
  );
  const isOpen = status === 'REQUESTED' || status === 'SCHEDULED';
  return (
    <div className="row steps">
      {status === 'SCHEDULED' && can('surgery.team') && step('surgery.enter', 'IN_THEATRE')}
      {status === 'IN_THEATRE' && can('surgery.team') && step('surgery.leave', 'RECOVERY')}
      {status === 'RECOVERY' && can('medical') && (
        <DialogButton title={t('surgery.finish')} look="main">
          {(close) => (
            <Form<object>
              action={t('surgery.finish')}
              submit={async (body) => {
                await go('COMPLETED', body);
                close();
              }}
            >
              <Area label={t('surgery.report')} name="report" rows={8} />
            </Form>
          )}
        </DialogButton>
      )}
      {status === 'SCHEDULED' && can('surgery.plan') && (
        <ReasonButton title="surgery.unplace" look="quiet" send={(body) => go('REQUESTED', body)} />
      )}
      {isOpen && can('surgery.plan') && (
        <ReasonButton title="surgery.cancel" look="quiet" send={(body) => go('CANCELLED', body)} />
      )}
      {error && <Failure error={error} />}
    </div>
  );
}

function Place({ surgery }: { surgery: Surgery }) {
  const { t } = useText();
  const send = useSend();
  const { data: theatres = [] } = useList('theatres');
  return (
    <DialogButton title={t('surgery.place')}>
      {(close) => (
        <Form<object>
          action={t('save')}
          submit={async (body) => {
            const path = `/surgeries/${surgery.id}/place`;
            await send.mutateAsync({ path, body: { ...body, version: surgery.version } });
            close();
          }}
        >
          <Pick
            label={t('theatre')}
            name="theatreId"
            isNumber
            defaultValue={surgery.theatre?.id}
            options={theatres.filter(({ isActive }) => isActive).map((one) => ({ value: one.id, title: one.name }))}
          />
          <When label={t('time')} name="startsAt" value={surgery.startsAt ?? undefined} inHours={24} />
          <Field label={t('surgery.minutes')} name="minutes" type="number" defaultValue={surgery.minutes} />
        </Form>
      )}
    </DialogButton>
  );
}

const places = [0, 1, 2, 3, 4, 5];
function EditTeam({ surgery }: { surgery: Surgery }) {
  const { t, code } = useText();
  const options = useOptions();
  const send = useSend();
  const { data: people = [] } = useRead<(Person & { role: string })[]>('/staff/names');
  return (
    <DialogButton title={t('edit')}>
      {(close) => (
        <Form<{ team?: { userId?: number; part: string }[] }>
          action={t('save')}
          submit={async ({ team = [] }) => {
            await send.mutateAsync({
              method: 'PUT',
              path: `/surgeries/${surgery.id}/team`,
              body: { team: team.filter(({ userId }) => userId), version: surgery.version },
            });
            close();
          }}
        >
          {places.map((place) => [
            <Pick
              key={`${place}w${people.length}`}
              label={`${t('surgery.member')} ${place + 1}`}
              name={`team.${place}.userId`}
              isNumber
              empty="–"
              defaultValue={surgery.team[place]?.user.id}
              options={people
                .filter(({ id }) => id !== surgery.surgeon.id)
                .map((one) => ({ value: one.id, title: `${doctorName(one)} · ${code('role', one.role)}` }))}
            />,
            <Pick
              key={place}
              label={`${t('surgery.part')} ${place + 1}`}
              name={`team.${place}.part`}
              defaultValue={surgery.team[place]?.part}
              options={options('part', ['ASSISTANT', 'ANAESTHETIST', 'NURSE'])}
            />,
          ])}
        </Form>
      )}
    </DialogButton>
  );
}

/** Three pauses for safety. The next one opens only when the one before it is complete. */
function Checklist({ surgery }: { surgery: Surgery }) {
  const { t, code, time } = useText();
  const can = useCan()('surgery.team');
  const send = useSend();
  const done = new Map(surgery.checks.map((one) => [one.item, one]));
  const isFull = (pause: Pause) => surgery.checklist[pause].every((item) => done.has(item));
  const isOpen: Record<Pause, boolean> = {
    SIGN_IN: surgery.status === 'SCHEDULED',
    TIME_OUT: surgery.status === 'IN_THEATRE',
    SIGN_OUT: surgery.status === 'IN_THEATRE' && isFull('TIME_OUT'),
  };
  return (
    <Card title={t('checklist')}>
      <p className="muted">{t('checklist.note')}</p>
      <div className="pauses">
        {(['SIGN_IN', 'TIME_OUT', 'SIGN_OUT'] as const).map((pause) => {
          const missing = surgery.checklist[pause].filter((item) => !done.has(item));
          return (
            <section key={pause} aria-label={code('pause', pause)}>
              <p className="row">
                <strong>{code('pause', pause)}</strong>
                {!missing.length && <Badge tone="good">{t('checklist.full')}</Badge>}
              </p>
              <ul>
                {surgery.checklist[pause]
                  .filter((item) => done.has(item))
                  .map((item) => (
                    <li key={item}>
                      ✓ {code('check', item)}{' '}
                      <small className="muted">
                        {done.get(item)!.doneBy.name} · {time(done.get(item)!.doneAt)}
                      </small>
                    </li>
                  ))}
                {!(can && isOpen[pause]) && missing.map((item) => <li key={item}>○ {code('check', item)}</li>)}
              </ul>
              {can && isOpen[pause] && missing.length > 0 && (
                <Form<Record<string, boolean>>
                  key={missing.length}
                  action={t('checklist.confirm')}
                  submit={async (values) => {
                    const items = missing.filter((item) => values[item]);
                    if (items.length)
                      await send.mutateAsync({ path: `/surgeries/${surgery.id}/checks`, body: { items } });
                  }}
                >
                  <div className="wide">
                    {missing.map((item) => (
                      <Check key={item} label={code('check', item)} name={item} />
                    ))}
                  </div>
                </Form>
              )}
            </section>
          );
        })}
      </div>
    </Card>
  );
}
