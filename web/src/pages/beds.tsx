import { type ReactNode, useState } from 'react';
import { Link, Navigate, useParams } from 'react-router';
import { type ApiError, search, useRead, useSend } from '../lib/api.ts';
import { useText } from '../lib/language.tsx';
import { type Named, useList } from '../lib/lists.ts';
import { doctorName } from '../lib/names.ts';
import { useCan } from '../lib/session.tsx';
import type { PatientLine, Person } from '../lib/types.ts';
import { Badge, Button, Card, Failure, Loaded, Notice, Page, Table, Tabs } from '../ui/basics.tsx';
import { type Alarm, alarms, HomeDrawing, Mark } from '../ui/bed.tsx';
import { Bars } from '../ui/chart.tsx';
import { PersonLine } from '../ui/face.tsx';
import { DialogButton, Field, Form, Pick, useOptions, When } from '../ui/form.tsx';
import { Numbers } from '../ui/numbers.tsx';
import { PatientPicker } from './booking.tsx';
import { Diseases } from './diseases.tsx';
import { dangerTone } from './signs.tsx';
import { type StayLine, StaySteps } from './stay-steps.tsx';
import { Timeline } from './timeline.tsx';

export const bedStates = ['READY', 'CLEANING', 'REPAIR', 'BROKEN', 'REMOVED'] as const;
export interface InBed {
  startsAt: string;
  endsAt: string;
  admission: { id: number; priority: number; patient: PatientLine; doctor: Person };
}
export interface Bed {
  id: number;
  label: string;
  state: (typeof bedStates)[number];
  now: InBed | null;
  next: InBed[];
}
/** What a bed is shown as: red for taken or reserved, green, yellow while it waits, and grey when it is gone. */
export const lookOf = ({ state, now, next }: Bed) =>
  now ? 'OCCUPIED' : state === 'READY' && next.length ? 'RESERVED' : state;
export interface Ward extends Named {
  location: string | null;
  beds: number;
  taken: number;
  free: number;
  rooms: { id: number; name: string; kind: string; guests: string; beds: Bed[] }[];
}
export interface Alert {
  bedId: number;
  danger: string | null;
  signsLate: boolean;
  doseLate: boolean;
}
export const alarmsOf = (alert?: Alert): Alarm[] =>
  alert
    ? alarms.filter((one) => ({ danger: alert.danger !== null, signs: alert.signsLate, dose: alert.doseLate })[one])
    : [];

/** The beds that need someone now, for those who care for the patients. */
export function useAlerts(filter: { departmentId?: string; roomId?: string }) {
  const can = useCan();
  return useRead<Alert[]>(can('ward') ? `/ward/alerts${search(filter)}` : null, 30_000);
}
export const roomKinds = ['WARD', 'PRIVATE', 'INTENSIVE', 'ISOLATION'];

export function BedsPage() {
  const { t } = useText();
  const can = useCan();
  const { tab } = useParams();
  if ((tab === 'work' || tab === 'diseases') && !can('ward')) return <Navigate to="/beds" replace />;
  return (
    <Page title={t('nav.beds')} actions={can('admit') && <AskBed />}>
      <Tabs
        label={t('nav.beds')}
        items={[
          { to: '/beds', title: t('beds.map') },
          { to: '/beds/timeline', title: t('beds.timeline') },
          { to: '/beds/waiting', title: t('beds.waiting') },
          ...(can('ward') ? [{ to: '/beds/work', title: t('beds.work') }] : []),
          { to: '/beds/outlook', title: t('beds.outlook') },
          ...(can('ward') ? [{ to: '/beds/diseases', title: t('diseases') }] : []),
        ]}
      />
      {tab === 'timeline' ? (
        <Timeline />
      ) : tab === 'waiting' ? (
        <Waiting />
      ) : tab === 'work' ? (
        <Work />
      ) : tab === 'outlook' ? (
        <Outlook />
      ) : tab === 'diseases' ? (
        <Diseases />
      ) : (
        <Map />
      )}
    </Page>
  );
}

/** What the four colours of a bed mean, and the marks for those who see them. */
export function StateKey({ marks }: { marks: readonly Alarm[] }) {
  const { t } = useText();
  return (
    <p className="dots key">
      {(['occupied', 'ready', 'cleaning', 'broken'] as const).map((look) => (
        <span key={look}>
          <i className={look} /> {t(`beds.key.${look}`)}
        </span>
      ))}
      {marks.map((one) => (
        <span key={one}>
          <Mark kind={one} /> {t(`alarm.${one}`)}
        </span>
      ))}
    </p>
  );
}

export function WardPick({
  value,
  onChange,
  children,
}: {
  value: string;
  onChange: (value: string) => void;
  children?: ReactNode;
}) {
  const { t, named } = useText();
  const { data = [] } = useList('departments');
  return (
    <div className="filters">
      <label>
        {t('ward')}
        <select value={value} onChange={(event) => onChange(event.target.value)}>
          <option value="">{t('all')}</option>
          {data
            .filter(({ kind, isActive }) => kind === 'WARD' && isActive)
            .map((one) => (
              <option key={one.id} value={one.id}>
                {named(one)}
              </option>
            ))}
        </select>
      </label>
      {children}
    </div>
  );
}

function Map() {
  const { t, code, named, number } = useText();
  const [ward, setWard] = useState('');
  const wards = useRead<Ward[]>(`/beds${search({ departmentId: ward })}`, 30_000);
  const alerts = useAlerts({ departmentId: ward });
  return (
    <>
      <Card>
        <WardPick value={ward} onChange={setWard} />
        {alerts.error && <Failure error={alerts.error} />}
        <Loaded from={wards}>
          {(rows) => {
            const sum = (key: 'beds' | 'taken' | 'free') => rows.reduce((all, one) => all + one[key], 0);
            return (
              <>
                <Numbers
                  items={[
                    { title: t('beds.all'), value: number(sum('beds')) },
                    { title: t('beds.taken'), value: number(sum('taken')) },
                    { title: t('beds.free'), value: number(sum('free')) },
                  ]}
                />
                <StateKey marks={[]} />
                {alerts.data && (
                  <p className="dots key">
                    <span>
                      <b className="alarm danger">{number(alerts.data.length)}</b> {t('alarm.rooms')}
                    </span>
                  </p>
                )}
              </>
            );
          }}
        </Loaded>
      </Card>
      {wards.data?.length === 0 && <Notice>{t('beds.none')}</Notice>}
      {wards.data?.map((one) => (
        <Card
          key={one.id}
          title={named(one)}
          actions={
            <Badge tone={one.free ? 'good' : 'bad'}>{t('beds.free-of', { free: one.free, all: one.beds })}</Badge>
          }
        >
          {one.location && <p className="muted">{one.location}</p>}
          <ul className="rooms">
            {one.rooms.map((room) => {
              const calls = alerts.data?.filter(({ bedId }) => room.beds.some(({ id }) => id === bedId)).length ?? 0;
              return (
                <li key={room.id}>
                  <Link className="home" to={`/beds/room/${room.id}`}>
                    <span className="drawn">
                      <HomeDrawing />
                      {calls > 0 && (
                        <span className="alarms">
                          <b className="alarm danger" aria-hidden="true">
                            {number(calls)}
                          </b>
                        </span>
                      )}
                    </span>
                    <strong>{room.name}</strong>
                    <small>
                      {code('room', room.kind)}
                      {room.guests !== 'ANY' && ` · ${code('guests', room.guests)}`}
                    </small>
                    <span className="unseen">
                      {t('beds.free-of', {
                        free: room.beds.filter((bed) => lookOf(bed) === 'READY').length,
                        all: room.beds.filter(({ state }) => state !== 'REMOVED').length,
                      })}
                    </span>
                    {calls > 0 && <span className="unseen">{t('alarm.count', { count: calls })}</span>}
                    <span className="dots" aria-hidden="true">
                      {room.beds.map((bed) => (
                        <i key={bed.id} className={lookOf(bed).toLowerCase()} />
                      ))}
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </Card>
      ))}
    </>
  );
}

interface Suggestion {
  admission: StayLine;
  bed: { id: number; label: string; room: string; departmentId: number } | null;
  otherWard: boolean;
  otherKind: boolean;
  isRisky: boolean;
}

/** Everyone who waits for a bed, beside the bed that suits all of them together. */
function Waiting() {
  const { t, code, named, day, time, age } = useText();
  const can = useCan()('admit');
  const send = useSend();
  const [error, setError] = useState<ApiError | null>(null);
  const waiting = useRead<StayLine[]>('/admissions?status=WAITING');
  const { data: suggestions = [] } = useRead<Suggestion[]>(can ? '/beds/suggestions' : null);
  const about = new globalThis.Map(suggestions.map((one) => [one.admission.id, one]));
  // A bed with a warning is only taken by someone who has read it.
  const found = suggestions.filter(({ bed, isRisky }) => bed && !isRisky);
  return (
    <Card
      title={t('beds.waiting')}
      actions={
        found.length > 0 && (
          <Button
            look="main"
            busy={send.isPending}
            onClick={() => {
              setError(null);
              const choices = found.map(({ admission, bed }) => ({
                admissionId: admission.id,
                bedId: bed!.id,
                version: admission.version,
              }));
              send.mutateAsync({ path: '/beds/plan', body: { choices } }).catch(setError);
            }}
          >
            {t('beds.keep-all', { n: found.length })}
          </Button>
        )
      }
    >
      <p className="muted">{t('beds.plan-note')}</p>
      {error && <Failure error={error} />}
      <Loaded from={waiting}>
        {(rows) => (
          <Table
            label={t('beds.waiting')}
            rows={rows}
            empty={t('beds.nobody')}
            columns={[
              {
                title: t('patient'),
                show: (row) => (
                  <PersonLine name={row.patient.fullName} id={row.patient.id} note={age(row.patient.birthDate)}>
                    <Link to={`/stays/${row.id}`}>
                      <strong>{row.patient.fullName}</strong>
                    </Link>
                  </PersonLine>
                ),
              },
              {
                title: t('priority'),
                phone: 'corner',
                show: ({ priority }) => (
                  <Badge tone={priority < 3 ? 'bad' : priority === 3 ? 'warn' : 'calm'}>{priority}</Badge>
                ),
              },
              { title: t('department'), show: (row) => named(row.department) },
              { title: t('room.kind'), show: (row) => code('room', row.roomKind) },
              { title: t('from'), show: (row) => `${day(row.expectedFrom)} ${time(row.expectedFrom)}` },
              {
                title: t('bed'),
                show: (row) => {
                  const kept = row.stays.find(({ status }) => status === 'RESERVED');
                  if (kept)
                    return (
                      <Badge tone="info">
                        {kept.bed.room.name} · {kept.bed.label}
                      </Badge>
                    );
                  const best = about.get(row.id);
                  if (!best) return '–';
                  if (!best.bed) return <Badge tone="bad">{t('bed.no-fit')}</Badge>;
                  return (
                    <>
                      {t('bed.best')}: {best.bed.room} · {best.bed.label}{' '}
                      {best.otherWard && <Badge tone="warn">{t('bed.other-ward')}</Badge>}{' '}
                      {best.otherKind && <Badge tone="warn">{t('bed.other-kind')}</Badge>}{' '}
                      {best.isRisky && <Badge tone="bad">{t('risk.short')}</Badge>}
                    </>
                  );
                },
              },
              { title: t('actions'), show: (row) => <StaySteps stay={row} suggested={about.get(row.id)?.bed?.id} /> },
            ]}
          />
        )}
      </Loaded>
    </Card>
  );
}

interface WorkList {
  patients: number;
  watch: {
    admissionId: number;
    patient: { id: number; fullName: string; birthDate: string };
    place: string;
    score: number | null;
    danger: string | null;
    rose: number | null;
    takenAt: string | null;
    nextAt: string | null;
    isLate: boolean;
  }[];
  doses: {
    admissionId: number;
    patient: { id: number; fullName: string; birthDate: string };
    place: string;
    orderId: number;
    medicine: string;
    amount: string | number;
    dueAt: string;
    isLate: boolean;
  }[];
}

/** What a nurse does next: who gets worse, and which doses are due. */
function Work() {
  const { t, code, time, number } = useText();
  const send = useSend();
  const [ward, setWard] = useState('');
  const [error, setError] = useState<ApiError | null>(null);
  const work = useRead<WorkList>(`/ward/work${search({ departmentId: ward })}`, 30_000);
  return (
    <>
      <Card title={t('work.watch')}>
        <WardPick value={ward} onChange={setWard} />
        <p className="muted">{t('work.watch-note')}</p>
        <Loaded from={work}>
          {({ watch }) => (
            <Table
              label={t('work.watch')}
              rows={watch.map((row) => ({ ...row, id: row.admissionId }))}
              empty={t('work.calm')}
              columns={[
                {
                  title: t('patient'),
                  show: (row) => (
                    <Link to={`/stays/${row.id}`}>
                      <strong>{row.patient.fullName}</strong>
                    </Link>
                  ),
                },
                { title: t('bed'), show: (row) => row.place },
                {
                  title: t('score'),
                  phone: 'corner',
                  show: (row) =>
                    row.danger && row.score !== null ? (
                      <Badge tone={dangerTone[row.danger]}>
                        {row.score} · {code('danger', row.danger)}
                      </Badge>
                    ) : (
                      '–'
                    ),
                },
                {
                  title: t('work.change'),
                  show: (row) => (row.rose ? <bdi dir="ltr">{`${row.rose > 0 ? '+' : ''}${row.rose}`}</bdi> : '–'),
                },
                {
                  title: t('work.next-signs'),
                  show: (row) =>
                    row.isLate ? (
                      <Badge tone="bad">{t('late')}</Badge>
                    ) : row.nextAt ? (
                      time(row.nextAt)
                    ) : (
                      t('work.first-signs')
                    ),
                },
              ]}
            />
          )}
        </Loaded>
      </Card>
      <Card title={t('work.doses')}>
        {error && <Failure error={error} />}
        <Loaded from={work}>
          {({ doses }) => (
            <Table
              label={t('work.doses')}
              rows={doses.map((row) => ({ ...row, id: `${row.orderId}${row.dueAt}` }))}
              empty={t('work.no-doses')}
              columns={[
                {
                  title: t('patient'),
                  show: (row) => (
                    <Link to={`/stays/${row.admissionId}`}>
                      <strong>{row.patient.fullName}</strong>
                    </Link>
                  ),
                },
                { title: t('bed'), show: (row) => row.place },
                { title: t('medicine'), show: (row) => <bdi>{row.medicine}</bdi> },
                { title: t('dose.amount'), show: (row) => number(Number(row.amount), 3) },
                {
                  title: t('time'),
                  phone: 'corner',
                  show: (row) => <Badge tone={row.isLate ? 'bad' : 'info'}>{time(row.dueAt)}</Badge>,
                },
                {
                  title: t('actions'),
                  show: (row) => (
                    <Button
                      busy={send.isPending}
                      onClick={() => {
                        setError(null);
                        send
                          .mutateAsync({ path: `/ward-medicines/${row.orderId}/doses`, body: { dueAt: row.dueAt } })
                          .catch(setError);
                      }}
                    >
                      {t('dose.given')}
                    </Button>
                  ),
                },
              ]}
            />
          )}
        </Loaded>
      </Card>
    </>
  );
}

interface Forecast extends Named {
  beds: number;
  inside: number;
  learnedFrom: number;
  days: { day: string; expected: number; low: number; high: number; fullChance: number }[];
}

/** How full each ward will be, with how sure that is. */
function Outlook() {
  const { t, named, day, number } = useText();
  const wards = useRead<Forecast[]>('/beds/outlook');
  return (
    <Loaded from={wards}>
      {(rows) => (
        <>
          <Notice>{t('outlook.note')}</Notice>
          {rows.map((ward) => {
            const worst = Math.max(...ward.days.map(({ fullChance }) => fullChance));
            return (
              <Card
                key={ward.id}
                title={named(ward)}
                actions={
                  <Badge tone={worst >= 0.5 ? 'bad' : worst >= 0.2 ? 'warn' : 'good'}>
                    {t('outlook.full', { p: number(worst * 100, 0) })}
                  </Badge>
                }
              >
                <p className="muted">
                  {t('outlook.now', { inside: ward.inside, all: ward.beds })} ·{' '}
                  {t('outlook.learned', { count: number(ward.learnedFrom) })}
                </p>
                <Bars
                  title={t('outlook.expected')}
                  bars={ward.days.map((one) => ({ name: day(one.day), value: one.expected }))}
                />
                <Table
                  label={named(ward)}
                  rows={ward.days.slice(0, 7).map((one) => ({ ...one, id: one.day }))}
                  empty=""
                  columns={[
                    { title: t('date'), show: (one) => day(one.day) },
                    { title: t('outlook.expected'), show: (one) => number(one.expected, 0), isNumber: true },
                    {
                      title: t('outlook.between'),
                      show: (one) => <bdi dir="ltr">{`${number(one.low, 0)} – ${number(one.high, 0)}`}</bdi>,
                      isNumber: true,
                    },
                    {
                      title: t('outlook.chance'),
                      phone: 'corner',
                      show: (one) => `${number(one.fullChance * 100, 0)}%`,
                      isNumber: true,
                    },
                  ]}
                />
              </Card>
            );
          })}
        </>
      )}
    </Loaded>
  );
}

/** Asks for a bed, now or for a later day. */
export function AskBed({ patient: known }: { patient?: PatientLine }) {
  const { t, named } = useText();
  const options = useOptions();
  const send = useSend();
  const { data: departments = [] } = useList('departments');
  const { data: doctors = [] } = useRead<Person[]>('/staff/doctors');
  const [picked, setPicked] = useState<PatientLine | null>(null);
  const patient = known ?? picked;
  return (
    <DialogButton title={t('bed.ask')} look={known ? 'plain' : 'main'}>
      {(close) =>
        patient ? (
          <Form<object>
            action={t('bed.ask')}
            submit={async (body) => {
              await send.mutateAsync({ path: '/admissions', body: { ...body, patientId: patient.id } });
              setPicked(null);
              close();
            }}
          >
            <p className="wide">
              <strong>{patient.fullName}</strong>
            </p>
            <Pick
              label={t('ward')}
              name="departmentId"
              isNumber
              options={departments
                .filter(({ kind, isActive }) => kind === 'WARD' && isActive)
                .map((one) => ({ value: one.id, title: named(one) }))}
            />
            <Pick
              label={t('doctor')}
              name="doctorId"
              isNumber
              options={doctors.map((one) => ({ value: one.id, title: doctorName(one) }))}
            />
            <Pick label={t('bed.why')} name="kind" options={options('admission', ['PLANNED', 'EMERGENCY'])} />
            <Pick label={t('room.kind')} name="roomKind" options={options('room', roomKinds)} />
            <Pick
              label={t('priority')}
              name="priority"
              isNumber
              defaultValue={3}
              options={options('priority', ['1', '2', '3', '4', '5'])}
            />
            <When label={t('from')} name="expectedFrom" inHours={0} />
            <When label={t('to')} name="expectedTo" inHours={72} />
            <Field label={t('measure.weightKg')} name="weightKg" type="number" inputMode="decimal" step="0.01" />
            <Field label={t('reason')} name="reason" wide />
          </Form>
        ) : (
          <PatientPicker onPick={setPicked} />
        )
      }
    </DialogButton>
  );
}
