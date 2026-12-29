import { Fragment } from 'react';
import { Link, useParams } from 'react-router';
import { useRead, useSend } from '../lib/api.ts';
import { useText } from '../lib/language.tsx';
import { doctorName } from '../lib/names.ts';
import { useCan, useMe } from '../lib/session.tsx';
import type { Balance, Consultation, Measurement, Visit } from '../lib/types.ts';
import { Badge, ButtonLink, Card, Loaded, Notice, Page, StatusBadge, Table } from '../ui/basics.tsx';
import { Area, DialogButton, Field, Form, Pick, ReasonButton, useOptions } from '../ui/form.tsx';
import { Face } from '../ui/face.tsx';
import { NoteText } from './patient-history.tsx';
import type { Allergies } from './patient-health.tsx';
import { Prescriptions } from './prescriptions.tsx';
import { useLiveVisits } from './queue.tsx';
import { VisitSteps } from './steps.tsx';

export function VisitPage() {
  const { t, code, day, time, age } = useText();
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
                {age(found.patient.birthDate)} · {code('type', found.type)} · <bdi>{doctorName(found.doctor)}</bdi> ·{' '}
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
            {can('money.take') && !['REQUESTED', 'CANCELLED', 'NO_SHOW'].includes(found.status) && (
              <Payments visitId={found.id} />
            )}
          </Page>
        );
      }}
    </Loaded>
  );
}

/** Always in sight while someone measures or prescribes. */
function AllergyLine({ patientId }: { patientId: number }) {
  const { t, code } = useText();
  const { data } = useRead<Allergies>(`/patients/${patientId}/allergies`);
  if (!data) return null;
  const active = data.allergies.filter(({ endedAt }) => !endedAt);
  if (active.length) {
    return (
      <Notice tone="bad">
        <strong>{t('allergies')}:</strong>{' '}
        {active.map(({ substance, severity }) => `${substance} (${code('severity', severity)})`).join('، ')}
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

function Payments({ visitId }: { visitId: number }) {
  const { t, code, day, time, number } = useText();
  const can = useCan();
  const options = useOptions();
  const send = useSend();
  const balance = useRead<Balance>(`/visits/${visitId}/payments`);
  const { data: rules } = useRead<{ desk_refunds: boolean }>('/clinic/settings');
  const me = useMe();
  const canRefund = me.role !== 'RECEPTION' || Boolean(rules?.desk_refunds);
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
          {left > 0 && (
            // The key stays the same until the answer comes, so a second click cannot pay twice.
            <Form<object>
              key={payments.length}
              action={t('pay')}
              submit={(values) => send.mutateAsync({ path: `/visits/${visitId}/payments`, body: values })}
            >
              <input type="hidden" name="requestKey" value={keyFor(`${visitId}:${payments.length}`)} />
              <Field label={t('amount')} name="amount" type="number" inputMode="decimal" defaultValue={left} />
              <Pick
                label={t('method')}
                name="method"
                options={options('method', ['CASH', 'CARD', 'TRANSFER', 'WALLET'])}
              />
              <Field label={t('note')} name="note" />
            </Form>
          )}
          <Table
            label={t('payments')}
            rows={payments}
            empty={t('payments.none')}
            columns={[
              { title: t('number'), show: ({ id }) => id },
              { title: t('date'), phone: 'head', show: ({ paidAt }) => `${day(paidAt)} ${time(paidAt)}` },
              { title: t('method'), show: ({ method }) => code('method', method) },
              {
                title: t('amount'),
                show: ({ amount }) => <bdi dir="ltr">{number(amount)}</bdi>,
                isNumber: true,
                phone: 'corner',
              },
              {
                title: t('actions'),
                show: (row) => (
                  <div className="row">
                    <ButtonLink to={`/print/receipt/${row.id}`} look="quiet">
                      {t('receipt')}
                    </ButtonLink>
                    {row.amount > 0 && !row.refunded && canRefund && (
                      <ReasonButton
                        title="refund"
                        look="quiet"
                        name="note"
                        send={(body) =>
                          send.mutateAsync({
                            path: `/payments/${row.id}/refund`,
                            body: { ...body, requestKey: keyFor(`refund:${row.id}`) },
                          })
                        }
                      />
                    )}
                    {row.refunded && <Badge>{t('refunded')}</Badge>}
                  </div>
                ),
              },
            ]}
          />
        </Card>
      )}
    </Loaded>
  );
}

const keys = new Map<string, string>();
/** One key for one intention, however often the page is drawn. */
function keyFor(intention: string): string {
  if (!keys.has(intention)) keys.set(intention, newKey());
  return keys.get(intention)!;
}

/** crypto.randomUUID exists only on HTTPS and localhost, and a clinic may use a plain address inside its own network. */
function newKey(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = [...bytes].map((byte) => byte.toString(16).padStart(2, '0')).join('');
  return [hex.slice(0, 8), hex.slice(8, 12), hex.slice(12, 16), hex.slice(16, 20), hex.slice(20)].join('-');
}
