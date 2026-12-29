import { Link } from 'react-router';
import { useRead } from '../lib/api.ts';
import { useText } from '../lib/language.tsx';
import { doctorName } from '../lib/names.ts';
import type { Visit } from '../lib/types.ts';
import { Card, Loaded, StatusBadge, Table } from '../ui/basics.tsx';
import { usePatient } from './patient.tsx';

export function PatientVisits() {
  const { t, code, day, time } = useText();
  const visits = useRead<Visit[]>(`/patients/${usePatient().id}/visits`);
  return (
    <Card title={t('visits')}>
      <Loaded from={visits}>
        {(rows) => (
          <Table
            label={t('visits')}
            rows={rows}
            empty={t('visits.none')}
            columns={[
              {
                title: t('date'),
                show: (visit) => (
                  <Link to={`/visits/${visit.id}`}>
                    {day(visit.startsAt)} {time(visit.startsAt)}
                  </Link>
                ),
              },
              { title: t('doctor'), show: (visit) => doctorName(visit.doctor) },
              { title: t('visit.type'), show: (visit) => code('type', visit.type) },
              { title: t('state'), phone: 'corner', show: (visit) => <StatusBadge status={visit.status} /> },
              { title: t('note'), phone: 'whole', show: (visit) => visit.cancelReason ?? visit.note ?? '–' },
            ]}
          />
        )}
      </Loaded>
    </Card>
  );
}
