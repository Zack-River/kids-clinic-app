import { useState } from 'react';
import { Link } from 'react-router';
import { search, useRead } from '../lib/api.ts';
import { useText } from '../lib/language.tsx';
import { doctorName } from '../lib/names.ts';
import { useCan, useMe } from '../lib/session.tsx';
import type { Person, Visit } from '../lib/types.ts';
import { Card, type Column, Loaded, Page, StatusBadge, Table } from '../ui/basics.tsx';
import { BookButton } from './booking.tsx';
import { useLiveVisits } from './queue.tsx';
import { VisitSteps } from './steps.tsx';

export function TodayPage() {
  const { t, code, day: show, time, age, today } = useText();
  const can = useCan();
  const me = useMe();
  const [day, setDay] = useState(today);
  // A doctor starts with their own patients.
  const [doctor, setDoctor] = useState(me.role === 'DOCTOR' ? String(me.id) : '');
  const { data: doctors = [] } = useRead<Person[]>('/staff/doctors');
  const visits = useRead<Visit[]>(`/visits${search({ day, doctorId: doctor })}`);
  const requests = useRead<Visit[]>(can('visit.write') ? '/visits/requests' : null);
  useLiveVisits();

  const columns: Column<Visit>[] = [
    { title: t('time'), show: (visit) => (visit.isWalkIn ? t('walk-in.short') : time(visit.startsAt)) },
    {
      title: t('turn'),
      show: (visit) => (visit.queueNumber ? <span className="turn">{visit.queueNumber}</span> : '–'),
    },
    {
      title: t('child'),
      show: (visit) => (
        <>
          <Link to={`/visits/${visit.id}`}>
            <strong>{visit.child.fullName}</strong>
          </Link>{' '}
          <span className="muted">{age(visit.child.birthDate)}</span>
        </>
      ),
    },
    { title: t('doctor'), show: (visit) => doctorName(visit.doctor) },
    { title: t('visit.type'), show: (visit) => code('type', visit.type) },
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
      {requests.data && requests.data.length > 0 && (
        <Card title={t('requests', { n: requests.data.length })}>
          <Table
            label={t('requests', { n: requests.data.length })}
            rows={requests.data}
            empty=""
            columns={[
              { title: t('date'), show: (visit) => `${show(visit.startsAt)} ${time(visit.startsAt)}` },
              {
                title: t('child'),
                show: (visit) => <Link to={`/children/${visit.child.id}`}>{visit.child.fullName}</Link>,
              },
              { title: t('doctor'), show: (visit) => doctorName(visit.doctor) },
              { title: t('note'), show: (visit) => visit.note ?? '–' },
              { title: t('actions'), show: (visit) => <VisitSteps visit={visit} /> },
            ]}
          />
        </Card>
      )}
      <Card>
        <div className="filters">
          <label>
            {t('date')}
            <input type="date" value={day} onChange={(event) => event.target.value && setDay(event.target.value)} />
          </label>
          <label>
            {t('doctor')}
            <select value={doctor} onChange={(event) => setDoctor(event.target.value)}>
              <option value="">{t('all')}</option>
              {doctors.map((one) => (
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
    </Page>
  );
}
