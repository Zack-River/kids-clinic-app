import { useState } from 'react';
import { Link, Navigate, useParams } from 'react-router';
import { ApiError, useRead, useSend } from '../lib/api.ts';
import { useText } from '../lib/language.tsx';
import { useList } from '../lib/lists.ts';
import { doctorName } from '../lib/names.ts';
import { useCan } from '../lib/session.tsx';
import type { PatientLine, Person } from '../lib/types.ts';
import { Badge, Button, Card, Failure, Loaded, Notice, Page, Table, Tabs, type Tone } from '../ui/basics.tsx';
import { Area, DialogButton, Field, Form, Pick, useOptions } from '../ui/form.tsx';
import { Numbers } from '../ui/numbers.tsx';
import { roomKinds } from './beds.tsx';
import { PatientPicker } from './booking.tsx';
import { type Signs, SignsFields, SignsTable } from './signs.tsx';
import { OrderTests } from './tests.tsx';
import { AllergyLine } from './visit.tsx';

interface Case {
  id: number;
  patientId: number | null;
  knownAs: string | null;
  complaint: string;
  status: 'ARRIVED' | 'WAITING' | 'IN_CARE' | 'CLOSED';
  level: number | null;
  advised: number | null;
  arrivedAt: string;
  triagedAt: string | null;
  seenAt: string | null;
  closedAt: string | null;
  outcome: string | null;
  admissionId: number | null;
  version: number;
  patient: PatientLine | null;
  doctor: Person | null;
  waited: number;
  limit: number | null;
  isLate: boolean;
}
const levelTone: Record<number, Tone> = { 1: 'bad', 2: 'bad', 3: 'warn', 4: 'info', 5: 'good' };
const nameOf = ({ patient, knownAs }: Case) => patient?.fullName ?? knownAs ?? '–';

function Level({ level }: { level: number | null }) {
  const { t, code } = useText();
  return level === null ? (
    <Badge tone="warn">{t('er.not-sorted')}</Badge>
  ) : (
    <Badge tone={levelTone[level]}>
      {level} · {code('level', String(level))}
    </Badge>
  );
}

export function EmergencyPage() {
  const { t } = useText();
  const can = useCan();
  const { tab } = useParams();
  if (tab && !can('er.care')) return <Navigate to="/emergency" replace />;
  return (
    <Page title={t('nav.emergency')} actions={<Arrive />}>
      {can('er.care') && (
        <Tabs
          label={t('nav.emergency')}
          items={[
            { to: '/emergency', title: t('er.board') },
            { to: '/emergency/quality', title: t('er.quality') },
          ]}
        />
      )}
      {tab === 'quality' ? <Quality /> : <Board />}
    </Page>
  );
}

function Arrive() {
  const { t } = useText();
  const send = useSend();
  const [known, setKnown] = useState<PatientLine | null>(null);
  const [isUnknown, setUnknown] = useState(false);
  const back = () => {
    setKnown(null);
    setUnknown(false);
  };
  return (
    <DialogButton title={t('er.arrive')} look="main">
      {(close) =>
        known || isUnknown ? (
          <Form<object>
            action={t('er.arrive')}
            submit={async (body) => {
              await send.mutateAsync({ path: '/emergency', body: { ...body, patientId: known?.id } });
              back();
              close();
            }}
            more={
              <Button look="quiet" onClick={back}>
                {t('back')}
              </Button>
            }
          >
            {known ? (
              <p className="wide">
                <strong>{known.fullName}</strong>
              </p>
            ) : (
              <Field label={t('er.known-as')} name="knownAs" hint={t('er.known-as-hint')} wide />
            )}
            <Field label={t('er.complaint')} name="complaint" wide />
          </Form>
        ) : (
          <>
            <PatientPicker onPick={setKnown} />
            <Button onClick={() => setUnknown(true)}>{t('er.unknown')}</Button>
          </>
        )
      }
    </DialogButton>
  );
}

function Board() {
  const { t, number, time } = useText();
  const can = useCan();
  const board = useRead<{ waiting: Case[]; inCare: Case[] }>('/emergency', 15_000);
  const name = (one: Case) =>
    can('er.care') ? (
      <Link to={`/emergency/case/${one.id}`}>
        <strong>{nameOf(one)}</strong>
      </Link>
    ) : (
      <strong>{nameOf(one)}</strong>
    );
  return (
    <Loaded from={board}>
      {({ waiting, inCare }) => (
        <>
          <Card title={t('er.waiting')}>
            <Numbers
              items={[
                { title: t('er.waiting'), value: number(waiting.length) },
                { title: t('er.in-care'), value: number(inCare.length) },
                { title: t('er.late'), value: number(waiting.filter(({ isLate }) => isLate).length) },
              ]}
            />
            <Table
              label={t('er.waiting')}
              rows={waiting}
              empty={t('er.nobody')}
              columns={[
                { title: t('patient'), show: name },
                { title: t('er.level'), phone: 'corner', show: ({ level }) => <Level level={level} /> },
                { title: t('er.complaint'), show: (one) => one.complaint, phone: 'whole' },
                {
                  title: t('er.waited'),
                  show: (one) => (
                    <>
                      {t('minutes', { n: number(one.waited, 0) })} {one.isLate && <Badge tone="bad">{t('late')}</Badge>}
                    </>
                  ),
                },
                {
                  title: t('er.limit'),
                  show: ({ limit }) => (limit === null ? '–' : limit ? t('minutes', { n: limit }) : t('er.at-once')),
                },
                { title: t('actions'), show: (one) => <CaseSteps one={one} /> },
              ]}
            />
          </Card>
          <Card title={t('er.in-care')}>
            <Table
              label={t('er.in-care')}
              rows={inCare}
              empty={t('none')}
              columns={[
                { title: t('patient'), show: name },
                { title: t('er.level'), phone: 'corner', show: ({ level }) => <Level level={level} /> },
                { title: t('er.complaint'), show: (one) => one.complaint, phone: 'whole' },
                { title: t('doctor'), show: ({ doctor }) => (doctor ? doctorName(doctor) : '–') },
                { title: t('er.seen'), show: ({ seenAt }) => (seenAt ? time(seenAt) : '–') },
                { title: t('actions'), show: (one) => <CaseSteps one={one} /> },
              ]}
            />
          </Card>
        </>
      )}
    </Loaded>
  );
}

function CaseSteps({ one }: { one: Case }) {
  const { t } = useText();
  const can = useCan();
  const send = useSend();
  const [error, setError] = useState<ApiError | null>(null);
  const path = `/emergency/${one.id}`;
  const isWaiting = one.status === 'ARRIVED' || one.status === 'WAITING';
  return (
    <div className="row steps">
      {isWaiting && can('er.care') && <Triage one={one} />}
      {isWaiting && can('medical') && (
        <Button
          look="main"
          busy={send.isPending}
          onClick={() => {
            setError(null);
            send.mutateAsync({ path: `${path}/take`, body: { version: one.version } }).catch(setError);
          }}
        >
          {t('er.take')}
        </Button>
      )}
      {!one.patientId && one.status !== 'CLOSED' && (
        <DialogButton title={t('er.identify')} look="quiet">
          {(close) => (
            <PatientPicker
              onPick={({ id }) => {
                close();
                setError(null);
                send
                  .mutateAsync({ path: `${path}/identify`, body: { patientId: id, version: one.version } })
                  .catch(setError);
              }}
            />
          )}
        </DialogButton>
      )}
      {one.status === 'IN_CARE' && can('medical') && <End one={one} />}
      {error && <Failure error={error} />}
    </div>
  );
}

/** Sorts by urgency. When the signs say it is worse than the nurse chose, a reason is needed. */
function Triage({ one }: { one: Case }) {
  const { t } = useText();
  const options = useOptions();
  const send = useSend();
  const [advised, setAdvised] = useState<number | null>(null);
  return (
    <DialogButton title={t('er.triage')}>
      {(close) => (
        <Form<{ level: number; reason?: string; signs: Record<string, unknown> }>
          action={t('save')}
          submit={async ({ signs, ...body }) => {
            const isMeasured = Object.values(signs).some((value) => typeof value === 'number');
            try {
              await send.mutateAsync({
                path: `/emergency/${one.id}/triage`,
                body: { ...body, signs: isMeasured ? signs : undefined, version: one.version },
              });
              close();
            } catch (error) {
              if (error instanceof ApiError && typeof error.details.advised === 'number')
                setAdvised(error.details.advised);
              throw error;
            }
          }}
        >
          <Pick
            label={t('er.level')}
            name="level"
            isNumber
            defaultValue={one.level ?? 3}
            options={options('level', ['1', '2', '3', '4', '5'])}
          />
          {advised !== null && (
            <div className="wide">
              <Notice tone="warn">{t('er.advised', { level: advised })}</Notice>
              <Field label={t('er.why-lower')} name="reason" />
            </div>
          )}
          <p className="wide muted">{t('er.signs-hint')}</p>
          <SignsFields inside="signs." />
        </Form>
      )}
    </DialogButton>
  );
}

function End({ one }: { one: Case }) {
  const { t, named } = useText();
  const options = useOptions();
  const send = useSend();
  const mayAdmit = useCan()('admit');
  const { data: departments = [] } = useList('departments');
  const [outcome, setOutcome] = useState('HOME');
  const outcomes = ['HOME', 'ADMITTED', 'TRANSFERRED', 'LEFT', 'DIED'];
  return (
    <DialogButton title={t('er.end')} look="main">
      {(close) => (
        <Form<object>
          action={t('er.end')}
          submit={async (body) => {
            await send.mutateAsync({ path: `/emergency/${one.id}/close`, body: { ...body, version: one.version } });
            close();
          }}
        >
          <Pick
            label={t('outcome')}
            name="outcome"
            value={outcome}
            onChange={setOutcome}
            options={options(
              'outcome',
              outcomes.filter((value) => value !== 'ADMITTED' || mayAdmit),
            )}
          />
          {outcome === 'ADMITTED' && (
            <>
              <Pick
                label={t('ward')}
                name="bed.departmentId"
                isNumber
                options={departments
                  .filter(({ kind, isActive }) => kind === 'WARD' && isActive)
                  .map((ward) => ({ value: ward.id, title: named(ward) }))}
              />
              <Pick label={t('room.kind')} name="bed.roomKind" options={options('room', roomKinds)} />
              <Field label={t('er.nights')} name="bed.days" type="number" defaultValue={3} />
            </>
          )}
          <Area label={t('note')} name="note" />
        </Form>
      )}
    </DialogButton>
  );
}

function Quality() {
  const { t, code, number } = useText();
  const report =
    useRead<{ level: number; limit: number; seen: number; inTime: number | null; averageWait: number | null }[]>(
      '/emergency/quality',
    );
  return (
    <Card title={t('er.quality')}>
      <p className="muted">{t('er.quality-note')}</p>
      <Loaded from={report}>
        {(rows) => (
          <Table
            label={t('er.quality')}
            rows={rows.map((row) => ({ ...row, id: row.level }))}
            empty={t('none')}
            columns={[
              {
                title: t('er.level'),
                show: ({ level }) => (
                  <>
                    <strong>{level}</strong> · {code('level', String(level))}
                  </>
                ),
              },
              {
                title: t('er.limit'),
                show: ({ limit }) => (limit ? t('minutes', { n: limit }) : t('er.at-once')),
              },
              { title: t('visits.seen'), show: (row) => number(row.seen), isNumber: true },
              {
                title: t('er.in-time'),
                phone: 'corner',
                show: (row) => (row.inTime === null ? '–' : `${number(row.inTime, 0)}%`),
                isNumber: true,
              },
              {
                title: t('wait.average'),
                show: (row) => (row.averageWait === null ? '–' : t('minutes', { n: number(row.averageWait, 0) })),
                isNumber: true,
              },
            ]}
          />
        )}
      </Loaded>
    </Card>
  );
}

interface FullCase extends Case {
  note: string | null;
  vitals: Signs[];
}

export function CasePage() {
  const { t, code, day, time, age } = useText();
  const can = useCan();
  const send = useSend();
  const found = useRead<FullCase>(`/emergency/${useParams().id}`, 30_000);
  return (
    <Loaded from={found}>
      {(one) => (
        <Page
          title={nameOf(one)}
          note={
            <>
              {one.patient && `${age(one.patient.birthDate)} · `}
              {code('er', one.status)} <Level level={one.level} />
            </>
          }
          actions={<CaseSteps one={one} />}
        >
          <Card
            title={t('nav.emergency')}
            actions={
              can('test.order') &&
              one.patientId &&
              one.status !== 'CLOSED' && <OrderTests body={{ patientId: one.patientId, emergencyId: one.id }} />
            }
          >
            <dl className="facts">
              <dt>{t('er.complaint')}</dt>
              <dd>{one.complaint}</dd>
              <dt>{t('er.arrived')}</dt>
              <dd>
                {day(one.arrivedAt)} {time(one.arrivedAt)}
              </dd>
              {one.patientId && (
                <>
                  <dt>{t('patient')}</dt>
                  <dd>
                    <Link to={`/patients/${one.patientId}`}>{t('patient.file')}</Link>
                  </dd>
                </>
              )}
              {one.doctor && (
                <>
                  <dt>{t('doctor')}</dt>
                  <dd>{doctorName(one.doctor)}</dd>
                </>
              )}
              {one.outcome && (
                <>
                  <dt>{t('outcome')}</dt>
                  <dd>{code('outcome', one.outcome)}</dd>
                </>
              )}
              {one.admissionId && (
                <>
                  <dt>{t('stay')}</dt>
                  <dd>
                    <Link to={`/stays/${one.admissionId}`}>{t('stay.open')}</Link>
                  </dd>
                </>
              )}
              {one.note && (
                <>
                  <dt>{t('note')}</dt>
                  <dd className="lines">{one.note}</dd>
                </>
              )}
            </dl>
          </Card>
          {one.patientId && can('allergy') && <AllergyLine patientId={one.patientId} />}
          <Card
            title={t('signs')}
            actions={
              one.status !== 'CLOSED' && (
                <DialogButton title={t('signs.take')}>
                  {(close) => (
                    <Form<object>
                      action={t('save')}
                      submit={async (body) => {
                        await send.mutateAsync({ path: `/emergency/${one.id}/signs`, body });
                        close();
                      }}
                    >
                      <SignsFields />
                    </Form>
                  )}
                </DialogButton>
              )
            }
          >
            <SignsTable rows={one.vitals} />
          </Card>
        </Page>
      )}
    </Loaded>
  );
}
