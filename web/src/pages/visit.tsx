import { Fragment } from 'react';
import { Link, useParams } from 'react-router';
import { useRead, useSend } from '../lib/api.ts';
import { useText } from '../lib/language.tsx';
import { doctorName } from '../lib/names.ts';
import { useCan, useMe } from '../lib/session.tsx';
import type { Balance, Consultation, Measurement, Visit } from '../lib/types.ts';
import { Badge, Card, Loaded, Notice, Page, StatusBadge } from '../ui/basics.tsx';
import { Area, DialogButton, Field, Form } from '../ui/form.tsx';
import { Face } from '../ui/face.tsx';
import { NoteText } from './patient-history.tsx';
import { Payments } from './payments.tsx';
import { Possible } from './possible.tsx';
import { Questions } from './questions.tsx';
import { OrderTests, PatientTests } from './tests.tsx';
import type { Allergies } from './patient-health.tsx';
import { Prescriptions } from './prescriptions.tsx';
import { useLiveVisits } from './queue.tsx';
import { VisitSteps } from './steps.tsx';

export function VisitPage() {
  const { t, code, day, time, age, named } = useText();
  const can = useCan();
  const { id } = useParams();
  const visit = useRead<Visit>(`/visits/${id}`);
  useLiveVisits();
  return (
    <Loaded from={visit}>
      {(found) => {
        const isHere = ['CHECKED_IN', 'WITH_DOCTOR', 'COMPLETED'].includes(found.status);
        return (
          <Page
            title={found.patient.fullName}
            face={<Face name={found.patient.fullName} id={found.patient.id} big />}
            note={
              <>
                {age(found.patient.birthDate)} · {found.service ? named(found.service) : code('type', found.type)} ·{' '}
                <bdi>{doctorName(found.doctor)}</bdi> ·{' '}
                <bdi>
                  {day(found.startsAt)} {time(found.startsAt)}
                </bdi>{' '}
                <StatusBadge status={found.status} />
              </>
            }
            actions={<VisitSteps visit={found} />}
          >
            <p className="row">
              <Link to={`/patients/${found.patient.id}`}>{t('patient.file')}</Link>
              {found.queueNumber && <span className="turn">{found.queueNumber}</span>}
              {found.note && <span className="muted">{found.note}</span>}
            </p>
            {can('allergy') && <AllergyLine patientId={found.patient.id} />}
            {can('measure') && isHere && <Measure visitId={found.id} />}
            {can('medical') && ['WITH_DOCTOR', 'COMPLETED'].includes(found.status) && <Note visit={found} />}
            {isHere && <Questions place="VISIT" id={found.id} />}
            {can('test.read') && isHere && (
              <Card
                title={t('nav.tests')}
                actions={can('test.order') && <OrderTests body={{ patientId: found.patient.id, visitId: found.id }} />}
              >
                <PatientTests patientId={found.patient.id} />
              </Card>
            )}
            {can('money.take') && !['REQUESTED', 'CANCELLED', 'NO_SHOW'].includes(found.status) && (
              <Money visitId={found.id} />
            )}
          </Page>
        );
      }}
    </Loaded>
  );
}

/** Always in sight while someone measures or prescribes. */
export function AllergyLine({ patientId }: { patientId: number }) {
  const { t, code, comma } = useText();
  const { data } = useRead<Allergies>(`/patients/${patientId}/allergies`);
  if (!data) return null;
  const active = data.allergies.filter(({ endedAt }) => !endedAt);
  if (active.length) {
    return (
      <Notice tone="bad">
        <strong>{t('allergies')}:</strong>{' '}
        {active.map(({ substance, severity }) => `${substance} (${code('severity', severity)})`).join(comma)}
      </Notice>
    );
  }
  if (data.reviewedAt) return <Notice tone="good">{t('allergy.none')}</Notice>;
  return (
    <Notice tone="warn">
      {t('allergy.never')} <Link to={`/patients/${patientId}/health`}>{t('allergy.ask')}</Link>
    </Notice>
  );
}

function Measure({ visitId }: { visitId: number }) {
  const { t } = useText();
  const send = useSend();
  const saved = useRead<Partial<Measurement>>(`/visits/${visitId}/measurement`);
  return (
    <Card title={t('measurements')}>
      <Loaded from={saved}>
        {(row) => {
          const field = (name: 'weightKg' | 'heightCm' | 'headCm' | 'temperatureC', step: string) => (
            <Field
              label={t(`measure.${name}`)}
              name={name}
              type="number"
              inputMode="decimal"
              step={step}
              defaultValue={row[name] ?? ''}
              clears
            />
          );
          return (
            <Form<object>
              key={row.version ?? 'new'}
              action={t('save')}
              submit={(values) =>
                send.mutateAsync({
                  method: 'PUT',
                  path: `/visits/${visitId}/measurement`,
                  body: { ...values, version: row.version },
                })
              }
            >
              {field('weightKg', '0.01')}
              {field('heightCm', '0.1')}
              {field('headCm', '0.1')}
              {field('temperatureC', '0.1')}
              {row.takenBy && <p className="wide muted">{row.takenBy.name}</p>}
            </Form>
          );
        }}
      </Loaded>
    </Card>
  );
}

function Note({ visit }: { visit: Visit }) {
  const { t } = useText();
  const me = useMe();
  const send = useSend();
  const saved = useRead<Partial<Consultation>>(`/visits/${visit.id}/consultation`);
  return (
    <Loaded from={saved}>
      {(row) => {
        const note = row.id ? (row as Consultation) : null;
        const isOpen = !note || (!note.signedAt && note.doctor.id === me.id);
        const known = note?.diagnoses ?? [];
        return (
          <>
            <Card
              title={t('note.visit')}
              actions={
                note &&
                isOpen && (
                  <DialogButton title={t('note.sign')}>
                    {(close) => (
                      <Form
                        action={t('note.sign')}
                        submit={async () => {
                          await send.mutateAsync({
                            path: `/consultations/${note.id}/sign`,
                            body: { version: note.version },
                          });
                          close();
                        }}
                      >
                        <p className="wide">{t('note.sign-hint')}</p>
                      </Form>
                    )}
                  </DialogButton>
                )
              }
            >
              {isOpen ? (
                <Form<{ diagnoses?: object[] }>
                  key={note?.version ?? 'new'}
                  action={t('save')}
                  submit={({ diagnoses = [], ...values }) =>
                    send.mutateAsync({
                      method: 'PUT',
                      path: `/visits/${visit.id}/consultation`,
                      body: { ...values, diagnoses: diagnoses.filter(Boolean), version: note?.version },
                    })
                  }
                >
                  <Area label={t('note.symptoms')} name="symptoms" defaultValue={note?.symptoms ?? ''} />
                  <Possible visitId={visit.id} line={known.length} />
                  <Area label={t('note.examination')} name="examination" defaultValue={note?.examination ?? ''} />
                  {[...known, {}].map((one: { label?: string; icdCode?: string | null }, index) => (
                    <Fragment key={index}>
                      <Field
                        label={t(index ? 'diagnosis.other' : 'diagnosis.main')}
                        name={`diagnoses.${index}.label`}
                        defaultValue={one.label}
                      />
                      <Field
                        label={t('diagnosis.code')}
                        name={`diagnoses.${index}.icdCode`}
                        defaultValue={one.icdCode ?? ''}
                        dir="ltr"
                      />
                    </Fragment>
                  ))}
                  <Area label={t('note.plan')} name="plan" defaultValue={note?.plan ?? ''} />
                  <Field
                    label={t('note.follow-up')}
                    name="followUpOn"
                    type="date"
                    defaultValue={note?.followUpOn?.slice(0, 10)}
                    clears
                  />
                </Form>
              ) : (
                <>
                  <NoteText note={note} />
                  {note.signedAt && (
                    <Form<object>
                      action={t('note.add')}
                      resets
                      submit={(body) => send.mutateAsync({ path: `/consultations/${note.id}/addenda`, body })}
                    >
                      <Area label={t('note.later')} name="note" rows={2} />
                    </Form>
                  )}
                </>
              )}
            </Card>
            {note ? (
              <Prescriptions noteId={note.id} patientId={visit.patient.id} mayWrite={note.doctor.id === me.id} />
            ) : (
              <p className="muted">{t('prescription.after-note')}</p>
            )}
          </>
        );
      }}
    </Loaded>
  );
}

function Money({ visitId }: { visitId: number }) {
  const { t, number } = useText();
  const can = useCan();
  const send = useSend();
  const balance = useRead<Balance>(`/visits/${visitId}/payments`);
  return (
    <Loaded from={balance}>
      {({ fee, paid, left, version, payments }) => (
        <Card
          title={t('payments')}
          actions={
            <>
              <Badge tone={left > 0 ? 'warn' : 'good'}>
                {left > 0 ? `${t('money.left')} ${number(left)}` : t('money.paid-all')}
              </Badge>
              {can('ledger.write') && (
                <DialogButton title={t('fee.change')} look="quiet">
                  {(close) => (
                    <Form<object>
                      action={t('save')}
                      submit={async (values) => {
                        await send.mutateAsync({
                          method: 'PUT',
                          path: `/visits/${visitId}/fee`,
                          body: { ...values, version },
                        });
                        close();
                      }}
                    >
                      <Field label={t('fee')} name="fee" type="number" defaultValue={fee} />
                      <Field label={t('reason')} name="reason" />
                    </Form>
                  )}
                </DialogButton>
              )}
            </>
          }
        >
          <p>
            {t('fee')}: <strong>{number(fee)}</strong> · {t('money.paid')}: <strong>{number(paid)}</strong>
          </p>
          <Payments path={`/visits/${visitId}/payments`} left={left} payments={payments} />
        </Card>
      )}
    </Loaded>
  );
}
