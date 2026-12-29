import { useState } from 'react';
import { Link } from 'react-router';
import { search, useRead } from '../lib/api.ts';
import { useText } from '../lib/language.tsx';
import { doctorName } from '../lib/names.ts';
import { useCan, useMe } from '../lib/session.tsx';
import type { Person, Visit } from '../lib/types.ts';
import { Badge, Card, type Column, Loaded, Page, StatusBadge, Table } from '../ui/basics.tsx';
import { PersonLine } from '../ui/face.tsx';
import { BookButton } from './booking.tsx';
import { Finishing, Plans, TurnTime, useDay } from './day.tsx';
import { useLiveVisits } from './queue.tsx';
import { GateCalls } from './gates.tsx';
import { VisitSteps } from './steps.tsx';

export function TodayPage() {
  const { t, code, day: show, time, age, number, today, named } = useText();
  const can = useCan();
  const me = useMe();
  const [day, setDay] = useState(today);
  // A doctor starts with their own patients.
  const [doctor, setDoctor] = useState(me.role === 'DOCTOR' ? String(me.id) : '');
  const [department, setDepartment] = useState('');
  const { data: doctors = [] } = useRead<Person[]>('/staff/doctors');
  const departments = [
    ...new Map(
      doctors.flatMap((one) => (one.department ? [[one.department.id, one.department] as const] : [])),
    ).values(),
  ];
  const visits = useRead<Visit[]>(`/visits${search({ day, doctorId: doctor, departmentId: department })}`);
  const requests = useRead<Visit[]>(can('visit.write') ? '/visits/requests' : null);
  useLiveVisits();
  const isToday = day === today();
  const { data: predicted = [] } = useDay(isToday);
  const about = new Map(predicted.flatMap(({ people }) => people.map((one) => [one.visitId, one])));
  /** A walk-in has no booked time. An extra patient does, beside another one. */
  const timeOf = (visit: Visit) => {
    if (!visit.isWalkIn) return time(visit.startsAt);
    return visit.startsAt === visit.checkedInAt ? t('walk-in.short') : `${time(visit.startsAt)} · ${t('extra.short')}`;
  };

  const columns: Column<Visit>[] = [
    { title: t('time'), show: timeOf },
    {
      title: t('turn'),
      phone: 'corner',
      show: (visit) => (visit.queueNumber ? <span className="turn">{visit.queueNumber}</span> : '–'),
    },
    ...(isToday
      ? [
          {
            title: t('turn.expected'),
            show: ({ id }: Visit) => {
              const { turn, miss } = about.get(id) ?? {};
              if (!turn) return '–';
              return (
                <>
                  <TurnTime turn={turn} />
                  {miss && miss >= 0.2 && <Badge tone="warn">{t('miss', { p: number(miss * 100, 0) })}</Badge>}
                </>
              );
            },
          },
        ]
      : []),
    {
      title: t('patient'),
      phone: 'head',
      show: (visit) => (
        <PersonLine name={visit.patient.fullName} id={visit.patient.id} note={age(visit.patient.birthDate)}>
          <Link to={`/visits/${visit.id}`}>
            <strong>{visit.patient.fullName}</strong>
          </Link>
        </PersonLine>
      ),
    },
    { title: t('doctor'), show: (visit) => doctorName(visit.doctor) },
    { title: t('visit.type'), show: ({ service, type }) => (service ? named(service) : code('type', type)) },
    { title: t('state'), show: (visit) => <StatusBadge status={visit.status} /> },
    { title: t('actions'), show: (visit) => <VisitSteps visit={visit} /> },
  ];

  return (
    <Page
      title={t('nav.today')}
      note={show(day)}
      actions={
        can('visit.write') && (
          <>
            <BookButton walkIn />
            <BookButton />
          </>
        )
      }
    >
      {can('visit.write') && <GateCalls />}
      {requests.data && requests.data.length > 0 && (
        <Card title={t('requests', { n: requests.data.length })}>
          <Table
            label={t('requests', { n: requests.data.length })}
            rows={requests.data}
            empty=""
            columns={[
              { title: t('date'), show: (visit) => `${show(visit.startsAt)} ${time(visit.startsAt)}` },
              {
                title: t('patient'),
                phone: 'head',
                show: (visit) => <Link to={`/patients/${visit.patient.id}`}>{visit.patient.fullName}</Link>,
              },
              { title: t('doctor'), show: (visit) => doctorName(visit.doctor) },
              { title: t('note'), phone: 'whole', show: (visit) => visit.note ?? '–' },
              { title: t('actions'), show: (visit) => <VisitSteps visit={visit} /> },
            ]}
          />
        </Card>
      )}
      {isToday && visits.data && <Room visits={visits.data} />}
      {isToday && can('visit.write') && <Plans />}
      <Card>
        <div className="filters">
          <label>
            {t('date')}
            <input type="date" value={day} onChange={(event) => event.target.value && setDay(event.target.value)} />
          </label>
          {departments.length > 1 && (
            <label>
              {t('department')}
              <select
                value={department}
                onChange={(event) => {
                  setDepartment(event.target.value);
                  setDoctor('');
                }}
              >
                <option value="">{t('all')}</option>
                {departments.map((one) => (
                  <option key={one.id} value={one.id}>
                    {named(one)}
                  </option>
                ))}
              </select>
            </label>
          )}
          <label>
            {t('doctor')}
            <select value={doctor} onChange={(event) => setDoctor(event.target.value)}>
              <option value="">{t('all')}</option>
              {doctors
                .filter((one) => !department || String(one.department?.id) === department)
                .map((one) => (
                  <option key={one.id} value={one.id}>
                    {doctorName(one)}
                  </option>
                ))}
            </select>
          </label>
        </div>
        <Loaded from={visits}>
          {(rows) => <Table label={t('nav.today')} rows={rows} columns={columns} empty={t('visits.none')} />}
        </Loaded>
      </Card>
      {isToday && <Finishing />}
    </Page>
  );
}

/** The two questions everyone asks: who is inside, and who is next? */
function Room({ visits }: { visits: Visit[] }) {
  const { t } = useText();
  const turn = (visit: Visit) => visit.queueNumber ?? 0;
  const inside = visits.filter(({ status }) => status === 'WITH_DOCTOR');
  const [next] = visits.filter(({ status }) => status === 'CHECKED_IN').sort((a, b) => turn(a) - turn(b));
  const place = (visit: Visit, title: string, look?: string) => (
    <div key={visit.id} className={look}>
      <b>{visit.queueNumber ?? '–'}</b>
      <p>
        {title}
        <strong>{visit.patient.fullName}</strong>
        {doctorName(visit.doctor)}
      </p>
    </div>
  );
  if (!inside.length && !next) return null;
  return (
    <section className="room" aria-label={t('queue')}>
      {inside.map((visit) => place(visit, t('with-doctor.now'), 'inside'))}
      {next && place(next, t('queue.first'))}
    </section>
  );
}
