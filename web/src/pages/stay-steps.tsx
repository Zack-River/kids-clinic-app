import { useRead, useSend } from '../lib/api.ts';
import { useText } from '../lib/language.tsx';
import type { Named } from '../lib/lists.ts';
import { useCan } from '../lib/session.tsx';
import type { PatientLine, Person } from '../lib/types.ts';
import { Badge, type Tone } from '../ui/basics.tsx';
import { Area, DialogButton, Form, Pick, ReasonButton, useOptions } from '../ui/form.tsx';
import { BedPicker, RiskCheck, useRisks } from './bed-risk.tsx';
import type { Ward } from './beds.tsx';

export interface StayLine {
  id: number;
  kind: string;
  status: 'WAITING' | 'ADMITTED' | 'DISCHARGED' | 'CANCELLED';
  roomKind: string;
  priority: number;
  expectedFrom: string;
  expectedTo: string;
  admittedAt: string | null;
  endedAt: string | null;
  outcome: string | null;
  version: number;
  patient: PatientLine;
  department: Named;
  doctor: Person;
  stays: {
    id: number;
    status: 'RESERVED' | 'OCCUPIED' | 'ENDED' | 'CANCELLED';
    startsAt: string;
    endsAt: string;
    bed: { id: number; label: string; room: { id: number; name: string; departmentId: number } };
  }[];
}

const tones: Record<StayLine['status'], Tone> = {
  WAITING: 'warn',
  ADMITTED: 'info',
  DISCHARGED: 'good',
  CANCELLED: 'calm',
};
export function StayBadge({ status }: { status: StayLine['status'] }) {
  const { code } = useText();
  return <Badge tone={tones[status]}>{code('stay', status)}</Badge>;
}

function BedPick({ admissionId, first }: { admissionId: number; first?: number }) {
  const { t, named } = useText();
  const { data: wards = [] } = useRead<Ward[]>('/beds');
  const free = wards.flatMap((ward) =>
    ward.rooms.flatMap((room) =>
      room.beds
        .filter(({ now, state }) => !now && state === 'READY')
        .map((bed) => ({ value: bed.id, title: `${named(ward)} · ${room.name} · ${bed.label}` })),
    ),
  );
  const options = free.toSorted((one, two) => Number(two.value === first) - Number(one.value === first));
  return <BedPicker label={t('bed')} admissionId={admissionId} first={first} options={options} />;
}

/** The bed that was kept may have got a warning since. */
function KeptBed({ admissionId, bedId }: { admissionId: number; bedId: number }) {
  const { t } = useText();
  const { data: risks = [] } = useRisks({ admissionId });
  return (
    <>
      <p className="wide">{t('bed.kept')}</p>
      <RiskCheck risks={risks.filter((one) => one.bedId === bedId)} />
    </>
  );
}

/** The buttons for a stay in its present state. */
export function StaySteps({ stay, suggested }: { stay: StayLine; suggested?: number }) {
  const { t } = useText();
  const can = useCan();
  const options = useOptions();
  const send = useSend();
  const { status, version } = stay;
  const kept = stay.stays.find((one) => one.status === 'RESERVED');
  const go = (step: string, body: object) =>
    send.mutateAsync({ path: `/admissions/${stay.id}/${step}`, body: { ...body, version } });
  const withBed = (word: 'bed.reserve' | 'bed.admit' | 'bed.move', step: string, look: 'main' | 'plain') => (
    <DialogButton title={t(word)} look={look}>
      {(close) => (
        <Form<object>
          action={t(word)}
          submit={async (body) => {
            await go(step, body);
            close();
          }}
        >
          {step === 'admit' && kept ? (
            <KeptBed admissionId={stay.id} bedId={kept.bed.id} />
          ) : (
            <BedPick admissionId={stay.id} first={suggested} />
          )}
        </Form>
      )}
    </DialogButton>
  );
  return (
    <div className="row steps">
      {status === 'WAITING' && can('admit') && (
        <>
          {withBed('bed.admit', 'admit', 'main')}
          {!kept && withBed('bed.reserve', 'reserve', 'plain')}
          <ReasonButton title="bed.cancel" look="quiet" send={(body) => go('cancel', body)} />
        </>
      )}
      {status === 'ADMITTED' && can('admit') && withBed('bed.move', 'move', 'plain')}
      {status === 'ADMITTED' && can('discharge') && (
        <DialogButton title={t('stay.discharge')} look="main">
          {(close) => (
            <Form<object>
              action={t('stay.discharge')}
              submit={async (body) => {
                await go('discharge', body);
                close();
              }}
            >
              <Pick
                label={t('outcome')}
                name="outcome"
                options={options('outcome', ['HOME', 'TRANSFERRED', 'AGAINST_ADVICE', 'DIED'])}
              />
              <Area label={t('stay.summary')} name="summary" rows={6} />
            </Form>
          )}
        </DialogButton>
      )}
    </div>
  );
}
