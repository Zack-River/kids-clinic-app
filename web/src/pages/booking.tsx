import { useState } from 'react';
import { search, useRead, useSend } from '../lib/api.ts';
import { useText } from '../lib/language.tsx';
import { doctorName } from '../lib/names.ts';
import type { PatientLine, Person, Visit } from '../lib/types.ts';
import { Button } from '../ui/basics.tsx';
import { DialogButton, Field, Form, Pick, useOptions } from '../ui/form.tsx';

/** Finds one patient by name, phone or file number. */
export function PatientPicker({ onPick }: { onPick: (patient: PatientLine) => void }) {
  const { t, age } = useText();
  const [text, setText] = useState('');
  const { data } = useRead<PatientLine[]>(
    text.trim().length > 1 ? `/patients${search({ q: text.trim(), size: 6 })}` : null,
  );
  return (
    <div className="picker">
      <label htmlFor="pick-patient">{t('patient.find')}</label>
      <input
        id="pick-patient"
        type="search"
        value={text}
        onChange={(event) => setText(event.target.value)}
        autoFocus
        autoComplete="off"
      />
      <ul>
        {data?.map((patient) => (
          <li key={patient.id}>
            <button type="button" onClick={() => onPick(patient)}>
              <strong>{patient.fullName}</strong>{' '}
              <span className="muted">
                {age(patient.birthDate)} · {patient.primaryGuardian?.guardian.phone}
              </span>
            </button>
          </li>
        ))}
        {data?.length === 0 && <li className="muted">{t('none.found')}</li>}
      </ul>
    </div>
  );
}

/** A doctor, a day and one of the times still free. */
export function TimeFields({
  doctorId,
  from = '/doctors',
  max,
  advises,
}: {
  doctorId?: number;
  from?: '/doctors' | '/portal/doctors';
  max?: string;
  /** Shows staff the times that suit everyone best, and lets them add a patient beside a taken one. */
  advises?: boolean;
}) {
  const { t, time, number, today } = useText();
  const { data: doctors = [] } = useRead<Person[]>(from === '/doctors' ? '/staff/doctors' : '/portal/doctors');
  const [doctor, setDoctor] = useState(doctorId ? String(doctorId) : '');
  const [day, setDay] = useState(today);
  const chosen = doctor || String(doctors[0]?.id ?? '');
  const free = useRead<string[]>(chosen && day ? `${from}/${chosen}/free-times?day=${day}` : null);
  const { data: advice } = useRead<Advice>(
    advises && chosen && day ? `/day/fits${search({ doctorId: chosen, day })}` : null,
  );
  const [startsAt, setStartsAt] = useState('');
  const [isExtra, setExtra] = useState(false);
  const taken = advice?.times.filter((one) => one.isTaken) ?? [];
  const best = advice?.times.filter((one) => free.data?.includes(one.startsAt)).slice(0, 3) ?? [];
  const cost = ({ addedWait, ownWait }: Fit) => t('fits.cost', { own: number(ownWait), others: number(addedWait) });
  const options = isExtra
    ? taken.map((one) => ({ value: one.startsAt, title: `${time(one.startsAt)} · ${cost(one)}` }))
    : (free.data ?? []).map((value) => ({ value, title: time(value) }));
  return (
    <>
      <Pick
        label={t('doctor')}
        name="doctorId"
        isNumber
        value={chosen}
        onChange={setDoctor}
        options={doctors.map((one) => ({ value: one.id, title: doctorName(one) }))}
      />
      <Field
        label={t('date')}
        name=""
        type="date"
        value={day}
        min={today()}
        max={max}
        onChange={(event) => setDay(event.target.value)}
      />
      <Pick
        label={t('time')}
        name="startsAt"
        hint={free.data && !options.length ? t('time.none') : undefined}
        value={options.some(({ value }) => value === startsAt) ? startsAt : options[0]?.value}
        onChange={setStartsAt}
        options={options}
      />
      {!isExtra && best.length > 0 && (
        <div className="wide best">
          <p>{t('fits.best')}</p>
          <div className="row">
            {best.map((one) => (
              <Button key={one.startsAt} onClick={() => setStartsAt(one.startsAt)}>
                {time(one.startsAt)}
                <small>{cost(one)}</small>
              </Button>
            ))}
          </div>
        </div>
      )}
      {advises && taken.length > 0 && (
        <label className="check wide">
          <input type="checkbox" name="isExtra" checked={isExtra} onChange={({ target }) => setExtra(target.checked)} />
          <span>{t('extra')}</span>
        </label>
      )}
    </>
  );
}

interface Fit {
  startsAt: string;
  isTaken: boolean;
  /** Minutes the new patient waits, and minutes all the others wait longer together. */
  ownWait: number;
  addedWait: number;
}
interface Advice {
  times: Fit[];
  now: Fit | null;
}

/** The doctor for a patient at the desk, with the wait to tell the family. */
function DoctorNow({ doctors }: { doctors: Person[] }) {
  const { t, number, today } = useText();
  const [doctor, setDoctor] = useState('');
  const chosen = doctor || String(doctors[0]?.id ?? '');
  const { data } = useRead<Advice>(chosen ? `/day/fits${search({ doctorId: chosen, day: today() })}` : null);
  return (
    <Pick
      label={t('doctor')}
      name="doctorId"
      isNumber
      value={chosen}
      onChange={setDoctor}
      hint={data?.now ? t('walk-in.wait', { time: t('minutes', { n: number(data.now.ownWait) }) }) : undefined}
      options={doctors.map((one) => ({ value: one.id, title: doctorName(one) }))}
    />
  );
}

const types = ['ROUTINE', 'FOLLOW_UP', 'EMERGENCY', 'VACCINATION'];

/** Books a time, or takes a patient who is already at the desk. */
export function BookButton({ patient: known, walkIn }: { patient?: PatientLine; walkIn?: boolean }) {
  const { t } = useText();
  const options = useOptions();
  const send = useSend();
  const { data: doctors = [] } = useRead<Person[]>('/staff/doctors');
  const [picked, setPicked] = useState<PatientLine | null>(null);
  const patient = known ?? picked;
  return (
    <DialogButton title={t(walkIn ? 'walk-in' : 'book')} look={walkIn ? 'plain' : 'main'}>
      {(close) =>
        patient ? (
          <Form<object>
            action={t(walkIn ? 'walk-in' : 'book')}
            submit={async (values) => {
              await send.mutateAsync({
                path: walkIn ? '/visits/walk-in' : '/visits',
                body: { ...values, patientId: patient.id },
              });
              setPicked(null);
              close();
            }}
            more={
              !known && (
                <Button look="quiet" onClick={() => setPicked(null)}>
                  {t('patient.other')}
                </Button>
              )
            }
          >
            <p className="wide">
              <strong>{patient.fullName}</strong>
            </p>
            {walkIn ? <DoctorNow doctors={doctors} /> : <TimeFields advises />}
            <Pick label={t('visit.type')} name="type" options={options('type', types)} />
            <Field label={t('note')} name="note" wide />
          </Form>
        ) : (
          <PatientPicker onPick={setPicked} />
        )
      }
    </DialogButton>
  );
}

export function MoveButton({ visit }: { visit: Visit }) {
  const { t } = useText();
  const send = useSend();
  return (
    <DialogButton title={t('move')}>
      {(close) => (
        <Form<object>
          action={t('move')}
          submit={async (values) => {
            await send.mutateAsync({ path: `/visits/${visit.id}/move`, body: { ...values, version: visit.version } });
            close();
          }}
        >
          <TimeFields doctorId={visit.doctor.id} />
        </Form>
      )}
    </DialogButton>
  );
}
