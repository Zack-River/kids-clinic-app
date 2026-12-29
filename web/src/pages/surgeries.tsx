import { useState } from 'react';
import { Link, Navigate, useParams } from 'react-router';
import { type ApiError, search, useRead, useReport, useSend } from '../lib/api.ts';
import { useText } from '../lib/language.tsx';
import { type Theatre, useList } from '../lib/lists.ts';
import { doctorName } from '../lib/names.ts';
import { useCan } from '../lib/session.tsx';
import { Badge, Button, Card, Failure, Loaded, Notice, Page, Table, Tabs } from '../ui/basics.tsx';
import { Numbers } from '../ui/numbers.tsx';
import { useRange } from '../ui/range.tsx';
import { AskSurgery, SurgeryBadge, type SurgeryLine, useProcedure } from './surgery-parts.tsx';

export function SurgeriesPage() {
  const { t } = useText();
  const can = useCan();
  const { tab } = useParams();
  if (tab && !can('surgery.plan')) return <Navigate to="/surgery" replace />;
  return (
    <Page title={t('nav.surgery')} actions={can('medical') && <AskSurgery />}>
      {can('surgery.plan') && (
        <Tabs
          label={t('nav.surgery')}
          items={[
            { to: '/surgery', title: t('surgery.day') },
            { to: '/surgery/plan', title: t('surgery.plan') },
            { to: '/surgery/use', title: t('surgery.use') },
          ]}
        />
      )}
      {tab === 'plan' ? <Plan /> : tab === 'use' ? <Use /> : <Day />}
    </Page>
  );
}

function Day() {
  const { t, time, clock, today } = useText();
  const procedure = useProcedure();
  const [day, setDay] = useState(today);
  const surgeries = useRead<SurgeryLine[]>(`/surgeries${search({ day })}`, 30_000);
  const { data: theatres = [] } = useList('theatres');
  const minuteOf = (moment: string) => {
    const [hour, minute] = clock(moment).split(':').map(Number);
    return hour * 60 + minute;
  };
  return (
    <Card>
      <div className="filters">
        <label>
          {t('date')}
          <input type="date" value={day} onChange={(event) => event.target.value && setDay(event.target.value)} />
        </label>
      </div>
      <Loaded from={surgeries}>
        {(rows) => (
          <>
            <Lanes theatres={theatres.filter(({ isActive }) => isActive)} rows={rows} minuteOf={minuteOf} />
            <Table
              label={t('surgery.day')}
              rows={rows}
              empty={t('surgery.none')}
              columns={[
                {
                  title: t('time'),
                  show: (row) =>
                    row.startsAt && (
                      <bdi>
                        {time(row.startsAt)} – {time(row.endsAt!)}
                      </bdi>
                    ),
                },
                { title: t('theatre'), show: (row) => row.theatre?.name ?? '–' },
                {
                  title: t('patient'),
                  phone: 'head',
                  show: (row) => (
                    <Link to={`/surgeries/${row.id}`}>
                      <strong>{row.patient.fullName}</strong>
                    </Link>
                  ),
                },
                { title: t('procedure'), show: procedure, phone: 'whole' },
                { title: t('surgeon'), show: (row) => doctorName(row.surgeon) },
                { title: t('state'), phone: 'corner', show: (row) => <SurgeryBadge status={row.status} /> },
              ]}
            />
          </>
        )}
      </Loaded>
    </Card>
  );
}

/** The day of each theatre as a line. The table under it says the same in words. */
function Lanes({
  theatres,
  rows,
  minuteOf,
}: {
  theatres: Theatre[];
  rows: SurgeryLine[];
  minuteOf: (moment: string) => number;
}) {
  const placed = rows.filter(({ startsAt, theatre }) => startsAt && theatre);
  if (!placed.length) return null;
  const from = Math.min(...theatres.map((one) => one.openMinute), ...placed.map((one) => minuteOf(one.startsAt!)));
  const to = Math.max(...theatres.map((one) => one.closeMinute), ...placed.map((one) => minuteOf(one.endsAt!)));
  const share = (minute: number) => `${(100 * (minute - from)) / (to - from)}%`;
  return (
    <div className="lanes" aria-hidden="true">
      {theatres.map((theatre) => (
        <div key={theatre.id}>
          <span>{theatre.name}</span>
          <div>
            {placed
              .filter((one) => one.theatre!.id === theatre.id)
              .map((one) => {
                const [start, end] = [minuteOf(one.startsAt!), minuteOf(one.endsAt!)];
                return (
                  <i
                    key={one.id}
                    className={one.status.toLowerCase()}
                    style={{ insetInlineStart: share(start), width: share(from + Math.max(8, end - start)) }}
                  />
                );
              })}
          </div>
        </div>
      ))}
    </div>
  );
}

interface Grade {
  placed: number;
  left: number;
  late: number;
  lateDays: number;
  minutes: number;
}
interface Proposal {
  from: string;
  days: number;
  places: {
    surgery: SurgeryLine;
    theatreId: number;
    theatre: string;
    startsAt: string;
    endsAt: string;
    minutes: number;
  }[];
  left: SurgeryLine[];
  grade: Grade;
  plain: Grade;
}

/** Everything that waits for a theatre, and the best place for all of it together. */
function Plan() {
  const { t, code, day, time, number } = useText();
  const procedure = useProcedure();
  const send = useSend();
  const [days, setDays] = useState(5);
  const [error, setError] = useState<ApiError | null>(null);
  const plan = useReport<Proposal>(`/surgeries/plan${search({ days })}`);
  return (
    <Loaded from={plan}>
      {({ places, left, grade, plain }) => (
        <>
          <Card
            title={t('surgery.plan')}
            actions={
              places.length > 0 && (
                <Button
                  look="main"
                  busy={send.isPending}
                  onClick={() => {
                    setError(null);
                    const choices = places.map(({ surgery, theatreId, startsAt, minutes }) => ({
                      surgeryId: surgery.id,
                      version: surgery.version,
                      theatreId,
                      startsAt,
                      minutes,
                    }));
                    send.mutateAsync({ path: '/surgeries/plan', body: { choices } }).catch(setError);
                  }}
                >
                  {t('surgery.book-all', { n: places.length })}
                </Button>
              )
            }
          >
            <p className="muted">{t('surgery.plan-note')}</p>
            {error && <Failure error={error} />}
            <div className="filters">
              <label>
                {t('surgery.days')}
                <select value={days} onChange={(event) => setDays(Number(event.target.value))}>
                  {[3, 5, 7, 14].map((one) => (
                    <option key={one}>{one}</option>
                  ))}
                </select>
              </label>
            </div>
            {places.length > 0 && (
              <Numbers
                items={[
                  { title: t('surgery.placed'), value: number(grade.placed) },
                  { title: t('surgery.late'), value: number(grade.late) },
                  { title: t('surgery.late-days'), value: number(grade.lateDays) },
                  { title: t('surgery.late-plain'), value: number(plain.lateDays) },
                ]}
              />
            )}
            <Table
              label={t('surgery.plan')}
              rows={places.map((one) => ({ ...one, id: one.surgery.id }))}
              empty={t('surgery.nothing-waits')}
              columns={[
                {
                  title: t('patient'),
                  show: ({ surgery }) => (
                    <Link to={`/surgeries/${surgery.id}`}>
                      <strong>{surgery.patient.fullName}</strong>
                    </Link>
                  ),
                },
                { title: t('procedure'), show: ({ surgery }) => procedure(surgery), phone: 'whole' },
                {
                  title: t('urgency'),
                  phone: 'corner',
                  show: ({ surgery }) => (
                    <Badge tone={surgery.urgency === 'PLANNED' ? 'calm' : 'bad'}>
                      {code('urgency', surgery.urgency)}
                    </Badge>
                  ),
                },
                { title: t('surgeon'), show: ({ surgery }) => doctorName(surgery.surgeon) },
                { title: t('surgery.wanted-by'), show: ({ surgery }) => day(surgery.wantedBy) },
                { title: t('theatre'), show: (one) => one.theatre },
                { title: t('surgery.proposed'), show: (one) => `${day(one.startsAt)} ${time(one.startsAt)}` },
                { title: t('surgery.minutes'), show: (one) => number(one.minutes), isNumber: true },
              ]}
            />
          </Card>
          {left.length > 0 && (
            <Card title={t('surgery.left')}>
              <Notice tone="warn">{t('surgery.left-note')}</Notice>
              <Table
                label={t('surgery.left')}
                rows={left}
                empty=""
                columns={[
                  {
                    title: t('patient'),
                    show: (one) => <Link to={`/surgeries/${one.id}`}>{one.patient.fullName}</Link>,
                  },
                  { title: t('procedure'), show: procedure },
                  { title: t('surgeon'), show: (one) => doctorName(one.surgeon) },
                  { title: t('surgery.wanted-by'), show: (one) => day(one.wantedBy) },
                ]}
              />
            </Card>
          )}
        </>
      )}
    </Loaded>
  );
}

interface Used {
  id: number;
  name: string;
  surgeries: number;
  minutes: number;
  used: number | null;
  startedLate: number | null;
  averageMiss: number | null;
}

function Use() {
  const { t, number } = useText();
  const { query, picker } = useRange('days30');
  const report = useReport<Used[]>(`/surgeries/use${query}`);
  return (
    <Card title={t('surgery.use')} actions={picker}>
      <Loaded from={report}>
        {(rows) => (
          <Table
            label={t('surgery.use')}
            rows={rows}
            empty={t('none')}
            columns={[
              { title: t('theatre'), show: (one) => <strong>{one.name}</strong> },
              { title: t('surgery.count'), show: (one) => number(one.surgeries), isNumber: true },
              {
                title: t('surgery.used'),
                phone: 'corner',
                show: (one) => (one.used === null ? '–' : `${number(one.used, 0)}%`),
                isNumber: true,
              },
              {
                title: t('surgery.started-late'),
                show: (one) => (one.startedLate === null ? '–' : number(one.startedLate, 0)),
                isNumber: true,
              },
              {
                title: t('surgery.miss'),
                show: (one) =>
                  one.averageMiss === null ? '–' : t('minutes', { n: number(Math.abs(one.averageMiss), 0) }),
                isNumber: true,
              },
            ]}
          />
        )}
      </Loaded>
    </Card>
  );
}
