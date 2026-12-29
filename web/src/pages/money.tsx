import { useState } from 'react';
import { Link, Navigate, useParams } from 'react-router';
import { search, useRead, useSend } from '../lib/api.ts';
import { useText } from '../lib/language.tsx';
import { useCan } from '../lib/session.tsx';
import type { ChildLine } from '../lib/types.ts';
import { Badge, Card, Loaded, Page, Table, Tabs } from '../ui/basics.tsx';
import { DayBars } from '../ui/chart.tsx';
import { DialogButton, Field, Form, Pick, ReasonButton, useOptions } from '../ui/form.tsx';
import { Numbers } from './dashboard.tsx';

export function MoneyPage() {
  const { t } = useText();
  const can = useCan();
  const { tab } = useParams();
  if (tab && !can('ledger.write')) return <Navigate to="/money" replace />;
  return (
    <Page title={t('nav.money')}>
      {can('ledger.write') && (
        <Tabs
          label={t('nav.money')}
          items={[
            { to: '/money', title: t('today') },
            { to: '/money/report', title: t('report') },
            { to: '/money/ledger', title: t('ledger') },
          ]}
        />
      )}
      {tab === 'report' ? <Report /> : tab === 'ledger' ? <Ledger /> : <Balances />}
    </Page>
  );
}

interface Owed {
  id: number;
  fee: number;
  paid: number;
  left: number;
  startsAt: string;
  child: ChildLine;
}

function Balances() {
  const { t, time, number, today } = useText();
  const [day, setDay] = useState(today);
  const rows = useRead<Owed[]>(`/money/balances${search({ day })}`);
  return (
    <Card>
      <div className="filters">
        <label>
          {t('date')}
          <input type="date" value={day} onChange={(event) => event.target.value && setDay(event.target.value)} />
        </label>
      </div>
      <Loaded from={rows}>
        {(list) => (
          <Table
            label={t('nav.money')}
            rows={list}
            empty={t('visits.none')}
            columns={[
              { title: t('time'), show: (row) => time(row.startsAt) },
              { title: t('child'), show: (row) => <Link to={`/visits/${row.id}`}>{row.child.fullName}</Link> },
              { title: t('fee'), show: (row) => number(row.fee), isNumber: true },
              { title: t('money.paid'), show: (row) => number(row.paid), isNumber: true },
              {
                title: t('money.left'),
                show: (row) => <Badge tone={row.left > 0 ? 'warn' : 'good'}>{number(row.left)}</Badge>,
                isNumber: true,
              },
            ]}
          />
        )}
      </Loaded>
    </Card>
  );
}

function useRange() {
  const { t, today } = useText();
  const [range, setRange] = useState(() => ({ from: `${today().slice(0, 8)}01`, to: today() }));
  const picker = (
    <div className="filters">
      <label>
        {t('from')}
        <input
          type="date"
          value={range.from}
          max={range.to}
          onChange={(event) => event.target.value && setRange({ ...range, from: event.target.value })}
        />
      </label>
      <label>
        {t('to')}
        <input
          type="date"
          value={range.to}
          min={range.from}
          onChange={(event) => event.target.value && setRange({ ...range, to: event.target.value })}
        />
      </label>
    </div>
  );
  return { query: search(range), picker };
}

interface MoneyReport {
  total: Record<'taken' | 'refunded' | 'income' | 'expenses' | 'net', number>;
  byMethod: Record<string, number>;
  days: { day: string; taken: number; refunded: number; income: number; expenses: number; net: number }[];
}

function Report() {
  const { t, code, day, number } = useText();
  const { query, picker } = useRange();
  const report = useRead<MoneyReport>(`/reports/money${query}`);
  return (
    <Card
      title={t('report')}
      actions={
        <>
          {picker}
          <a className="button plain" href={`/api/reports/money.csv${query}`} download>
            {t('excel')}
          </a>
        </>
      }
    >
      <Loaded from={report}>
        {({ total, byMethod, days }) => (
          <>
            <Numbers
              items={(['taken', 'refunded', 'income', 'expenses', 'net'] as const).map((key) => ({
                title: t(`money.${key}`),
                value: number(total[key]),
              }))}
            />
            <p>
              {Object.entries(byMethod)
                .map(([method, sum]) => `${code('method', method)}: ${number(sum)}`)
                .join(' · ')}
            </p>
            <DayBars
              title={t('money.by-day')}
              colour="sun"
              days={days.map((one) => ({ day: one.day, value: Math.max(0, one.taken - one.refunded) }))}
            />
            <Table
              label={t('report')}
              rows={days
                .filter((one) => one.taken || one.refunded || one.income || one.expenses)
                .map((one) => ({ ...one, id: one.day }))}
              empty={t('none')}
              columns={[
                { title: t('date'), show: (row) => day(row.day) },
                ...(['taken', 'refunded', 'income', 'expenses', 'net'] as const).map((key) => ({
                  title: t(`money.${key}`),
                  show: (row: MoneyReport['days'][number]) => <bdi dir="ltr">{number(row[key])}</bdi>,
                  isNumber: true,
                })),
              ]}
            />
          </>
        )}
      </Loaded>
    </Card>
  );
}

interface Entry {
  id: number;
  type: string;
  title: string;
  amount: number;
  entryDate: string;
  note: string | null;
  voidedAt: string | null;
  voidReason: string | null;
  createdBy: { name: string };
}

function Ledger() {
  const { t, code, day, number, today } = useText();
  const { query, picker } = useRange();
  const options = useOptions();
  const send = useSend();
  const entries = useRead<Entry[]>(`/ledger${query}`);
  return (
    <Card
      title={t('ledger')}
      actions={
        <>
          {picker}
          <DialogButton title={t('entry.add')} look="main">
            {(close) => (
              <Form<object>
                action={t('save')}
                submit={async (body) => {
                  await send.mutateAsync({ path: '/ledger', body });
                  close();
                }}
              >
                <Pick label={t('entry.type')} name="type" options={options('entry', ['EXPENSE', 'INCOME'])} />
                <Field label={t('title')} name="title" />
                <Field label={t('amount')} name="amount" type="number" inputMode="decimal" />
                <Field label={t('date')} name="entryDate" type="date" defaultValue={today()} />
                <Field label={t('note')} name="note" wide />
              </Form>
            )}
          </DialogButton>
        </>
      }
    >
      <Loaded from={entries}>
        {(rows) => (
          <Table
            label={t('ledger')}
            rows={rows}
            empty={t('none')}
            columns={[
              { title: t('date'), show: (row) => day(row.entryDate) },
              { title: t('entry.type'), show: (row) => code('entry', row.type) },
              { title: t('title'), show: (row) => row.title },
              { title: t('amount'), show: (row) => number(row.amount), isNumber: true },
              {
                title: t('state'),
                show: (row) =>
                  row.voidedAt ? (
                    <Badge tone="bad">
                      {t('voided')}: {row.voidReason}
                    </Badge>
                  ) : (
                    <ReasonButton
                      title="void"
                      look="quiet"
                      send={(body) => send.mutateAsync({ path: `/ledger/${row.id}/void`, body })}
                    />
                  ),
              },
            ]}
          />
        )}
      </Loaded>
    </Card>
  );
}
