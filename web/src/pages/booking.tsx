import { type ReactNode, useState } from 'react';
import { search, useRead, useSend } from '../lib/api.ts';
import { useText } from '../lib/language.tsx';
import { type Service, useList } from '../lib/lists.ts';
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
  department,
  service,
}: {
  doctorId?: number;
  from?: '/doctors' | '/portal/doctors';
  max?: string;
  /** Shows staff the times that suit everyone best, and lets them add a patient beside a taken one. */
  advises?: boolean;
  /** Only the doctors of this department. */
  department?: number;
  /** Its length decides which times are long enough. */
  service?: number;
}) {
  const { t, time, number, today } = useText();
  const { data: all = [] } = useRead<Person[]>(from === '/doctors' ? '/staff/doctors' : '/portal/doctors');
  const doctors = all.filter((one) => !department || one.department?.id === department);
  const [doctor, setDoctor] = useState(doctorId ? String(doctorId) : '');
  const [day, setDay] = useState(today);
  const chosen = doctors.some((one) => String(one.id) === doctor) ? doctor : String(doctors[0]?.id ?? '');
  const free = useRead<string[]>(
    chosen && day ? `${from}/${chosen}/free-times${search({ day, serviceId: service })}` : null,
  );
  const { data: advice } = useRead<Advice>(
    advises && chosen && day ? `/day/fits${search({ doctorId: chosen, day, serviceId: service })}` : null,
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
function DoctorNow({ department }: { department?: number }) {
  const { t, number, today } = useText();
  const { data: all = [] } = useRead<Person[]>('/staff/doctors');
  const doctors = all.filter((one) => !department || one.department?.id === department);
  const [doctor, setDoctor] = useState('');
  const chosen = doctors.some((one) => String(one.id) === doctor) ? doctor : String(doctors[0]?.id ?? '');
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

/** The department and the service. A place that has none of them sees nothing here. */
export function CareFields({ children }: { children: (department?: number, service?: Service) => ReactNode }) {
  const { t, named } = useText();
  const { data: departments = [] } = useList('departments');
  const { data: services = [] } = useList('services');
  const { data: doctors = [] } = useRead<Person[]>('/staff/doctors');
  const [department, setDepartment] = useState('');
  const [service, setService] = useState('');
  // Only a department with a doctor can take a visit.
  const open = departments.filter(({ id, isActive }) => isActive && doctors.some((one) => one.department?.id === id));
  const offered = services.filter(
    (one) => one.isActive && (!department || one.departmentId === null || String(one.departmentId) === department),
  );
  const chosen = offered.find(({ id }) => String(id) === service);
  return (
    <>
      {open.length > 1 && (
        <Pick
          label={t('department')}
          name="departmentId"
          isNumber
          empty={t('all')}
          value={department}
          onChange={setDepartment}
          options={open.map((one) => ({ value: one.id, title: named(one) }))}
        />
      )}
      {offered.length > 0 && (
        <Pick
          label={t('service')}
          name="serviceId"
          isNumber
          empty={t('service.none')}
          value={chosen ? service : ''}
          onChange={setService}
          options={offered.map((one) => ({ value: one.id, title: named(one) }))}
        />
      )}
      {children(department ? Number(department) : undefined, chosen)}
    </>
  );
}

const types = ['ROUTINE', 'FOLLOW_UP', 'EMERGENCY', 'VACCINATION'];

/** Books a time, or takes a patient who is already at the desk. */
export function BookButton({ patient: known, walkIn }: { patient?: PatientLine; walkIn?: boolean }) {
  const { t, uses } = useText();
  const options = useOptions();
  const send = useSend();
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
            <CareFields>
              {(department, service) =>
                walkIn ? (
                  <DoctorNow department={department} />
                ) : (
                  <TimeFields advises department={department} service={service?.id} />
                )
              }
            </CareFields>
            <Pick
              label={t('visit.type')}
              name="type"
              options={options(
                'type',
                types.filter((one) => one !== 'VACCINATION' || uses('vaccines')),
              )}
            />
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
          <TimeFields doctorId={visit.doctor.id} service={visit.service?.id} />
        </Form>
      )}
    </DialogButton>
  );
}
