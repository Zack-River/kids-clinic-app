import { useState } from 'react';
import { search, useRead, useSend } from '../lib/api.ts';
import { useText } from '../lib/language.tsx';
import { doctorName } from '../lib/names.ts';
import type { ChildLine, Person, Visit } from '../lib/types.ts';
import { Button } from '../ui/basics.tsx';
import { DialogButton, Field, Form, Pick, useOptions } from '../ui/form.tsx';

/** Finds one child by name, phone or file number. */
export function ChildPicker({ onPick }: { onPick: (child: ChildLine) => void }) {
  const { t, age } = useText();
  const [text, setText] = useState('');
  const { data } = useRead<ChildLine[]>(
    text.trim().length > 1 ? `/children${search({ q: text.trim(), size: 6 })}` : null,
  );
  return (
    <div className="picker">
      <label htmlFor="pick-child">{t('child.find')}</label>
      <input
        id="pick-child"
        type="search"
        value={text}
        onChange={(event) => setText(event.target.value)}
        autoFocus
        autoComplete="off"
      />
      <ul>
        {data?.map((child) => (
          <li key={child.id}>
            <button type="button" onClick={() => onPick(child)}>
              <strong>{child.fullName}</strong>{' '}
              <span className="muted">
                {age(child.birthDate)} · {child.primaryGuardian?.guardian.phone}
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
}: {
  doctorId?: number;
  from?: '/doctors' | '/portal/doctors';
  max?: string;
}) {
  const { t, time, today } = useText();
  const { data: doctors = [] } = useRead<Person[]>(from === '/doctors' ? '/staff/doctors' : '/portal/doctors');
  const [doctor, setDoctor] = useState(doctorId ? String(doctorId) : '');
  const [day, setDay] = useState(today);
  const chosen = doctor || String(doctors[0]?.id ?? '');
  const times = useRead<string[]>(chosen && day ? `${from}/${chosen}/free-times?day=${day}` : null);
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
        hint={times.data?.length === 0 ? t('time.none') : undefined}
        options={(times.data ?? []).map((value) => ({ value, title: time(value) }))}
      />
    </>
  );
}

const types = ['ROUTINE', 'FOLLOW_UP', 'EMERGENCY', 'VACCINATION'];

/** Books a time, or takes a child who is already at the desk. */
export function BookButton({ child: known, walkIn }: { child?: ChildLine; walkIn?: boolean }) {
  const { t } = useText();
  const options = useOptions();
  const send = useSend();
  const { data: doctors = [] } = useRead<Person[]>('/staff/doctors');
  const [picked, setPicked] = useState<ChildLine | null>(null);
  const child = known ?? picked;
  return (
    <DialogButton title={t(walkIn ? 'walk-in' : 'book')} look={walkIn ? 'plain' : 'main'}>
      {(close) =>
        child ? (
          <Form<object>
            action={t(walkIn ? 'walk-in' : 'book')}
            submit={async (values) => {
              await send.mutateAsync({
                path: walkIn ? '/visits/walk-in' : '/visits',
                body: { ...values, childId: child.id },
              });
              setPicked(null);
              close();
            }}
            more={
              !known && (
                <Button look="quiet" onClick={() => setPicked(null)}>
                  {t('child.other')}
                </Button>
              )
            }
          >
            <p className="wide">
              <strong>{child.fullName}</strong>
            </p>
            {walkIn ? (
              <Pick
                label={t('doctor')}
                name="doctorId"
                isNumber
                options={doctors.map((one) => ({ value: one.id, title: doctorName(one) }))}
              />
            ) : (
              <TimeFields />
            )}
            <Pick label={t('visit.type')} name="type" options={options('type', types)} />
            <Field label={t('note')} name="note" wide />
          </Form>
        ) : (
          <ChildPicker onPick={setPicked} />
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
