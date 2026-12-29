import { useState } from 'react';
import { type ApiError, useSend } from '../lib/api.ts';
import { useText } from '../lib/language.tsx';
import { useCan } from '../lib/session.tsx';
import type { Visit, VisitStatus } from '../lib/types.ts';
import type { Word } from '../lib/words.ts';
import { Button, Failure } from '../ui/basics.tsx';
import { ReasonButton } from '../ui/form.tsx';
import { MoveButton } from './booking.tsx';

/** The buttons a person may press for a visit, in its present state. */
export function VisitSteps({ visit }: { visit: Visit }) {
  const { t, isPast } = useText();
  const can = useCan();
  const send = useSend();
  const [error, setError] = useState<ApiError | null>(null);
  const { status } = visit;
  const path = `/visits/${visit.id}/step`;
  const go = (to: VisitStatus, reason?: string) =>
    send.mutateAsync({ path, body: { to, reason, version: visit.version } });
  const step = (word: Word, to: VisitStatus, look: 'main' | 'plain' | 'quiet' = 'main') => (
    <Button
      key={to}
      look={look}
      busy={send.isPending}
      onClick={() => {
        setError(null);
        go(to).catch(setError);
      }}
    >
      {t(word)}
    </Button>
  );
  const [desk, call] = [can('visit.write'), can('visit.write') || can('visit.call')];
  const has = (...states: VisitStatus[]) => states.includes(status);

  return (
    <div className="row steps">
      {has('REQUESTED') && desk && step('step.confirm', 'SCHEDULED')}
      {has('SCHEDULED', 'NO_SHOW') && call && step('step.arrived', 'CHECKED_IN')}
      {has('CHECKED_IN') && call && step('step.call', 'WITH_DOCTOR')}
      {has('WITH_DOCTOR') && call && step('step.finish', 'COMPLETED')}
      {has('WITH_DOCTOR') && call && step('step.back', 'CHECKED_IN', 'quiet')}
      {has('SCHEDULED') && desk && isPast(visit.startsAt) && step('step.missed', 'NO_SHOW', 'plain')}
      {has('REQUESTED', 'SCHEDULED') && desk && <MoveButton visit={visit} />}
      {has('REQUESTED', 'SCHEDULED', 'CHECKED_IN') && desk && (
        <ReasonButton
          title={status === 'REQUESTED' ? 'step.refuse' : 'step.cancel'}
          look="quiet"
          send={({ reason }) => go('CANCELLED', reason)}
        />
      )}
      {error && <Failure error={error} />}
    </div>
  );
}
