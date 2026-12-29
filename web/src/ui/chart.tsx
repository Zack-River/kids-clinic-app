import { useId, useLayoutEffect, useRef, useState } from 'react';
import { useText } from '../lib/language.tsx';
import type { GrowthChart as Data } from '../lib/types.ts';

const [height, left, bottom, top, right] = [280, 40, 34, 12, 72];
const lines = ['p3', 'p15', 'p50', 'p85', 'p97'] as const;

/** Draws a chart in the pixels it really has, so its letters are as large on a phone as on a desk. */
function useWidth() {
  const box = useRef<HTMLElement>(null);
  const [width, setWidth] = useState(440);
  useLayoutEffect(() => {
    const element = box.current!;
    const measure = () => setWidth(Math.max(200, Math.round(element.clientWidth)));
    measure();
    const watcher = new ResizeObserver(measure);
    watcher.observe(element);
    return () => watcher.disconnect();
  }, []);
  return [box, width] as const;
}

/** Moves labels apart that would stand on each other. Goes from the lowest on the page upwards. */
function apart(places: number[], gap = 15): number[] {
  const moved: number[] = [];
  for (const place of places) moved.push(Math.min(place, (moved.at(-1) ?? Infinity) - gap));
  return moved;
}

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

/** The patient's points over the reference curves. Time runs left to right in both languages, as on paper charts. */
export function GrowthChart({ chart }: { chart: Data }) {
  const { t, code, number, day } = useText();
  const id = useId();
  const [box, width] = useWidth();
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
  const names = apart(lines.map((line) => y(curves.at(-1)![line]) + 4));

  return (
    <figure ref={box} className="chart" dir="ltr">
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
        {ticks(first / unit, last / unit, (width - left - right) / 50).map((age) => (
          <text key={age} x={x(age * unit)} y={height - 12} textAnchor="middle">
            {number(age, 1)}
          </text>
        ))}
        <text x={width - right} y={height - 12} textAnchor="start" dx="8">
          {t(inYears ? 'years' : 'months')}
        </text>
        {lines.map((line, index) => (
          <g key={line}>
            <path className={`curve ${line}`} d={path(curves.map((row) => [row.ageDays, row[line]]))} />
            <text x={width - right + 6} y={names[index]}>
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

/** Keeps an Arabic date in its own order inside a chart that runs left to right. */
const apartFrom = (text: string) => `\u2068${text}\u2069`;

/** Bars for each day, or for anything else that has a name. A table or a tile near it holds the numbers. */
export function Bars({
  bars,
  title,
  colour = 'main',
  names = 'ends',
}: {
  bars: { name: string; value: number }[];
  title: string;
  colour?: 'main' | 'sun';
  /** Names under every bar, or only under the first and the last. */
  names?: 'all' | 'ends';
}) {
  const { number } = useText();
  const id = useId();
  const [box, width] = useWidth();
  const most = Math.max(1, ...bars.map(({ value }) => value));
  const levels = ticks(0, most, 3);
  const start = 14 + 8 * Math.max(...levels.map((value) => number(value, 1).length));
  const longest = 6.2 * Math.max(...bars.map(({ name }) => name.length));
  // A name wider than its bar needs room after the last one.
  const end = names === 'all' ? Math.max(0, (longest - (width - start) / bars.length) / 2 + 2) : 0;
  const step = (width - start - end) / bars.length;
  const y = (value: number) => 150 - (value / most) * 135;
  // On a narrow screen every second or third name, so they never touch.
  const every = Math.ceil(longest / step);
  return (
    <figure ref={box} className="chart" dir="ltr">
      <figcaption id={id} dir="auto">
        <strong>{title}</strong>
      </figcaption>
      <svg viewBox={`0 0 ${width} 180`} role="img" aria-labelledby={id}>
        {levels.map((value) => (
          <g key={value}>
            <line className="grid" x1={start} x2={width} y1={y(value)} y2={y(value)} />
            <text x={start - 6} y={y(value) + 4} textAnchor="end">
              {number(value, 1)}
            </text>
          </g>
        ))}
        {bars.map(({ name, value }, index) => (
          <rect
            key={name}
            className={`bar ${colour}`}
            x={start + index * step + step * 0.15}
            width={step * 0.7}
            y={y(value)}
            height={150 - y(value)}
            rx="2"
          >
            <title>{`${name}: ${number(value)}`}</title>
          </rect>
        ))}
        {names === 'all' ? (
          bars.map(
            ({ name }, index) =>
              index % every === 0 && (
                <text key={name} x={start + (index + 0.5) * step} y="172" textAnchor="middle">
                  {name}
                </text>
              ),
          )
        ) : (
          <>
            <text x={start} y="172">
              {apartFrom(bars[0].name)}
            </text>
            <text x={width} y="172" textAnchor="end">
              {bars.length > 1 && apartFrom(bars.at(-1)!.name)}
            </text>
          </>
        )}
      </svg>
    </figure>
  );
}
