import { useState } from 'react';
import { Link, Navigate, useParams } from 'react-router';
import { search, useRead, useSend } from '../lib/api.ts';
import { useText } from '../lib/language.tsx';
import { type TestType, useList } from '../lib/lists.ts';
import { useCan } from '../lib/session.tsx';
import type { PatientLine } from '../lib/types.ts';
import { Badge, Button, Card, type Column, Loaded, Page, Table, Tabs, type Tone } from '../ui/basics.tsx';
import { Area, Check, DialogButton, Field, Form, ReasonButton } from '../ui/form.tsx';

interface TestLine {
  id: number;
  isUrgent: boolean;
  status: 'ORDERED' | 'TAKEN' | 'DONE' | 'CANCELLED';
  orderedAt: string;
  takenAt: string | null;
  value: string | null;
  report: string | null;
  flag: 'NORMAL' | 'LOW' | 'HIGH' | 'CRITICAL' | null;
  doneAt: string | null;
  readAt: string | null;
  version: number;
  patient: PatientLine;
  testType: Pick<TestType, 'id' | 'kind' | 'nameAr' | 'nameEn' | 'unit' | 'low' | 'high'>;
  orderedBy: { name: string };
}
const flagTone: Record<string, Tone> = { NORMAL: 'good', LOW: 'warn', HIGH: 'warn', CRITICAL: 'bad' };
const statusTone: Record<TestLine['status'], Tone> = {
  ORDERED: 'warn',
  TAKEN: 'info',
  DONE: 'good',
  CANCELLED: 'calm',
};

export function TestsPage() {
  const { t } = useText();
  const can = useCan();
  const { tab } = useParams();
  if (tab === 'unread' && !can('test.order')) return <Navigate to="/tests" replace />;
  return (
    <Page title={t('nav.tests')}>
      <Tabs
        label={t('nav.tests')}
        items={[
          { to: '/tests', title: t('tests.lab') },
          { to: '/tests/imaging', title: t('tests.imaging') },
          ...(can('test.order') ? [{ to: '/tests/unread', title: t('tests.unread') }] : []),
        ]}
      />
      {tab === 'unread' ? <Unread /> : <Work key={tab} kind={tab === 'imaging' ? 'IMAGING' : 'LAB'} />}
    </Page>
  );
}

function Work({ kind }: { kind: 'LAB' | 'IMAGING' }) {
  const { t, code } = useText();
  const [status, setStatus] = useState('');
  const rows = useRead<TestLine[]>(`/tests${search({ kind, status })}`, 30_000);
  return (
    <Card title={t(kind === 'LAB' ? 'tests.lab' : 'tests.imaging')}>
      <div className="filters">
        <label>
          {t('state')}
          <select value={status} onChange={(event) => setStatus(event.target.value)}>
            <option value="">{t('tests.waiting')}</option>
            {['ORDERED', 'TAKEN', 'DONE', 'CANCELLED'].map((one) => (
              <option key={one} value={one}>
                {code('test', one)}
              </option>
            ))}
          </select>
        </label>
      </div>
      <Loaded from={rows}>{(list) => <TestTable rows={list} withPatient />}</Loaded>
    </Card>
  );
}

function Unread() {
  const { t } = useText();
  const rows = useRead<TestLine[]>('/tests/unread', 30_000);
  return (
    <Card title={t('tests.unread')}>
      <p className="muted">{t('tests.unread-note')}</p>
      <Loaded from={rows}>{(list) => <TestTable rows={list} withPatient />}</Loaded>
    </Card>
  );
}

export function PatientTests({ patientId }: { patientId: number }) {
  const rows = useRead<TestLine[]>(`/tests${search({ patientId })}`);
  return <Loaded from={rows}>{(list) => <TestTable rows={list} />}</Loaded>;
}

function TestTable({ rows, withPatient }: { rows: TestLine[]; withPatient?: boolean }) {
  const { t, code, named, day, time, number } = useText();
  const range = ({ testType: { low, high } }: TestLine) =>
    [low, high].some((one) => one !== null) &&
    `${low === null ? '' : number(Number(low), 3)} – ${high === null ? '' : number(Number(high), 3)}`;
  const patient: Column<TestLine> = {
    title: t('patient'),
    phone: 'head',
    show: (one) => (
      <Link to={`/patients/${one.patient.id}/care`}>
        <strong>{one.patient.fullName}</strong>
      </Link>
    ),
  };
  return (
    <Table
      label={t('nav.tests')}
      rows={rows}
      empty={t('tests.none')}
      columns={[
        ...(withPatient ? [patient] : []),
        {
          title: t('test'),
          show: (one) => (
            <>
              <strong>{named(one.testType)}</strong> {one.isUrgent && <Badge tone="bad">{t('urgent')}</Badge>}
            </>
          ),
        },
        { title: t('date'), show: (one) => `${day(one.orderedAt)} ${time(one.orderedAt)}` },
        {
          title: t('result'),
          phone: 'whole',
          show: (one) =>
            one.status === 'DONE' && (
              <>
                {one.value !== null && (
                  <bdi dir="ltr">
                    <strong>{number(Number(one.value), 3)}</strong> {one.testType.unit}
                  </bdi>
                )}{' '}
                {one.flag && <Badge tone={flagTone[one.flag]}>{code('flag', one.flag)}</Badge>}{' '}
                {range(one) && (
                  <small className="muted">
                    {t('tests.normal')} <bdi dir="ltr">{range(one)}</bdi>
                  </small>
                )}
                {one.report && <span className="lines">{one.report}</span>}
              </>
            ),
        },
        {
          title: t('state'),
          phone: 'corner',
          show: (one) => <Badge tone={statusTone[one.status]}>{code('test', one.status)}</Badge>,
        },
        { title: t('actions'), show: (one) => <TestSteps one={one} /> },
      ]}
    />
  );
}

function TestSteps({ one }: { one: TestLine }) {
  const { t, named } = useText();
  const can = useCan();
  const send = useSend();
  const { version, status } = one;
  const path = `/tests/${one.id}`;
  return (
    <div className="row steps">
      {status === 'ORDERED' && can('test.result') && (
        <Button onClick={() => send.mutate({ path: `${path}/take`, body: { version } })}>{t('tests.take')}</Button>
      )}
      {(status === 'TAKEN' || status === 'ORDERED') && can('test.result') && (
        <DialogButton title={`${t('result')}: ${named(one.testType)}`} label={t('tests.write')} look="main">
          {(close) => (
            <Form<object>
              action={t('save')}
              submit={async (body) => {
                await send.mutateAsync({ method: 'PUT', path: `${path}/result`, body: { ...body, version } });
                close();
              }}
            >
              {one.testType.unit !== null && (
                <Field
                  label={`${t('value')} (${one.testType.unit})`}
                  name="value"
                  type="number"
                  inputMode="decimal"
                  autoFocus
                />
              )}
              <Area label={t('tests.report')} name="report" rows={5} />
            </Form>
          )}
        </DialogButton>
      )}
      {status === 'DONE' && !one.readAt && can('test.order') && (
        <Button look="main" onClick={() => send.mutate({ path: `${path}/read`, body: { version } })}>
          {t('tests.read')}
        </Button>
      )}
      {(status === 'ORDERED' || status === 'TAKEN') && can('test.order') && (
        <ReasonButton
          title="cancel"
          look="quiet"
          send={({ reason }) => send.mutateAsync({ path: `${path}/cancel`, body: { reason, version } })}
        />
      )}
    </div>
  );
}

/** Orders tests for a visit, a stay, an emergency or just a patient. */
export function OrderTests({
  body: about,
}: {
  body: { patientId: number; visitId?: number; admissionId?: number; emergencyId?: number };
}) {
  const { t, named, code } = useText();
  const send = useSend<{ ids: number[] }>();
  const { data: types = [] } = useList('tests');
  return (
    <DialogButton title={t('tests.order')}>
      {(close) => (
        <Form<{ tests?: Record<string, boolean>; isUrgent: boolean }>
          action={t('tests.order')}
          submit={async ({ tests = {}, isUrgent }) => {
            const testTypeIds = Object.entries(tests).flatMap(([name, isOn]) => (isOn ? [Number(name.slice(1))] : []));
            await send.mutateAsync({ path: '/tests', body: { ...about, isUrgent, testTypeIds } });
            close();
          }}
        >
          {(['LAB', 'IMAGING'] as const).map((kind) => (
            <fieldset key={kind} className="wide line">
              <legend>{code('test-kind', kind)}</legend>
              <div className="ticks">
                {types
                  .filter((one) => one.kind === kind && one.isActive)
                  .map((one) => (
                    <Check key={one.id} label={named(one)} name={`tests.t${one.id}`} />
                  ))}
              </div>
            </fieldset>
          ))}
          <Check label={t('urgent')} name="isUrgent" />
        </Form>
      )}
    </DialogButton>
  );
}
