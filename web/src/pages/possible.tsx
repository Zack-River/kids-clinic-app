import { useState } from 'react';
import { ApiError, call } from '../lib/api.ts';
import { useText } from '../lib/language.tsx';
import type { Named } from '../lib/lists.ts';
import { Badge, Button, Failure, Notice } from '../ui/basics.tsx';

type Sign = Omit<Named, 'id'> & { id: string };
interface Answer {
  found: Sign[];
  absent: Sign[];
  dangers: Sign[];
  isHotBaby: boolean;
  possible: (Omit<Named, 'id'> & { key: string; code: string | null; chance: number; seen: number; because: Sign[] })[];
  learnedFrom: number;
  trial: { notes: number; first: number; inThree: number; always: number } | null;
}

/**
 * Common illnesses that fit the symptoms in the note. It answers only when asked, so the doctor thinks
 * first, and it writes a diagnosis only when the doctor presses one.
 */
export function Possible({ visitId, line }: { visitId: number; line: number }) {
  const { t, named, number, comma } = useText();
  const [answer, setAnswer] = useState<Answer | null>(null);
  const [error, setError] = useState<ApiError | null>(null);
  const [busy, setBusy] = useState(false);
  const field = (from: HTMLElement, name: string) =>
    from.closest('form')!.elements.namedItem(name) as HTMLInputElement | HTMLTextAreaElement;
  const list = (signs: Sign[]) => signs.map((one) => named(one as unknown as Named)).join(comma);

  async function ask(from: HTMLElement) {
    const symptoms = field(from, 'symptoms').value.trim();
    setError(null);
    setAnswer(null);
    if (!symptoms) return field(from, 'symptoms').focus();
    setBusy(true);
    try {
      setAnswer(await call<Answer>('POST', `/visits/${visitId}/possible-illnesses`, { symptoms }));
    } catch (problem) {
      if (!(problem instanceof ApiError)) throw problem;
      setError(problem);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="wide possible" role="group" aria-label={t('possible')}>
      <Button look="quiet" busy={busy} onClick={(event) => void ask(event.currentTarget)}>
        {t('possible.ask')}
      </Button>
      <div aria-live="polite">
        {error && <Failure error={error} />}
        {answer && (
          <>
            {(answer.dangers.length > 0 || answer.isHotBaby) && (
              <Notice tone="bad">
                <strong>{t('possible.danger')}</strong>{' '}
                {answer.dangers.length > 0 ? list(answer.dangers) : t('possible.hot-baby')}
              </Notice>
            )}
            <p className="muted">
              {answer.found.length ? `${t('possible.read')}: ${list(answer.found)}` : t('possible.nothing')}
              {answer.absent.length > 0 && ` · ${t('possible.absent')}: ${list(answer.absent)}`}
            </p>
            {answer.possible.length > 0 && (
              <ul>
                {answer.possible.map((one) => (
                  <li key={one.key}>
                    <Badge tone={one.chance >= 0.5 ? 'good' : 'calm'}>
                      {/* Words in a note never make an illness certain. */}
                      {one.chance > 0.95 ? `> ${number(95)}%` : `${number(one.chance * 100, 0)}%`}
                    </Badge>
                    <span>
                      <strong>{named(one as unknown as Named)}</strong>
                      <small>
                        {one.because.length > 0 && `${list(one.because)} · `}
                        {t('possible.seen', { count: number(one.seen) })}
                      </small>
                    </span>
                    <Button
                      look="quiet"
                      aria-label={t('possible.use-name', { name: named(one as unknown as Named) })}
                      onClick={(event) => {
                        field(event.currentTarget, `diagnoses.${line}.label`).value = named(one as unknown as Named);
                        field(event.currentTarget, `diagnoses.${line}.icdCode`).value = one.code ?? '';
                      }}
                    >
                      {t('possible.use')}
                    </Button>
                  </li>
                ))}
              </ul>
            )}
            {answer.found.length > 0 && !answer.possible.length && !answer.dangers.length && !answer.isHotBaby && (
              <p>{t('possible.unclear')}</p>
            )}
            <p className="hint">
              {t('possible.note', { count: number(answer.learnedFrom) })}
              {answer.trial &&
                ` ${t('possible.trial', {
                  count: number(answer.trial.notes),
                  three: number(answer.trial.inThree * 100, 0),
                  always: number(answer.trial.always * 100, 0),
                })}`}
            </p>
          </>
        )}
      </div>
    </div>
  );
}
