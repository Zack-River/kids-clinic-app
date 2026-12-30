import { Link, useParams } from 'react-router';
import { useRead, useReport } from '../lib/api.ts';
import { useText } from '../lib/language.tsx';
import { doctorName, week } from '../lib/names.ts';
import type { Person, Role, StockLine, VisitStatus } from '../lib/types.ts';
import { Badge, Card, Loaded, Notice, Page, Table, Tabs } from '../ui/basics.tsx';
import { Bars } from '../ui/chart.tsx';
import { Giraffe } from '../ui/giraffe.tsx';
import { Numbers } from '../ui/numbers.tsx';
import { useRange } from '../ui/range.tsx';
import { Predictions } from './day.tsx';

export function DashboardPage() {
  const { t, day, today } = useText();
  const { tab } = useParams();
  const { data: system } = useRead<{ backup: { state: string; last: string | null } }>('/reports/system');
  return (
    <Page title={t('nav.dashboard')} note={day(today())} actions={<Giraffe />}>
      <Tabs
        label={t('nav.dashboard')}
        items={[
          { to: '/dashboard', title: t('overview') },
          { to: '/dashboard/doctors', title: t('doctors') },
          { to: '/dashboard/owed', title: t('owed') },
          { to: '/dashboard/team', title: t('team') },
          { to: '/dashboard/predictions', title: t('quality') },
        ]}
      />
      {system?.backup.state === 'late' && (
        <Notice tone="bad">
          {t('backup.late')} {system.backup.last ? day(system.backup.last) : t('never')}
        </Notice>
      )}
      {tab === 'doctors' ? (
        <Doctors />
      ) : tab === 'owed' ? (
        <Owed />
      ) : tab === 'team' ? (
        <Team />
      ) : tab === 'predictions' ? (
        <Predictions />
      ) : (
        <Overview />
      )}
    </Page>
  );
}

interface Period {
  from: string;
  to: string;
  seen: number;
  missed: number;
  cancelled: number;
  missedRate: number | null;
  averageWait: number | null;
  income: number;
}
interface Board extends Period {
  today: Partial<Record<VisitStatus, number>>;
  incomeToday: number;
  requests: number;
  days: { day: string; seen: number }[];
  before: Period;
}

function Overview() {
  const { t, day, number, uses } = useText();
  const { query, picker } = useRange('days30');
  const board = useReport<Board>(`/reports/dashboard${query}`);
  const { data: stock = [] } = useRead<StockLine[]>(uses('vaccines') ? '/stock' : null);
  const low = stock.filter((line) => line.low);
  return (
    <Loaded from={board}>
      {(data) => (
        <>
          <Card title={t('today')}>
            <Numbers
              items={[
                { title: t('waiting.now'), value: number(data.today.CHECKED_IN ?? 0) },
                { title: t('with-doctor.now'), value: number(data.today.WITH_DOCTOR ?? 0) },
                { title: t('finished'), value: number(data.today.COMPLETED ?? 0) },
                { title: t('still-to-come'), value: number(data.today.SCHEDULED ?? 0) },
                { title: t('income.today'), value: number(data.incomeToday) },
              ]}
            />
            {data.requests > 0 && (
              <p>
                <Link to="/today">{t('requests', { n: data.requests })}</Link>
              </p>
            )}
            {low.length > 0 && (
              <Notice tone="warn">
                {t('stock.low')}: <bdi>{low.map(({ name, usable }) => `${name} (${usable})`).join(' · ')}</bdi>{' '}
                <Link to="/vaccines/stock">{t('stock')}</Link>
              </Notice>
            )}
          </Card>
          <Card title={t('period')} actions={picker}>
            <Numbers
              items={[
                {
                  title: t('visits.seen'),
                  value: number(data.seen),
                  compare: { now: data.seen, before: data.before.seen },
                },
                {
                  title: t('income.all'),
                  value: number(data.income),
                  compare: { now: data.income, before: data.before.income },
                },
                {
                  title: t('visits.missed'),
                  value: data.missedRate === null ? '–' : `${number(data.missed)} (${number(data.missedRate, 1)}%)`,
                  compare: { now: data.missed, before: data.before.missed },
                },
                {
                  title: t('visits.cancelled'),
                  value: number(data.cancelled),
                  compare: { now: data.cancelled, before: data.before.cancelled },
                },
                {
                  title: t('wait.average'),
                  value: data.averageWait === null ? '–' : t('minutes', { n: number(data.averageWait, 0) }),
                  compare: { now: data.averageWait, before: data.before.averageWait },
                },
              ]}
            />
            <p className="muted">{t('change.note', { from: day(data.before.from), to: day(data.before.to) })}</p>
            <Bars title={t('visits.by-day')} bars={data.days.map((one) => ({ name: day(one.day), value: one.seen }))} />
          </Card>
        </>
      )}
    </Loaded>
  );
}

interface DoctorLine extends Person {
  seen: number;
  missed: number;
  cancelled: number;
  missedRate: number | null;
  averageWait: number | null;
  averageVisit: number | null;
  income: number;
}

function Doctors() {
  const { t, code, number } = useText();
  const { query, picker } = useRange('days30');
  const report = useReport<{ doctors: DoctorLine[]; weekdays: number[]; hours: number[] }>(`/reports/doctors${query}`);
  const time = (value: number | null) => (value === null ? '–' : t('minutes', { n: number(value, 0) }));
  return (
    <Loaded from={report}>
      {({ doctors, weekdays, hours }) => {
        const open = hours.flatMap((count, hour) => (count ? [hour] : []));
        const [first, last] = [open[0] ?? 9, open.at(-1) ?? 17];
        return (
          <>
            <Card title={t('doctors.results')} actions={picker}>
              <Table
                label={t('doctors.results')}
                rows={doctors}
                empty={t('none')}
                columns={[
                  { title: t('doctor'), show: (one) => <strong>{doctorName(one)}</strong> },
                  { title: t('visits.seen'), show: (one) => number(one.seen), isNumber: true },
                  {
                    title: t('visits.missed'),
                    show: (one) =>
                      one.missedRate === null ? '–' : `${number(one.missed)} (${number(one.missedRate, 1)}%)`,
                    isNumber: true,
                  },
                  { title: t('visits.cancelled'), show: (one) => number(one.cancelled), isNumber: true },
                  { title: t('wait.average'), show: (one) => time(one.averageWait), isNumber: true },
                  { title: t('visit.average'), show: (one) => time(one.averageVisit), isNumber: true },
                  { title: t('income'), show: (one) => number(one.income), isNumber: true },
                ]}
              />
            </Card>
            <Card title={t('busy')}>
              <div className="charts">
                <Bars
                  title={t('busy.weekday')}
                  names="all"
                  bars={week.map((one) => ({ name: code('weekday-short', String(one)), value: weekdays[one] }))}
                />
                <Bars
                  title={t('busy.hour')}
                  names="all"
                  colour="sun"
                  bars={hours
                    .map((value, hour) => ({ name: `${String(hour).padStart(2, '0')}:00`, value }))
                    .slice(first, last + 1)}
                />
              </div>
            </Card>
          </>
        );
      }}
    </Loaded>
  );
}

interface Debt {
  id: number;
  startsAt: string;
  fee: number;
  paid: number;
  left: number;
  doctor: Omit<Person, 'id'>;
  patient: { id: number; fullName: string };
  guardian: { fullName: string; phone: string | null } | null;
}

function Owed() {
  const { t, day, number } = useText();
  const { query, picker } = useRange('days90');
  const report = useReport<{ count: number; total: number; visits: Debt[] }>(`/reports/owed${query}`);
  return (
    <Card title={t('owed.title')} actions={picker}>
      <Loaded from={report}>
        {({ count, total, visits }) => (
          <>
            <Numbers
              items={[
                { title: t('owed.count'), value: number(count) },
                { title: t('owed.total'), value: number(total) },
              ]}
            />
            <Table
              label={t('owed.title')}
              rows={visits}
              empty={t('owed.none')}
              columns={[
                { title: t('patient'), show: (row) => <Link to={`/visits/${row.id}`}>{row.patient.fullName}</Link> },
                { title: t('date'), show: (row) => day(row.startsAt) },
                { title: t('doctor'), show: (row) => doctorName(row.doctor) },
                {
                  title: t('phone'),
                  show: (row) =>
                    row.guardian?.phone ? (
                      <a href={`tel:${row.guardian.phone}`} dir="ltr">
                        {row.guardian.phone}
                      </a>
                    ) : (
                      '–'
                    ),
                },
                { title: t('fee'), show: (row) => number(row.fee), isNumber: true },
                { title: t('money.paid'), show: (row) => number(row.paid), isNumber: true },
                {
                  title: t('money.left'),
                  show: (row) => <Badge tone="warn">{number(row.left)}</Badge>,
                  isNumber: true,
                },
              ]}
            />
            {count > visits.length && <p className="muted">{t('owed.more', { n: visits.length })}</p>}
          </>
        )}
      </Loaded>
    </Card>
  );
}

interface TeamLine extends Person {
  role: Role;
  lastLoginAt: string | null;
  lastActionAt: string | null;
  booked: number;
  actions: number;
  taken: number;
  refunded: number;
  refunds: number;
}

function Team() {
  const { t, code, day, time, number } = useText();
  const { query, picker } = useRange('days30');
  const report = useReport<{ staff: TeamLine[] }>(`/reports/team${query}`);
  return (
    <Card title={t('team.title')} actions={picker}>
      <Loaded from={report}>
        {({ staff }) => (
          <Table
            label={t('team.title')}
            rows={staff}
            empty={t('none')}
            columns={[
              { title: t('name'), show: (one) => <strong>{doctorName(one)}</strong> },
              { title: t('role'), show: (one) => code('role', one.role), phone: 'corner' },
              {
                title: t('team.last'),
                show: (one) => (one.lastActionAt ? `${day(one.lastActionAt)} ${time(one.lastActionAt)}` : '–'),
              },
              { title: t('team.actions'), show: (one) => number(one.actions), isNumber: true },
              { title: t('team.booked'), show: (one) => (one.booked ? number(one.booked) : '–'), isNumber: true },
              { title: t('money.taken'), show: (one) => (one.taken ? number(one.taken) : '–'), isNumber: true },
              {
                title: t('money.refunded'),
                show: (one) => (one.refunds ? `${number(one.refunded)} (${number(one.refunds)})` : '–'),
                isNumber: true,
              },
            ]}
          />
        )}
      </Loaded>
      <p className="row pad">
        <Link to="/log">{t('nav.log')}</Link>
        <Link to="/staff">{t('nav.staff')}</Link>
      </p>
    </Card>
  );
}
