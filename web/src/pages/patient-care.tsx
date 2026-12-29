import { Link, useNavigate } from 'react-router';
import { search, useRead, useSend } from '../lib/api.ts';
import { useText } from '../lib/language.tsx';
import { useCan } from '../lib/session.tsx';
import { Button, Card, Loaded, Table } from '../ui/basics.tsx';
import { AskBed } from './beds.tsx';
import { BillList, Policies } from './bills.tsx';
import { usePatient } from './patient.tsx';
import { StayBadge, type StayLine } from './stay-steps.tsx';
import { AskSurgery, SurgeryBadge, type SurgeryLine, useProcedure } from './surgery-parts.tsx';
import { OrderTests, PatientTests } from './tests.tsx';

/** Stays, surgeries, tests and bills of one patient. */
export function PatientCare() {
  const { t } = useText();
  const can = useCan();
  const send = useSend();
  const navigate = useNavigate();
  const patient = usePatient();
  const { id: patientId } = patient;
  return (
    <>
      {can('bed.read') && (
        <Card title={t('stays')} actions={can('admit') && <AskBed patient={patient} />}>
          {(['WAITING', 'ADMITTED', 'DISCHARGED'] as const).map((status) => (
            <Stays key={status} patientId={patientId} status={status} />
          ))}
        </Card>
      )}
      {can('surgery.read') && (
        <Card title={t('nav.surgery')} actions={can('medical') && <AskSurgery patient={patient} />}>
          <Surgeries patientId={patientId} />
        </Card>
      )}
      {can('test.read') && (
        <Card title={t('nav.tests')} actions={can('test.order') && <OrderTests body={{ patientId }} />}>
          <PatientTests patientId={patientId} />
        </Card>
      )}
      {can('bill.write') && (
        <>
          <Card
            title={t('nav.bills')}
            actions={
              <Button
                onClick={async () => {
                  void navigate(`/bill/${(await send.mutateAsync({ path: '/bills', body: { patientId } })).id}`);
                }}
              >
                {t('bill.open')}
              </Button>
            }
          >
            <BillList filter={{ patientId }} />
          </Card>
          <Policies patientId={patientId} />
        </>
      )}
    </>
  );
}

function Stays({ patientId, status }: { patientId: number; status: StayLine['status'] }) {
  const { t, code, named, day } = useText();
  const { data = [], isLoading } = useRead<StayLine[]>(`/admissions${search({ patientId, status })}`);
  if (isLoading || (!data.length && status !== 'DISCHARGED')) return null;
  return (
    <Table
      label={`${t('stays')}: ${code('stay', status)}`}
      rows={data}
      empty={t('stays.none')}
      columns={[
        {
          title: t('date'),
          show: (one) => <Link to={`/stays/${one.id}`}>{day(one.admittedAt ?? one.expectedFrom)}</Link>,
        },
        { title: t('department'), show: (one) => named(one.department) },
        { title: t('stay.left'), show: (one) => (one.endedAt ? day(one.endedAt) : '–') },
        { title: t('outcome'), show: (one) => (one.outcome ? code('outcome', one.outcome) : '–') },
        { title: t('state'), phone: 'corner', show: (one) => <StayBadge status={one.status} /> },
      ]}
    />
  );
}

function Surgeries({ patientId }: { patientId: number }) {
  const { t, day } = useText();
  const procedure = useProcedure();
  const rows = useRead<SurgeryLine[]>(`/surgeries${search({ patientId })}`);
  return (
    <Loaded from={rows}>
      {(list) => (
        <Table
          label={t('nav.surgery')}
          rows={list}
          empty={t('surgery.none')}
          columns={[
            { title: t('procedure'), show: (one) => <Link to={`/surgeries/${one.id}`}>{procedure(one)}</Link> },
            { title: t('date'), show: (one) => day(one.startsAt ?? one.wantedBy) },
            { title: t('surgeon'), show: (one) => one.surgeon.name },
            { title: t('state'), phone: 'corner', show: (one) => <SurgeryBadge status={one.status} /> },
          ]}
        />
      )}
    </Loaded>
  );
}
