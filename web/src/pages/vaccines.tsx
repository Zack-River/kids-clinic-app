import { useState } from 'react';
import { Link, useParams } from 'react-router';
import { search, useRead, useSend } from '../lib/api.ts';
import { useText } from '../lib/language.tsx';
import { useCan } from '../lib/session.tsx';
import type { StockLine } from '../lib/types.ts';
import { Badge, Button, Card, Loaded, Notice, Page, Table, Tabs } from '../ui/basics.tsx';
import { DialogButton, Field, Form, Pick, useOptions } from '../ui/form.tsx';

export function VaccinesPage() {
  const { t } = useText();
  const { tab } = useParams();
  return (
    <Page title={t('nav.vaccines')}>
      <Tabs
        label={t('nav.vaccines')}
        items={[
          { to: '/vaccines', title: t('vaccine.late') },
          { to: '/vaccines/stock', title: t('stock') },
          { to: '/vaccines/schedule', title: t('schedule') },
        ]}
      />
      {tab === 'stock' ? <Stock /> : tab === 'schedule' ? <Schedule /> : <Late />}
    </Page>
  );
}

interface LateDose {
  patientId: number;
  fullName: string;
  phone: string | null;
  vaccine: string;
  doseNumber: number;
  dueOn: string;
}

function Late() {
  const { t, day } = useText();
  const [page, setPage] = useState(0);
  const rows = useRead<LateDose[]>(`/vaccines/late${search({ page })}`);
  return (
    <Card title={t('vaccine.late')}>
      <p className="muted">{t('vaccine.late-note')}</p>
      <Loaded from={rows}>
        {(list) => (
          <>
            <Table
              label={t('vaccine.late')}
              rows={list.map((row) => ({ ...row, id: `${row.patientId}${row.vaccine}` }))}
              empty={t('vaccine.nobody-late')}
              columns={[
                {
                  title: t('patient'),
                  show: (row) => <Link to={`/patients/${row.patientId}/vaccines`}>{row.fullName}</Link>,
                },
                {
                  title: t('phone'),
                  show: (row) =>
                    row.phone ? (
                      <a href={`tel:${row.phone}`} dir="ltr">
                        {row.phone}
                      </a>
                    ) : (
                      '–'
                    ),
                },
                { title: t('vaccine'), show: (row) => row.vaccine },
                { title: t('dose'), show: (row) => row.doseNumber },
                { title: t('vaccine.due'), show: (row) => day(row.dueOn) },
              ]}
            />
            <div className="row end">
              {page > 0 && <Button onClick={() => setPage(page - 1)}>{t('previous')}</Button>}
              {list.length === 50 && <Button onClick={() => setPage(page + 1)}>{t('next')}</Button>}
            </div>
          </>
        )}
      </Loaded>
    </Card>
  );
}

interface BatchRow {
  id: number | string;
  line: StockLine;
  batchNumber: string;
  expiresOn: string;
  left: number;
  state: string;
}
/** One row for each batch. A vaccine without any still has a row. */
const batchRows = (line: StockLine): BatchRow[] =>
  line.batches.length
    ? line.batches.map((batch) => ({ ...batch, line }))
    : [{ id: `none${line.id}`, line, batchNumber: '–', expiresOn: '', left: 0, state: 'none' }];

function Stock() {
  const { t, code, day } = useText();
  const can = useCan()('stock.write');
  const send = useSend();
  const options = useOptions();
  const stock = useRead<StockLine[]>('/stock');
  const receive = (
    <DialogButton title={t('stock.receive')} look="main">
      {(close) => (
        <Form<object>
          action={t('save')}
          submit={async (body) => {
            await send.mutateAsync({ path: '/stock', body });
            close();
          }}
        >
          <Pick
            label={t('vaccine')}
            name="vaccineId"
            isNumber
            options={(stock.data ?? []).map(({ id, name }) => ({ value: id, title: name }))}
          />
          <Field label={t('batch')} name="batchNumber" dir="ltr" />
          <Field label={t('expires')} name="expiresOn" type="date" />
          <Field label={t('count')} name="count" type="number" inputMode="numeric" />
        </Form>
      )}
    </DialogButton>
  );
  return (
    <Card title={t('stock')} actions={can && receive}>
      <Loaded from={stock}>
        {(lines) => (
          <Table
            label={t('stock')}
            rows={lines.flatMap(batchRows)}
            empty={t('none')}
            columns={[
              {
                title: t('vaccine'),
                show: ({ line }) => (
                  <>
                    <strong>{line.name}</strong> {line.low && <Badge tone="warn">{t('stock.low')}</Badge>}
                  </>
                ),
              },
              {
                title: t('batch'),
                show: (row) => (row.batchNumber === '–' ? '–' : <bdi dir="ltr">{row.batchNumber}</bdi>),
              },
              {
                title: t('expires'),
                show: (row) =>
                  row.expiresOn ? (
                    <>
                      {day(row.expiresOn)}{' '}
                      {row.state !== 'good' && (
                        <Badge tone={row.state === 'expired' ? 'bad' : 'warn'}>{code('batch', row.state)}</Badge>
                      )}
                    </>
                  ) : (
                    '–'
                  ),
              },
              { title: t('stock.left'), show: (row) => row.left, isNumber: true },
              {
                title: t('actions'),
                show: (row) =>
                  can &&
                  typeof row.id === 'number' && (
                    <DialogButton title={t('stock.change')} look="quiet">
                      {(close) => (
                        <Form<object>
                          action={t('save')}
                          submit={async (body) => {
                            await send.mutateAsync({ path: `/stock/${row.id}/moves`, body });
                            close();
                          }}
                        >
                          <Pick
                            label={t('stock.why')}
                            name="reason"
                            options={options('stock', ['WASTED', 'EXPIRED', 'COUNTED'])}
                            hint={t('stock.count-hint')}
                          />
                          <Field label={t('count')} name="count" type="number" inputMode="numeric" />
                          <Field label={t('note')} name="note" wide />
                        </Form>
                      )}
                    </DialogButton>
                  ),
              },
            ]}
          />
        )}
      </Loaded>
    </Card>
  );
}

interface Dose {
  id: number;
  doseNumber: number;
  dueAgeDays: number;
  validFrom: string;
  source: string;
  approvedAt: string | null;
  approvedBy: { name: string } | null;
}

function Schedule() {
  const { t, day, number, comma } = useText();
  const can = useCan()('rules.approve');
  const send = useSend();
  const vaccines = useRead<{ id: number; name: string; isLive: boolean; schedule: Dose[] }[]>('/vaccines');
  return (
    <Card title={t('schedule')}>
      <Notice tone="warn">{t('schedule.note')}</Notice>
      <Loaded from={vaccines}>
        {(list) => (
          <Table
            label={t('schedule')}
            empty={t('none')}
            rows={list.flatMap(({ id, name, isLive, schedule }) =>
              Object.entries(Object.groupBy(schedule, ({ validFrom }) => validFrom)).map(([validFrom, doses]) => ({
                id: `${id}${validFrom}`,
                vaccineId: id,
                name,
                isLive,
                validFrom,
                doses: doses!,
              })),
            )}
            columns={[
              {
                title: t('vaccine'),
                show: (row) => (
                  <>
                    <strong>{row.name}</strong> {row.isLive && <Badge tone="info">{t('vaccine.live')}</Badge>}
                  </>
                ),
              },
              { title: t('from'), show: (row) => day(row.validFrom) },
              {
                title: t('schedule.ages'),
                show: (row) =>
                  row.doses
                    .map(({ dueAgeDays }) => (dueAgeDays ? number(dueAgeDays / 30.4375, 1) : t('schedule.birth')))
                    .join(comma),
              },
              { title: t('source'), phone: 'whole', show: (row) => <bdi className="muted">{row.doses[0].source}</bdi> },
              {
                title: t('approved'),
                show: (row) =>
                  row.doses[0].approvedAt ? (
                    <Badge tone="good">{row.doses[0].approvedBy?.name}</Badge>
                  ) : can ? (
                    <Button
                      look="main"
                      onClick={() =>
                        send.mutate({
                          path: `/vaccines/${row.vaccineId}/schedule/approve`,
                          body: { validFrom: row.validFrom.slice(0, 10) },
                        })
                      }
                    >
                      {t('approve')}
                    </Button>
                  ) : (
                    <Badge tone="warn">{t('not-approved')}</Badge>
                  ),
              },
            ]}
          />
        )}
      </Loaded>
    </Card>
  );
}
