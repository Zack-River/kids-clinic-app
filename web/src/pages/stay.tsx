import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { ApiError, useRead, useSend } from '../lib/api.ts';
import { useText } from '../lib/language.tsx';
import { doctorName } from '../lib/names.ts';
import { useCan } from '../lib/session.tsx';
import type { Finding, Medicine } from '../lib/types.ts';
import { Badge, Button, Card, Loaded, Notice, Page, Table } from '../ui/basics.tsx';
import { Face } from '../ui/face.tsx';
import { Area, DialogButton, Field, Form, Pick, ReasonButton, useOptions, When } from '../ui/form.tsx';
import { roomKinds } from './beds.tsx';
import { type StayDisease, StayDiseases } from './diseases.tsx';
import { Findings } from './findings.tsx';
import { Questions } from './questions.tsx';
import { type Signs, SignsFields, SignsTable } from './signs.tsx';
import { StayBadge, type StayLine, StaySteps } from './stay-steps.tsx';
import { AskSurgery } from './surgery-parts.tsx';
import { OrderTests, PatientTests } from './tests.tsx';

interface WardOrder {
  id: number;
  medicine: { name: string; strengthLabel: string; form: string };
  amountPerDose: string;
  everyHours: number;
  startsAt: string;
  endsAt: string;
  stoppedAt: string | null;
  stopReason: string | null;
  instructions: string | null;
  orderedBy: { name: string };
  doses: { id: number; dueAt: string; state: string; doneAt: string; note: string | null; doneBy: { name: string } }[];
  due: string[];
}
interface Care {
  reason: string;
  summary: string | null;
  weightKg: string | null;
  isScored: boolean;
  allergies: { id: number; substance: string; severity: string }[];
  diseases: StayDisease[];
  vitals: Signs[];
  nextSigns: string | null;
  notes: { id: number; note: string; createdAt: string; author: { name: string } }[];
  medicines: WardOrder[];
}
interface Stay extends StayLine {
  bill: { id: number; status: string } | null;
  patient: StayLine['patient'] & { allergiesReviewedAt: string | null };
  care?: Care;
}

export function StayPage() {
  const { t, code, day, time, age, named } = useText();
  const can = useCan();
  const navigate = useNavigate();
  const send = useSend();
  const stay = useRead<Stay>(`/admissions/${useParams().id}`, 60_000);
  return (
    <Loaded from={stay}>
      {(found) => {
        const place = found.stays.find(({ status }) => status === 'OCCUPIED' || status === 'RESERVED');
        const isInside = found.status === 'ADMITTED';
        return (
          <Page
            title={found.patient.fullName}
            face={<Face name={found.patient.fullName} id={found.patient.id} big />}
            note={
              <>
                {age(found.patient.birthDate)} · {named(found.department)}
                {place && ` · ${place.bed.room.name} · ${place.bed.label}`} · <bdi>{doctorName(found.doctor)}</bdi>{' '}
                <StayBadge status={found.status} />
              </>
            }
            actions={<StaySteps stay={found} />}
          >
            <Card
              title={t('stay')}
              actions={
                <>
                  {can('bill.write') &&
                    (found.bill ? (
                      <Link to={`/bill/${found.bill.id}`}>{t('bill')}</Link>
                    ) : (
                      <Button
                        onClick={async () => {
                          const body = { patientId: found.patient.id, admissionId: found.id };
                          void navigate(`/bill/${(await send.mutateAsync({ path: '/bills', body })).id}`);
                        }}
                      >
                        {t('bill.open')}
                      </Button>
                    ))}
                  {can('admit') && (isInside || found.status === 'WAITING') && <EditStay stay={found} />}
                </>
              }
            >
              <dl className="facts">
                <dt>{t('patient')}</dt>
                <dd>
                  <Link to={`/patients/${found.patient.id}`}>{t('patient.file')}</Link>
                </dd>
                {found.care && (
                  <>
                    <dt>{t('reason')}</dt>
                    <dd>{found.care.reason}</dd>
                  </>
                )}
                <dt>{t('from')}</dt>
                <dd>
                  {day(found.admittedAt ?? found.expectedFrom)} {time(found.admittedAt ?? found.expectedFrom)}
                </dd>
                <dt>{t(found.endedAt ? 'stay.left' : 'stay.expected-end')}</dt>
                <dd>{day(found.endedAt ?? found.expectedTo)}</dd>
                <dt>{t('room.kind')}</dt>
                <dd>{code('room', found.roomKind)}</dd>
                {found.care?.weightKg && (
                  <>
                    <dt>{t('measure.weightKg')}</dt>
                    <dd>{Number(found.care.weightKg)}</dd>
                  </>
                )}
                {found.outcome && (
                  <>
                    <dt>{t('outcome')}</dt>
                    <dd>{code('outcome', found.outcome)}</dd>
                  </>
                )}
                {found.care?.summary && (
                  <>
                    <dt>{t('stay.summary')}</dt>
                    <dd className="lines">{found.care.summary}</dd>
                  </>
                )}
              </dl>
            </Card>
            {found.care && (
              <WardCare
                stay={found}
                care={found.care}
                isInside={isInside}
                reviewed={Boolean(found.patient.allergiesReviewedAt)}
              />
            )}
            {found.care && found.admittedAt && (
              <StayDiseases admissionId={found.id} admittedAt={found.admittedAt} diseases={found.care.diseases} />
            )}
            {can('test.read') && (
              <Card
                title={t('nav.tests')}
                actions={
                  can('test.order') &&
                  isInside && <OrderTests body={{ patientId: found.patient.id, admissionId: found.id }} />
                }
              >
                <PatientTests patientId={found.patient.id} />
              </Card>
            )}
            {can('surgery.read') && can('medical') && isInside && (
              <Card title={t('nav.surgery')} actions={<AskSurgery patient={found.patient} admissionId={found.id} />}>
                <Link to={`/patients/${found.patient.id}/care`}>{t('surgery.of-patient')}</Link>
              </Card>
            )}
            <Questions place="ADMISSION" id={found.id} />
          </Page>
        );
      }}
    </Loaded>
  );
}

function EditStay({ stay }: { stay: Stay }) {
  const { t } = useText();
  const options = useOptions();
  const send = useSend();
  return (
    <DialogButton title={t('edit')} look="quiet">
      {(close) => (
        <Form<object>
          action={t('save')}
          submit={async (body) => {
            const path = `/admissions/${stay.id}`;
            await send.mutateAsync({ method: 'PATCH', path, body: { ...body, version: stay.version } });
            close();
          }}
        >
          <When label={t('stay.expected-end')} name="expectedTo" value={stay.expectedTo} />
          <Pick
            label={t('room.kind')}
            name="roomKind"
            defaultValue={stay.roomKind}
            options={options('room', roomKinds)}
          />
          <Pick
            label={t('priority')}
            name="priority"
            isNumber
            defaultValue={stay.priority}
            options={options('priority', ['1', '2', '3', '4', '5'])}
          />
          <Field label={t('measure.weightKg')} name="weightKg" type="number" step="0.01" />
        </Form>
      )}
    </DialogButton>
  );
}

function WardCare({
  stay,
  care,
  isInside,
  reviewed,
}: {
  stay: Stay;
  care: Care;
  isInside: boolean;
  reviewed: boolean;
}) {
  const { t, code, day, time, number, comma } = useText();
  const can = useCan();
  const send = useSend();
  const path = `/admissions/${stay.id}`;
  const list = care.allergies.map(({ substance, severity }) => `${substance} (${code('severity', severity)})`);
  const dose = (order: WardOrder, dueAt: string) => ({
    path: `/ward-medicines/${order.id}/doses`,
    body: (state: string, note?: string) => ({ dueAt, state, note }),
  });
  return (
    <>
      {list.length > 0 ? (
        <Notice tone="bad">
          <strong>{t('allergies')}:</strong> {list.join(comma)}
        </Notice>
      ) : (
        <Notice tone={reviewed ? 'good' : 'warn'}>{t(reviewed ? 'allergy.none' : 'allergy.never')}</Notice>
      )}
      <Card
        title={t('signs')}
        actions={
          can('ward') &&
          isInside && (
            <DialogButton title={t('signs.take')} look="main">
              {(close) => (
                <Form<object>
                  action={t('save')}
                  submit={async (body) => {
                    await send.mutateAsync({ path: `${path}/signs`, body });
                    close();
                  }}
                >
                  <SignsFields />
                </Form>
              )}
            </DialogButton>
          )
        }
      >
        {!care.isScored && <p className="muted">{t('signs.child')}</p>}
        {care.nextSigns && isInside && (
          <p>
            {t('work.next-signs')}: <strong>{time(care.nextSigns)}</strong>
          </p>
        )}
        <SignsTable rows={care.vitals} />
      </Card>
      <Card
        title={t('stay.medicines')}
        actions={can('medical') && isInside && <OrderMedicine path={`${path}/medicines`} />}
      >
        {care.medicines.length === 0 && <p className="muted">{t('none')}</p>}
        {care.medicines.map((order) => (
          <article key={order.id} className="slip">
            <div className="card-head">
              <p>
                <strong dir="auto">
                  {order.medicine.name} {order.medicine.strengthLabel}
                </strong>
                : {number(Number(order.amountPerDose), 3)} {code('unit', order.medicine.form)} ·{' '}
                {t('stay.every', { hours: order.everyHours })}
                <br />
                <span className="muted">
                  {day(order.startsAt)} – {day(order.stoppedAt ?? order.endsAt)} · {order.orderedBy.name}{' '}
                  {order.instructions}
                </span>
              </p>
              {order.stoppedAt ? (
                <Badge>
                  {t('stop')}: {order.stopReason}
                </Badge>
              ) : (
                can('medical') &&
                isInside && (
                  <ReasonButton
                    title="stop"
                    look="quiet"
                    send={(body) => send.mutateAsync({ path: `/ward-medicines/${order.id}/stop`, body })}
                  />
                )
              )}
            </div>
            <ul>
              {order.due.map((dueAt) => {
                const { path: to, body } = dose(order, dueAt);
                return (
                  <li key={dueAt} className="row">
                    <Badge tone="warn">
                      {t('dose.at', { time: time(dueAt) })} {day(dueAt)}
                    </Badge>
                    {can('ward') && isInside && (
                      <>
                        <Button onClick={() => send.mutate({ path: to, body: body('GIVEN') })}>
                          {t('dose.given')}
                        </Button>
                        <ReasonButton
                          title="dose.refused"
                          look="quiet"
                          send={({ reason }) => send.mutateAsync({ path: to, body: body('REFUSED', reason) })}
                        />
                        <ReasonButton
                          title="dose.held"
                          look="quiet"
                          send={({ reason }) => send.mutateAsync({ path: to, body: body('HELD', reason) })}
                        />
                      </>
                    )}
                  </li>
                );
              })}
              {order.doses.slice(0, 6).map((one) => (
                <li key={one.id} className="muted">
                  {day(one.dueAt)} {time(one.dueAt)}: {code('ward-dose', one.state)} · {one.doneBy.name} {one.note}
                </li>
              ))}
            </ul>
          </article>
        ))}
      </Card>
      <Card title={t('stay.notes')}>
        {can('ward') && isInside && (
          <Form<object>
            action={t('note.add')}
            resets
            submit={(body) => send.mutateAsync({ path: `${path}/notes`, body })}
          >
            <Area label={t('note')} name="note" />
          </Form>
        )}
        <Table
          label={t('stay.notes')}
          rows={care.notes}
          empty={t('none')}
          columns={[
            { title: t('time'), show: (one) => `${day(one.createdAt)} ${time(one.createdAt)}` },
            { title: t('who'), show: (one) => one.author.name, phone: 'corner' },
            { title: t('note'), show: (one) => <span className="lines">{one.note}</span>, phone: 'whole' },
          ]}
        />
      </Card>
    </>
  );
}

function OrderMedicine({ path }: { path: string }) {
  const { t } = useText();
  const send = useSend();
  const { data: medicines = [] } = useRead<Medicine[]>('/medicines');
  const [findings, setFindings] = useState<Finding[]>([]);
  return (
    <DialogButton title={t('medicine.add')} look="main">
      {(close) => (
        <Form<object>
          action={t('save')}
          submit={async (body) => {
            try {
              await send.mutateAsync({ path, body });
              setFindings([]);
              close();
            } catch (error) {
              if (error instanceof ApiError) setFindings((error.details.findings as Finding[] | undefined) ?? []);
              throw error;
            }
          }}
        >
          <Findings rows={findings} />
          <Pick
            label={t('medicine')}
            name="medicineId"
            isNumber
            options={medicines
              .filter(({ isActive }) => isActive)
              .map((one) => ({ value: one.id, title: `${one.name} ${one.strengthLabel}` }))}
          />
          <Field label={t('dose.amount')} name="amountPerDose" type="number" inputMode="decimal" />
          <Pick
            label={t('stay.every-hours')}
            name="everyHours"
            isNumber
            defaultValue={8}
            options={[1, 2, 3, 4, 6, 8, 12, 24].map((value) => ({ value, title: String(value) }))}
          />
          <Field label={t('dose.days')} name="days" type="number" inputMode="numeric" defaultValue={3} />
          <Field label={t('instructions')} name="instructions" wide />
          {findings.some(({ level }) => level === 'warn') && (
            <Field label={t('override.reason')} name="overrideReason" wide />
          )}
        </Form>
      )}
    </DialogButton>
  );
}
