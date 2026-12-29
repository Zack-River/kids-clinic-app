import { Link } from 'react-router';
import { useRead } from '../lib/api.ts';
import { useText } from '../lib/language.tsx';
import { useCan } from '../lib/session.tsx';
import { Badge, Card, Loaded, Page, Table } from '../ui/basics.tsx';
import { PersonLine } from '../ui/face.tsx';

/** What nobody sees in a single visit. Each card is there only for those who may read it. */
export function WarningsPage() {
  const { t, uses } = useText();
  const can = useCan();
  return (
    <Page title={t('nav.warnings')} note={t('warnings.note')}>
      {can('measure') && uses('growth') && <GrowthDrift />}
      {can('medical') && <IllnessRise />}
      {can('stock.write') && <StockNeed />}
    </Page>
  );
}

interface Drift {
  patient: { id: number; fullName: string; birthDate: string };
  indicator: string;
  isFall: boolean;
  from: number;
  to: number;
  days: number;
  points: number;
  reachesOn: string | null;
}

function GrowthDrift() {
  const { t, code, day, age, number } = useText();
  const drifts = useRead<Drift[]>('/warnings/growth');
  return (
    <Card title={t('drift')}>
      <p className="muted">{t('drift.note')}</p>
      <Loaded from={drifts}>
        {(rows) => (
          <Table
            label={t('drift')}
            empty={t('drift.none')}
            rows={rows.map((row) => ({ ...row, id: `${row.patient.id}${row.indicator}` }))}
            columns={[
              {
                title: t('patient'),
                show: ({ patient }) => (
                  <PersonLine name={patient.fullName} id={patient.id} note={age(patient.birthDate)}>
                    <Link to={`/patients/${patient.id}/growth`}>
                      <strong>{patient.fullName}</strong>
                    </Link>
                  </PersonLine>
                ),
              },
              { title: t('measurement'), show: (row) => code('growth', row.indicator) },
              {
                title: t('drift.way'),
                phone: 'corner',
                show: (row) => <Badge tone="warn">{t(row.isFall ? 'drift.fall' : 'drift.rise')}</Badge>,
              },
              { title: t('growth.percentile'), show: (row) => t('drift.change', { from: row.from, to: row.to }) },
              {
                title: t('drift.over'),
                show: (row) => t('drift.points', { days: number(row.days), points: row.points }),
              },
              { title: t('drift.edge'), show: (row) => (row.reachesOn ? day(row.reachesOn) : '–') },
            ]}
          />
        )}
      </Loaded>
    </Card>
  );
}

interface Rise {
  label: string;
  recent: number;
  expected: number;
}

function IllnessRise() {
  const { t, day, number } = useText();
  const illness = useRead<{ from: string; rises: Rise[] }>('/warnings/illness');
  return (
    <Card title={t('rise')}>
      <Loaded from={illness}>
        {({ from, rises }) => (
          <>
            <p className="muted">{t('rise.note', { day: day(from) })}</p>
            <Table
              label={t('rise')}
              empty={t('rise.none')}
              rows={rises.map((rise) => ({ ...rise, id: rise.label }))}
              columns={[
                { title: t('diagnosis'), show: (row) => <strong>{row.label}</strong> },
                {
                  title: t('rise.now'),
                  show: (row) => <Badge tone="warn">{number(row.recent)}</Badge>,
                  isNumber: true,
                },
                { title: t('rise.usual'), show: (row) => number(row.expected, 1), isNumber: true },
              ]}
            />
          </>
        )}
      </Loaded>
    </Card>
  );
}

interface Need {
  id: number;
  name: string;
  usable: number;
  due: number;
  likely: number;
  shortChance: number;
  order: number;
  emptyOn: string | null;
  wasted: { batchNumber: string; count: number; expiresOn: string }[];
}

function StockNeed() {
  const { t, day, number } = useText();
  const need = useRead<{ days: number; comes: number; vaccines: Need[] }>('/warnings/vaccines');
  return (
    <Card title={t('need')}>
      <Loaded from={need}>
        {({ days, comes, vaccines }) => (
          <>
            <p className="muted">{t('need.note', { days, p: number(comes * 100, 0) })}</p>
            <Table
              label={t('need')}
              empty={t('none')}
              rows={vaccines}
              columns={[
                { title: t('vaccine'), show: (row) => <strong>{row.name}</strong> },
                { title: t('stock.left'), show: (row) => number(row.usable), isNumber: true },
                { title: t('need.due'), show: (row) => number(row.due), isNumber: true },
                { title: t('need.likely'), show: (row) => number(row.likely), isNumber: true },
                {
                  title: t('need.short'),
                  phone: 'corner',
                  show: (row) => (
                    <Badge tone={row.shortChance >= 0.5 ? 'bad' : row.shortChance >= 0.05 ? 'warn' : 'good'}>
                      {number(row.shortChance * 100, 0)}%
                    </Badge>
                  ),
                },
                { title: t('need.empty'), show: (row) => (row.emptyOn ? day(row.emptyOn) : '–') },
                {
                  title: t('need.order'),
                  show: (row) => (row.order ? <strong>{number(row.order)}</strong> : '–'),
                  isNumber: true,
                },
                {
                  title: t('need.wasted'),
                  phone: 'whole',
                  show: (row) =>
                    row.wasted.length
                      ? row.wasted.map((batch) => (
                          <div key={batch.batchNumber}>
                            {t('need.batch', { count: batch.count, day: day(batch.expiresOn) })}{' '}
                            <bdi dir="ltr" className="muted">
                              {batch.batchNumber}
                            </bdi>
                          </div>
                        ))
                      : '–',
                },
              ]}
            />
          </>
        )}
      </Loaded>
    </Card>
  );
}
