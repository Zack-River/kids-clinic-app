import { useState } from 'react';
import { Link, Navigate, useParams } from 'react-router';
import { search, useRead, useSend } from '../lib/api.ts';
import { useText } from '../lib/language.tsx';
import { useList } from '../lib/lists.ts';
import { useCan } from '../lib/session.tsx';
import type { PatientLine, Payment } from '../lib/types.ts';
import { Badge, Button, ButtonLink, Card, Loaded, Page, Table, Tabs, type Tone } from '../ui/basics.tsx';
import { DialogButton, Field, Form, Pick, ReasonButton, useOptions } from '../ui/form.tsx';
import { Numbers } from '../ui/numbers.tsx';
import { Payments } from './payments.tsx';

interface BillLine {
  id: number;
  status: 'OPEN' | 'ISSUED' | 'VOIDED';
  claim: 'NONE' | 'SENT' | 'PAID' | 'REFUSED';
  claimNote: string | null;
  issuedAt: string | null;
  createdAt: string;
  version: number;
  patient: PatientLine;
  insurer: string | null;
  total: number;
  insurerShare: number;
  paid: number;
  left: number;
}
export interface Bill extends Omit<BillLine, 'insurer'> {
  admission: { id: number } | null;
  policy: { percent: number; billLimit: number | null; insurer: { name: string } } | null;
  lines: { id: number | null; kind: string; title: string; quantity: number; price: number; sum: number }[];
  payments: Payment[];
}
interface Policy {
  id: number;
  memberNumber: string;
  percent: string | number;
  billLimit: string | number | null;
  endsOn: string;
  insurer: { name: string };
}

const billTone: Record<BillLine['status'], Tone> = { OPEN: 'info', ISSUED: 'good', VOIDED: 'calm' };
const claimTone: Record<BillLine['claim'], Tone> = { NONE: 'calm', SENT: 'warn', PAID: 'good', REFUSED: 'bad' };

export function BillsPage() {
  const { t } = useText();
  const { tab } = useParams();
  if (tab && !['issued', 'claims'].includes(tab)) return <Navigate to="/bills" replace />;
  return (
    <Page title={t('nav.bills')}>
      <Tabs
        label={t('nav.bills')}
        items={[
          { to: '/bills', title: t('bills.open') },
          { to: '/bills/issued', title: t('bills.issued') },
          { to: '/bills/claims', title: t('bills.claims') },
        ]}
      />
      <Card key={tab}>
        <BillList
          filter={tab === 'claims' ? { claim: 'SENT' } : { status: tab === 'issued' ? 'ISSUED' : 'OPEN' }}
          withPatient
        />
      </Card>
    </Page>
  );
}

export function BillList({ filter, withPatient }: { filter: Record<string, string | number>; withPatient?: boolean }) {
  const { t, code, day, number } = useText();
  const [pages, setPages] = useState<number[]>([]);
  const bills = useRead<BillLine[]>(`/bills${search({ ...filter, before: pages.at(-1) })}`);
  return (
    <Loaded from={bills}>
      {(rows) => (
        <>
          <Table
            label={t('nav.bills')}
            rows={rows}
            empty={t('bills.none')}
            columns={[
              {
                title: withPatient ? t('patient') : t('number'),
                show: (one) => (
                  <Link to={`/bill/${one.id}`}>
                    <strong>{withPatient ? one.patient.fullName : one.id}</strong>
                  </Link>
                ),
              },
              { title: t('date'), show: (one) => day(one.issuedAt ?? one.createdAt) },
              { title: t('insurer'), show: (one) => one.insurer ?? '–' },
              { title: t('bill.total'), show: (one) => number(one.total), isNumber: true },
              { title: t('bill.insurer-share'), show: (one) => number(one.insurerShare), isNumber: true },
              { title: t('money.left'), show: (one) => number(one.left), isNumber: true },
              {
                title: t('state'),
                phone: 'corner',
                show: (one) => (
                  <>
                    <Badge tone={billTone[one.status]}>{code('bill', one.status)}</Badge>{' '}
                    {one.claim !== 'NONE' && <Badge tone={claimTone[one.claim]}>{code('claim', one.claim)}</Badge>}
                  </>
                ),
              },
            ]}
          />
          <div className="row end">
            {pages.length > 0 && <Button onClick={() => setPages(pages.slice(0, -1))}>{t('previous')}</Button>}
            {rows.length >= 50 && <Button onClick={() => setPages([...pages, rows.at(-1)!.id])}>{t('next')}</Button>}
          </div>
        </>
      )}
    </Loaded>
  );
}

export function BillPage() {
  const { t, code, day, number } = useText();
  const can = useCan();
  const send = useSend();
  const bill = useRead<Bill>(`/bills/${useParams().id}`);
  return (
    <Loaded from={bill}>
      {(one) => {
        const path = `/bills/${one.id}`;
        const isOpen = one.status === 'OPEN';
        return (
          <Page
            title={`${t('bill')} ${one.id}`}
            note={
              <>
                <Link to={`/patients/${one.patient.id}`}>{one.patient.fullName}</Link>{' '}
                <Badge tone={billTone[one.status]}>{code('bill', one.status)}</Badge>
              </>
            }
            actions={
              <>
                {isOpen && <Issue bill={one} />}
                {!isOpen && <ButtonLink to={`/print/bill/${one.id}`}>{t('print')}</ButtonLink>}
                {can('ledger.write') && one.status !== 'VOIDED' && (
                  <ReasonButton
                    title="void"
                    look="quiet"
                    send={({ reason }) =>
                      send.mutateAsync({ path: `${path}/void`, body: { reason, version: one.version } })
                    }
                  />
                )}
              </>
            }
          >
            <Card title={t('bill')} actions={isOpen && <AddLine path={path} />}>
              {isOpen && <p className="muted">{t('bill.follows')}</p>}
              {one.admission && (
                <p>
                  <Link to={`/stays/${one.admission.id}`}>{t('stay.open')}</Link>
                </p>
              )}
              <Numbers
                items={[
                  { title: t('bill.total'), value: number(one.total) },
                  { title: t('bill.insurer-share'), value: number(one.insurerShare) },
                  { title: t('money.paid'), value: number(one.paid) },
                  { title: t('money.left'), value: number(one.left) },
                ]}
              />
              <Table
                label={t('bill.lines')}
                rows={one.lines.map((line, index) => ({ ...line, line: line.id, id: index }))}
                empty={t('bill.no-lines')}
                columns={[
                  { title: t('entry.type'), show: (line) => code('bill-line', line.kind) },
                  { title: t('title'), show: (line) => <bdi>{line.title}</bdi>, phone: 'head' },
                  { title: t('count'), show: (line) => number(line.quantity), isNumber: true },
                  { title: t('price'), show: (line) => number(line.price), isNumber: true },
                  { title: t('amount'), show: (line) => number(line.sum), isNumber: true, phone: 'corner' },
                  {
                    title: t('actions'),
                    show: (line) =>
                      isOpen &&
                      line.line !== null && (
                        <Button
                          look="quiet"
                          onClick={() => send.mutate({ method: 'DELETE', path: `${path}/lines/${line.line}` })}
                        >
                          {t('remove')}
                        </Button>
                      ),
                  },
                ]}
              />
            </Card>
            {one.policy && (
              <Card title={t('insurer')} actions={can('ledger.write') && <Claim bill={one} />}>
                <dl className="facts">
                  <dt>{t('insurer')}</dt>
                  <dd>{one.policy.insurer.name}</dd>
                  <dt>{t('policy.percent')}</dt>
                  <dd>{number(one.policy.percent)}%</dd>
                  <dt>{t('claim')}</dt>
                  <dd>
                    <Badge tone={claimTone[one.claim]}>{code('claim', one.claim)}</Badge> {one.claimNote}
                  </dd>
                </dl>
              </Card>
            )}
            {one.status === 'ISSUED' && (
              <Card title={t('payments')}>
                <p className="muted">{one.issuedAt && day(one.issuedAt)}</p>
                <Payments path={`${path}/payments`} left={one.left} payments={one.payments} />
              </Card>
            )}
          </Page>
        );
      }}
    </Loaded>
  );
}

function AddLine({ path }: { path: string }) {
  const { t } = useText();
  const send = useSend();
  return (
    <DialogButton title={t('bill.add-line')}>
      {(close) => (
        <Form<object>
          action={t('save')}
          submit={async (body) => {
            await send.mutateAsync({ path: `${path}/lines`, body });
            close();
          }}
        >
          <Field label={t('title')} name="title" wide autoFocus />
          <Field label={t('count')} name="quantity" type="number" defaultValue={1} />
          <Field label={t('price')} name="price" type="number" inputMode="decimal" />
        </Form>
      )}
    </DialogButton>
  );
}

function Issue({ bill }: { bill: Bill }) {
  const { t, number } = useText();
  const send = useSend();
  const { data: policies = [] } = useRead<Policy[]>(`/patients/${bill.patient.id}/policies`);
  return (
    <DialogButton title={t('bill.issue')} look="main">
      {(close) => (
        <Form<object>
          action={t('bill.issue')}
          submit={async (body) => {
            await send.mutateAsync({ path: `/bills/${bill.id}/issue`, body: { ...body, version: bill.version } });
            close();
          }}
        >
          <p className="wide">{t('bill.issue-note')}</p>
          <Pick
            label={t('insurer')}
            name="policyId"
            isNumber
            empty={t('bill.no-insurer')}
            options={policies.map((one) => ({
              value: one.id,
              title: `${one.insurer.name} · ${number(Number(one.percent))}%`,
            }))}
          />
        </Form>
      )}
    </DialogButton>
  );
}

function Claim({ bill }: { bill: Bill }) {
  const { t } = useText();
  const options = useOptions();
  const send = useSend();
  const next = { NONE: ['SENT'], SENT: ['PAID', 'REFUSED'], REFUSED: ['SENT'], PAID: [] }[bill.claim];
  if (bill.status !== 'ISSUED' || !bill.insurerShare || !next.length) return null;
  return (
    <DialogButton title={t('claim')}>
      {(close) => (
        <Form<object>
          action={t('save')}
          submit={async (body) => {
            await send.mutateAsync({ path: `/bills/${bill.id}/claim`, body: { ...body, version: bill.version } });
            close();
          }}
        >
          <Pick label={t('state')} name="claim" options={options('claim', next)} />
          <Field label={t('note')} name="note" />
        </Form>
      )}
    </DialogButton>
  );
}

export function Policies({ patientId }: { patientId: number }) {
  const { t, day, number } = useText();
  const send = useSend();
  const { data: insurers = [] } = useList('insurers');
  const policies = useRead<Policy[]>(`/patients/${patientId}/policies`);
  const add = (
    <DialogButton title={t('policy.add')}>
      {(close) => (
        <Form<object>
          action={t('save')}
          submit={async (body) => {
            await send.mutateAsync({ path: `/patients/${patientId}/policies`, body });
            close();
          }}
        >
          <Pick
            label={t('insurer')}
            name="insurerId"
            isNumber
            options={insurers.filter(({ isActive }) => isActive).map((one) => ({ value: one.id, title: one.name }))}
          />
          <Field label={t('policy.member')} name="memberNumber" dir="ltr" />
          <Field label={t('policy.percent')} name="percent" type="number" inputMode="decimal" defaultValue={80} />
          <Field label={t('policy.limit')} name="billLimit" type="number" inputMode="decimal" />
          <Field label={t('policy.ends')} name="endsOn" type="date" />
        </Form>
      )}
    </DialogButton>
  );
  return (
    <Card title={t('policies')} actions={add}>
      <Loaded from={policies}>
        {(rows) => (
          <Table
            label={t('policies')}
            rows={rows}
            empty={t('policy.none')}
            columns={[
              { title: t('insurer'), show: (one) => <strong>{one.insurer.name}</strong> },
              { title: t('policy.member'), show: (one) => <bdi dir="ltr">{one.memberNumber}</bdi> },
              { title: t('policy.percent'), show: (one) => `${number(Number(one.percent))}%`, phone: 'corner' },
              {
                title: t('policy.limit'),
                show: (one) => (one.billLimit === null ? '–' : number(Number(one.billLimit))),
              },
              { title: t('policy.ends'), show: (one) => day(one.endsOn) },
            ]}
          />
        )}
      </Loaded>
    </Card>
  );
}
