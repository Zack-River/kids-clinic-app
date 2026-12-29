import { useState } from 'react';
import { Link } from 'react-router';
import { search, useRead } from '../lib/api.ts';
import { useText } from '../lib/language.tsx';
import type { StockLine, VisitStatus } from '../lib/types.ts';
import { Card, Loaded, Notice, Page } from '../ui/basics.tsx';
import { DayBars } from '../ui/chart.tsx';
import { Giraffe } from '../ui/giraffe.tsx';

interface Board {
  today: Partial<Record<VisitStatus, number>>;
  incomeToday: number;
  requests: number;
  from: string;
  to: string;
  seen: number;
  missed: number;
  cancelled: number;
  missedRate: number | null;
  averageWait: number | null;
  days: { day: string; seen: number; missed: number }[];
}

export const Numbers = ({ items }: { items: { title: string; value: string }[] }) => (
  <dl className="numbers">
    {items.map(({ title, value }) => (
      <div key={title}>
        <dt>{title}</dt>
        <dd>{value}</dd>
      </div>
    ))}
  </dl>
);

export function DashboardPage() {
  const { t, day, number, today } = useText();
  const [range, setRange] = useState<{ from?: string; to?: string }>({});
  const board = useRead<Board>(`/reports/dashboard${search(range)}`, 60_000);
  const { data: stock = [] } = useRead<StockLine[]>('/stock');
  const { data: system } = useRead<{ backup: { state: string; last: string | null } }>('/reports/system');
  const low = stock.filter((line) => line.low);
  return (
    <Page title={t('nav.dashboard')} note={day(today())} actions={<Giraffe />}>
      {system?.backup.state === 'late' && (
        <Notice tone="bad">
          {t('backup.late')} {system.backup.last ? day(system.backup.last) : t('never')}
        </Notice>
      )}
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
                  {t('stock.low')}: {low.map(({ name, usable }) => `${name} (${usable})`).join('، ')}{' '}
                  <Link to="/vaccines/stock">{t('stock')}</Link>
                </Notice>
              )}
            </Card>
            <Card
              title={t('period')}
              actions={
                <div className="filters">
                  <label>
                    {t('from')}
                    <input
                      type="date"
                      value={data.from}
                      max={data.to}
                      onChange={(event) => setRange({ ...range, from: event.target.value })}
                    />
                  </label>
                  <label>
                    {t('to')}
                    <input
                      type="date"
                      value={data.to}
                      min={data.from}
                      onChange={(event) => setRange({ ...range, to: event.target.value })}
                    />
                  </label>
                </div>
              }
            >
              <Numbers
                items={[
                  { title: t('visits.seen'), value: number(data.seen) },
                  {
                    title: t('visits.missed'),
                    value: data.missedRate === null ? '–' : `${number(data.missed)} (${number(data.missedRate, 1)}%)`,
                  },
                  { title: t('visits.cancelled'), value: number(data.cancelled) },
                  {
                    title: t('wait.average'),
                    value: data.averageWait === null ? '–' : t('minutes', { n: number(data.averageWait, 0) }),
                  },
                ]}
              />
              <DayBars title={t('visits.by-day')} days={data.days.map((one) => ({ day: one.day, value: one.seen }))} />
            </Card>
          </>
        )}
      </Loaded>
    </Page>
  );
}
