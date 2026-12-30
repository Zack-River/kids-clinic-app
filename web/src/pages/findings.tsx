import { useText } from '../lib/language.tsx';
import type { Finding } from '../lib/types.ts';
import { Notice } from '../ui/basics.tsx';

/** What the check of allergies, doses and other medicines says about one medicine. */
export function Findings({ rows }: { rows: Finding[] }) {
  const { t, code, day, named, number } = useText();
  if (!rows.length) return null;
  return (
    <div className="wide" aria-live="polite">
      {rows.map((one) => (
        <Notice
          key={[one.code, one.ingredient, one.other, one.until].join()}
          tone={one.level === 'stop' ? 'bad' : one.level === 'warn' ? 'warn' : 'info'}
        >
          <strong>{code('finding', one.code)}</strong> <bdi>{one.ingredient}</bdi>
          {one.other && (
            <>
              {' + '}
              <bdi>{one.other}</bdi>
            </>
          )}
          {one.until && ` · ${t('finding.until', { day: day(one.until) })}`}
          {one.risk && ` · ${named({ nameAr: one.risk.ar, nameEn: one.risk.en })}`}
          {one.value !== undefined && one.limit !== undefined && (
            <>
              {' '}
              ·{' '}
              {t(one.code === 'over_daily_limit' ? 'finding.day' : 'finding.kg', {
                value: number(one.value),
                limit: number(one.limit),
              })}
            </>
          )}
          {one.source && (
            <span className="muted">
              {' '}
              · <bdi>{one.source}</bdi>
            </span>
          )}
        </Notice>
      ))}
    </div>
  );
}
