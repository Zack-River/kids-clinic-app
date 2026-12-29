import { useDeferredValue, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { ApiError, search, useRead, useSend } from '../lib/api.ts';
import { useText } from '../lib/language.tsx';
import { useCan } from '../lib/session.tsx';
import type { Clinic, PatientLine } from '../lib/types.ts';
import { Button, Card, Loaded, Notice, Page, Table } from '../ui/basics.tsx';
import { PersonLine } from '../ui/face.tsx';
import { DialogButton, Field, Form, Pick, useOptions } from '../ui/form.tsx';

export const relationships = [
  'MOTHER',
  'FATHER',
  'GRANDPARENT',
  'SPOUSE',
  'SIBLING',
  'SON_OR_DAUGHTER',
  'SELF',
  'OTHER',
];
export const bloodTypes = ['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'].map((value) => ({ value, title: value }));

export function PatientsPage() {
  const { t, age, code } = useText();
  const can = useCan();
  const [text, setText] = useState('');
  const [archived, setArchived] = useState(false);
  const q = useDeferredValue(text.trim());
  const [pages, setPages] = useState<number[]>([]);
  const before = pages.at(-1);
  const patients = useRead<PatientLine[]>(`/patients${search({ q, archived: archived ? 'true' : undefined, before })}`);
  return (
    <Page title={t('nav.patients')} actions={can('family.write') && <NewPatient />}>
      <Card>
        <div className="filters">
          <label className="grow">
            {t('patient.find')}
            <input
              type="search"
              value={text}
              onChange={(event) => {
                setText(event.target.value);
                setPages([]);
              }}
            />
          </label>
          <label className="check">
            <input
              type="checkbox"
              checked={archived}
              onChange={(event) => {
                setArchived(event.target.checked);
                setPages([]);
              }}
            />
            <span>{t('archived')}</span>
          </label>
        </div>
        <Loaded from={patients}>
          {(rows) => (
            <>
              <Table
                label={t('nav.patients')}
                rows={rows}
                empty={t('none.found')}
                columns={[
                  { title: t('file.number'), show: ({ id }) => id },
                  {
                    title: t('name'),
                    phone: 'head',
                    show: ({ id, fullName }) => (
                      <PersonLine name={fullName} id={id}>
                        <Link to={`/patients/${id}`}>
                          <strong>{fullName}</strong>
                        </Link>
                      </PersonLine>
                    ),
                  },
                  { title: t('age'), show: ({ birthDate }) => age(birthDate) },
                  { title: t('sex'), show: ({ sex }) => code('sex', sex) },
                  { title: t('guardian'), show: ({ primaryGuardian: main }) => main?.guardian.fullName ?? '–' },
                  {
                    title: t('phone'),
                    show: ({ primaryGuardian: main }) =>
                      main?.guardian.phone ? <bdi dir="ltr">{main.guardian.phone}</bdi> : '–',
                  },
                ]}
              />
              <div className="row end">
                {pages.length > 0 && <Button onClick={() => setPages(pages.slice(0, -1))}>{t('previous')}</Button>}
                {rows.length === 20 && (
                  <Button onClick={() => setPages([...pages, rows.at(-1)!.id])}>{t('next')}</Button>
                )}
              </div>
            </>
          )}
        </Loaded>
      </Card>
    </Page>
  );
}

export function PersonFields() {
  const { t } = useText();
  const options = useOptions();
  const { data: clinic } = useRead<Clinic>('/clinic');
  // A grown patient usually comes alone.
  const first = clinic?.patients === 'EVERYONE' ? 'SELF' : 'MOTHER';
  return (
    <>
      <Field label={t('guardian.name')} name="guardian.person.fullName" />
      <Pick
        key={first}
        label={t('relationship')}
        name="guardian.relationship"
        defaultValue={first}
        options={options('relationship', relationships)}
      />
      <Field label={t('phone')} name="guardian.person.phone" type="tel" dir="ltr" />
      <Field label={t('phone.second')} name="guardian.person.secondPhone" type="tel" dir="ltr" />
      <Field label={t('address')} name="guardian.person.address" wide />
    </>
  );
}

function NewPatient() {
  const { t, age, today } = useText();
  const options = useOptions();
  const send = useSend();
  const navigate = useNavigate();
  const [matches, setMatches] = useState<PatientLine[]>([]);
  return (
    <DialogButton title={t('patient.new')} look="main">
      {() => (
        <Form<object>
          action={t(matches.length ? 'patient.anyway' : 'save')}
          submit={async (values) => {
            try {
              const { id } = await send.mutateAsync({
                path: '/patients',
                body: { ...values, evenIfRegistered: matches.length > 0 },
              });
              void navigate(`/patients/${id}`);
            } catch (error) {
              if (error instanceof ApiError && error.code === 'maybe_registered')
                setMatches(error.details.matches as PatientLine[]);
              throw error;
            }
          }}
        >
          {matches.length > 0 && (
            <div className="wide">
              <Notice tone="warn">
                <ul>
                  {matches.map((patient) => (
                    <li key={patient.id}>
                      <Link to={`/patients/${patient.id}`}>{patient.fullName}</Link> · {age(patient.birthDate)}
                    </li>
                  ))}
                </ul>
              </Notice>
            </div>
          )}
          <Field label={t('patient.name')} name="fullName" autoFocus />
          <Field label={t('birth-date')} name="birthDate" type="date" max={today()} />
          <Pick label={t('sex')} name="sex" options={options('sex', ['FEMALE', 'MALE'])} />
          <Pick label={t('blood')} name="bloodType" empty={t('unknown')} options={bloodTypes} />
          <PersonFields />
        </Form>
      )}
    </DialogButton>
  );
}
