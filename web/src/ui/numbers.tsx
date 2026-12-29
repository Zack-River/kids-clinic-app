import { useText } from '../lib/language.tsx';

export interface Tile {
  title: string;
  value: string;
  /** The same number now and in the period before. */
  compare?: { now: number | null; before: number | null };
}

/** Large numbers side by side. */
export function Numbers({ items }: { items: Tile[] }) {
  const { t, number } = useText();
  const change = ({ now, before }: NonNullable<Tile['compare']>) => {
    if (now === null || !before) return null;
    const percent = Math.round(((now - before) / Math.abs(before)) * 100);
    if (percent === 0) return t('change.same');
    // A jump from almost nothing says little in percent.
    if (percent > 300) return t('change.from', { p: number(before) });
    return t(percent > 0 ? 'change.more' : 'change.less', { p: number(Math.abs(percent)) });
  };
  return (
    <dl className="numbers">
      {items.map(({ title, value, compare }) => {
        const text = compare && change(compare);
        return (
          <div key={title}>
            <dt>{title}</dt>
            <dd>{value}</dd>
            {text && <dd className="change">{text}</dd>}
          </div>
        );
      })}
    </dl>
  );
}
