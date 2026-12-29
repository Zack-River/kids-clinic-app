import { useRead } from '../lib/api.ts';
import { useText } from '../lib/language.tsx';
import type { GrowthChart as Chart } from '../lib/types.ts';
import { Card, Loaded, Table } from '../ui/basics.tsx';
import { GrowthChart } from '../ui/chart.tsx';
import { usePatient } from './patient.tsx';

export function PatientGrowth() {
  const { t, code, day, number } = useText();
  const growth = useRead<{ source: { name: string; url: string; note: string }; charts: Chart[] }>(
    `/patients/${usePatient().id}/growth`,
  );
  return (
    <Loaded from={growth}>
      {({ source, charts }) => {
        const rows = charts.flatMap(({ indicator, points }) =>
          points.map((point) => ({ ...point, id: `${indicator}${point.visitId}`, indicator })),
        );
        return (
          <>
            <Card title={t('growth')}>
              <div className="charts">
                {charts.map((chart) => (
                  <GrowthChart key={chart.indicator} chart={chart} />
                ))}
              </div>
              <p className="muted">
                {t('growth.note')}{' '}
                <a href={source.url} target="_blank" rel="noreferrer">
                  {source.name}
                </a>
                .{' '}
                <span lang="en" dir="ltr">
                  {source.note}
                </span>
              </p>
            </Card>
            <Card title={t('measurements')}>
              <Table
                label={t('measurements')}
                rows={rows}
                empty={t('none')}
                columns={[
                  { title: t('date'), show: (row) => day(row.on) },
                  { title: t('measurement'), phone: 'head', show: (row) => code('growth', row.indicator) },
                  { title: t('value'), show: (row) => number(row.value), isNumber: true },
                  {
                    title: t('growth.percentile'),
                    show: (row) => (row.percentile === null ? '–' : number(row.percentile, 1)),
                    isNumber: true,
                  },
                ]}
              />
            </Card>
          </>
        );
      }}
    </Loaded>
  );
}
