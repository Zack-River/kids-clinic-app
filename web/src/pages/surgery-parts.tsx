import { useState } from 'react';
import { useRead, useSend } from '../lib/api.ts';
import { useText } from '../lib/language.tsx';
import { type Named, useList } from '../lib/lists.ts';
import { doctorName } from '../lib/names.ts';
import type { PatientLine, Person } from '../lib/types.ts';
import { Badge, type Tone } from '../ui/basics.tsx';
import { Area, DialogButton, Field, Form, Pick, useOptions } from '../ui/form.tsx';
import { PatientPicker } from './booking.tsx';

export type SurgeryStatus = 'REQUESTED' | 'SCHEDULED' | 'IN_THEATRE' | 'RECOVERY' | 'COMPLETED' | 'CANCELLED';
export interface SurgeryLine {
  id: number;
  side: string;
  urgency: string;
  status: SurgeryStatus;
  wantedBy: string;
  minutes: number;
  startsAt: string | null;
  endsAt: string | null;
  enteredAt: string | null;
  leftAt: string | null;
  completedAt: string | null;
  cancelReason: string | null;
  version: number;
  admissionId: number | null;
  patient: PatientLine;
  procedure: Named;
  surgeon: Person;
  theatre: { id: number; name: string } | null;
}

const tones: Record<SurgeryStatus, Tone> = {
  REQUESTED: 'warn',
  SCHEDULED: 'info',
  IN_THEATRE: 'bad',
  RECOVERY: 'warn',
  COMPLETED: 'good',
  CANCELLED: 'calm',
};
export function SurgeryBadge({ status }: { status: SurgeryStatus }) {
  const { code } = useText();
  return <Badge tone={tones[status]}>{code('surgery', status)}</Badge>;
}

/** The procedure, with its side when it has one. */
export function useProcedure() {
  const { named, code } = useText();
  return ({ procedure, side }: Only<SurgeryLine, 'procedure' | 'side'>) =>
    side === 'NONE' ? named(procedure) : `${named(procedure)} (${code('side', side)})`;
}
type Only<T, K extends keyof T> = { [P in K]: T[P] };

export function AskSurgery({ patient: known, admissionId }: { patient?: PatientLine; admissionId?: number }) {
  const { t } = useText();
  const [picked, setPicked] = useState<PatientLine | null>(null);
  const patient = known ?? picked;
  return (
    <DialogButton title={t('surgery.ask')} look={known ? 'plain' : 'main'}>
      {(close) =>
        patient ? (
          <AskForm patient={patient} admissionId={admissionId} onDone={() => (setPicked(null), close())} />
        ) : (
          <PatientPicker onPick={setPicked} />
        )
      }
    </DialogButton>
  );
}

function AskForm({ patient, admissionId, onDone }: { patient: PatientLine; admissionId?: number; onDone: () => void }) {
  const { t, named, today } = useText();
  const options = useOptions();
  const send = useSend();
  const { data: procedures = [] } = useList('procedures');
  const { data: doctors = [] } = useRead<Person[]>('/staff/doctors');
  const [chosen, setChosen] = useState('');
  const open = procedures.filter(({ isActive }) => isActive);
  const id = chosen || String(open[0]?.id ?? '');
  const procedure = open.find((one) => String(one.id) === id);
  return (
    <Form<object>
      action={t('surgery.ask')}
      submit={async (body) => {
        await send.mutateAsync({ path: '/surgeries', body: { ...body, patientId: patient.id, admissionId } });
        onDone();
      }}
    >
      <p className="wide">
        <strong>{patient.fullName}</strong>
      </p>
      <Pick
        label={t('procedure')}
        name="procedureId"
        isNumber
        value={id}
        onChange={setChosen}
        options={open.map((one) => ({ value: one.id, title: named(one) }))}
      />
      {procedure?.hasSide && (
        <Pick label={t('side')} name="side" options={options('side', ['LEFT', 'RIGHT', 'BOTH'])} />
      )}
      <Pick
        label={t('surgeon')}
        name="surgeonId"
        isNumber
        options={doctors.map((one) => ({ value: one.id, title: doctorName(one) }))}
      />
      <Pick label={t('urgency')} name="urgency" options={options('urgency', ['PLANNED', 'URGENT', 'EMERGENCY'])} />
      <Field label={t('surgery.wanted-by')} name="wantedBy" type="date" min={today()} defaultValue={today()} />
      <Field
        key={id}
        label={t('surgery.minutes')}
        name="minutes"
        type="number"
        inputMode="numeric"
        defaultValue={procedure?.minutes}
      />
      <Area label={t('note')} name="note" rows={2} />
    </Form>
  );
}
