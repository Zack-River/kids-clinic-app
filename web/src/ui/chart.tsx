import { useId } from 'react';
import { useText } from '../lib/language.tsx';
import type { GrowthChart as Data } from '../lib/types.ts';

const [width, height, left, bottom, top, right] = [440, 280, 40, 34, 12, 72];
const lines = ['p3', 'p15', 'p50', 'p85', 'p97'] as const;

/** Round steps for an axis: 1, 2 or 5 times a power of ten. */
function ticks(from: number, to: number, about = 6): number[] {
  const rough = (to - from) / about;
  const power = 10 ** Math.floor(Math.log10(rough));
  const step = [1, 2, 5, 10].map((one) => one * power).find((one) => one >= rough)!;
  const list = [];
  for (let value = Math.ceil(from / step) * step; value <= to + 1e-9; value += step)
    list.push(Number(value.toFixed(6)));
  return list;
}

/** The child's points over the reference curves. Time runs left to right in both languages, as on paper charts. */
export function GrowthChart({ chart }: { chart: Data }) {
  const { t, code, number, day } = useText();
  const id = useId();
  const latest = Math.max(365, ...chart.points.map(({ ageDays }) => ageDays)) * 1.25;
  const curves = chart.curves.filter(
    ({ ageDays }, index) => index === 0 || chart.curves[index - 1].ageDays <= latest || ageDays <= latest,
  );
  const values = [...curves.flatMap(({ p3, p97 }) => [p3, p97]), ...chart.points.map(({ value }) => value)];
  const [low, high] = [Math.min(...values) * 0.95, Math.max(...values) * 1.04];
  const [first, last] = [curves[0].ageDays, curves.at(-1)!.ageDays];
  const x = (age: number) => left + ((age - first) / (last - first)) * (width - left - right);
  const y = (value: number) => height - bottom - ((value - low) / (high - low)) * (height - bottom - top);
  const path = (points: [number, number][]) =>
    points.map(([age, value], index) => `${index ? 'L' : 'M'}${x(age).toFixed(1)} ${y(value).toFixed(1)}`).join('');
  const inYears = last > 1100;
  const unit = inYears ? 365.25 : 30.4375;
  const label = code('growth', chart.indicator);
  const newest = chart.points.at(-1);

  return (
    <figure className="chart" dir="ltr">
      <figcaption id={id} dir="auto">
        <strong>{label}</strong>
        {newest && newest.percentile !== null && (
          <span className="muted"> · {t('growth.place', { n: number(newest.percentile, 0) })}</span>
        )}
      </figcaption>
      <svg viewBox={`0 0 ${width} ${height}`} role="img" aria-labelledby={id}>
        {ticks(low, high).map((value) => (
          <g key={value}>
            <line className="grid" x1={left} x2={width - right} y1={y(value)} y2={y(value)} />
            <text x={left - 8} y={y(value) + 4} textAnchor="end">
              {number(value, 1)}
            </text>
          </g>
        ))}
        {ticks(first / unit, last / unit).map((age) => (
          <text key={age} x={x(age * unit)} y={height - 12} textAnchor="middle">
            {number(age, 1)}
          </text>
        ))}
        <text x={width - right} y={height - 12} textAnchor="start" dx="8">
          {t(inYears ? 'years' : 'months')}
        </text>
        {lines.map((line) => (
          <g key={line}>
            <path className={`curve ${line}`} d={path(curves.map((row) => [row.ageDays, row[line]]))} />
            <text x={width - right + 6} y={y(curves.at(-1)![line]) + 4}>
              {line.slice(1)}
            </text>
          </g>
        ))}
        {chart.points.length > 1 && (
          <path className="own" d={path(chart.points.map(({ ageDays, value }) => [ageDays, value]))} />
        )}
        {chart.points.map((point) => (
          <circle key={point.visitId} className="point" cx={x(point.ageDays)} cy={y(point.value)} r="5">
            <title>{`${day(point.on)}: ${number(point.value)}${point.percentile === null ? '' : ` (${number(point.percentile, 0)}%)`}`}</title>
          </circle>
        ))}
      </svg>
    </figure>
  );
}

/** Bars for each day. The table under it holds the same numbers for a screen reader. */
export function DayBars({
  days,
  title,
  colour = 'main',
}: {
  days: { day: string; value: number }[];
  title: string;
  colour?: 'main' | 'sun';
}) {
  const { day, number } = useText();
  const id = useId();
  const start = 72;
  const most = Math.max(1, ...days.map(({ value }) => value));
  // Room on the left for a day's income in the thousands, also in the larger letters of a phone.
  const step = (640 - start) / days.length;
  return (
    <figure className="chart" dir="ltr">
      <figcaption id={id} dir="auto">
        <strong>{title}</strong>
      </figcaption>
      <svg viewBox="0 0 640 180" role="img" aria-labelledby={id}>
        {ticks(0, most, 3).map((value) => (
          <g key={value}>
            <line
              className="grid"
              x1={start}
              x2="640"
              y1={150 - (value / most) * 135}
              y2={150 - (value / most) * 135}
            />
            <text x={start - 6} y={154 - (value / most) * 135} textAnchor="end">
              {number(value, 1)}
            </text>
          </g>
        ))}
        {days.map((one, index) => (
          <rect
            key={one.day}
            className={`bar ${colour}`}
            x={start + index * step + step * 0.15}
            width={step * 0.7}
            y={150 - (one.value / most) * 135}
            height={(one.value / most) * 135}
            rx="2"
          >
            <title>{`${day(one.day)}: ${number(one.value)}`}</title>
          </rect>
        ))}
        <text x={start} y="172">
          {day(days[0].day)}
        </text>
        <text x="640" y="172" textAnchor="end">
          {day(days.at(-1)!.day)}
        </text>
      </svg>
    </figure>
  );
}
