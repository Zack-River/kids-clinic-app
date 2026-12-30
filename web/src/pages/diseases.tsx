import { Link, useParams } from 'react-router';
import { useRead, useSend } from '../lib/api.ts';
import { useText } from '../lib/language.tsx';
import { type Named, useList } from '../lib/lists.ts';
import { useCan } from '../lib/session.tsx';
import type { PatientLine, Person } from '../lib/types.ts';
import { Badge, Card, Loaded, Notice, Page, Table } from '../ui/basics.tsx';
import { HomeDrawing } from '../ui/bed.tsx';
import { PersonLine } from '../ui/face.tsx';
import { DialogButton, Field, Form, Pick, ReasonButton, When } from '../ui/form.tsx';
import { Numbers } from '../ui/numbers.tsx';

interface Place {
  id: number;
  label: string;
  room: { id: number; name: string; kind: string; department: Named };
}
interface Disease extends Named {
  spread: string;
  watchDays: number;
  surfaceDays: number;
}
interface Found {
  id: number;
  foundAt: string;
  disease: Disease;
}

/** A person who opens their stay. */
function Patient({ admission: { id, patient } }: { admission: { id: number; patient: PatientLine } }) {
  const { age } = useText();
  return (
    <PersonLine name={patient.fullName} id={patient.id} note={age(patient.birthDate)}>
      <Link to={`/stays/${id}`}>
        <strong>{patient.fullName}</strong>
      </Link>
    </PersonLine>
  );
}

function BedLink({ bed }: { bed: Place }) {
  const { t } = useText();
  return (
    <Link to={`/beds/bed/${bed.id}`}>
      {t('rooms.one', { name: bed.room.name })} · {t('bed.number', { label: bed.label })}
    </Link>
  );
}

interface History extends Place {
  state: string;
  stays: {
    id: number;
    startsAt: string;
    endsAt: string | null;
    admission: { id: number; patient: PatientLine };
    cases: Found[];
  }[];
  changes: { id: number; by: string; state: string | null; disinfected: boolean; at: string }[];
  staysInYear: number;
  usedShare: number;
  caution: (Found & { until: string })[];
}

/** Everyone who lay in one bed, and the major diseases they had then. */
export function BedHistoryPage() {
  const { t, code, named, day, time, number, comma } = useText();
  const history = useRead<History>(`/beds/${useParams().id}/history`);
  return (
    <Loaded from={history}>
      {(bed) => (
        <Page
          title={`${t('rooms.one', { name: bed.room.name })} · ${t('bed.number', { label: bed.label })}`}
          note={
            <>
              <Link to={`/beds/room/${bed.room.id}`}>{t('rooms.one', { name: bed.room.name })}</Link> ·{' '}
              {named(bed.room.department)} · {t('bed.history')}
            </>
          }
        >
          {bed.caution.map(({ id, disease, until }) => (
            <Notice key={id} tone="warn">
              {t('disease.caution', { disease: named(disease), day: day(until) })}
            </Notice>
          ))}
          <Card>
            <Numbers
              items={[
                { title: t('bed.stays-year'), value: number(bed.staysInYear) },
                { title: t('bed.used'), value: `${number(bed.usedShare * 100, 0)}%` },
                { title: t('diseases'), value: number(bed.stays.reduce((sum, { cases }) => sum + cases.length, 0)) },
              ]}
            />
          </Card>
          <Card title={t('bed.patients')}>
            <Table
              label={t('bed.patients')}
              rows={bed.stays}
              empty={t('bed.nobody-yet')}
              columns={[
                { title: t('patient'), show: ({ admission }) => <Patient admission={admission} /> },
                { title: t('from'), show: ({ startsAt }) => day(startsAt) },
                {
                  title: t('to'),
                  show: ({ endsAt }) => (endsAt ? day(endsAt) : <Badge tone="info">{t('disease.still-in')}</Badge>),
                },
                {
                  title: t('diseases'),
                  show: ({ cases }) =>
                    cases.length > 0 && (
                      <>
                        {cases.map(({ id, disease }, index) => (
                          <span key={id}>
                            {index > 0 && comma}
                            <Link to={`/beds/case/${id}`}>{named(disease)}</Link>
                          </span>
                        ))}
                      </>
                    ),
                },
              ]}
            />
          </Card>
          <Card title={t('bed.changes')}>
            <Table
              label={t('bed.changes')}
              rows={bed.changes}
              empty={t('bed.no-changes')}
              columns={[
                {
                  title: t('bed.state'),
                  show: ({ state, disinfected }) => (
                    <>
                      {code('bed', state)} {disinfected && <Badge tone="good">{t('risk.was-disinfected')}</Badge>}
                    </>
                  ),
                },
                { title: t('date'), show: ({ at }) => `${day(at)} ${time(at)}` },
                { title: t('disease.by'), show: ({ by }) => <bdi>{by}</bdi> },
              ]}
            />
          </Card>
        </Page>
      )}
    </Loaded>
  );
}

interface Overview {
  days: number;
  spots: { disease: Disease; room: Place['room']; cases: number; expected: number }[];
  cases: (Found & { admission: { id: number; patient: PatientLine }; bed: Place | null; caughtHere: boolean })[];
}

/** Major diseases of the last months, and the rooms where they gather. */
export function Diseases() {
  const { t, code, named, day, number } = useText();
  const overview = useRead<Overview>('/ward/diseases', 60_000);
  return (
    <Loaded from={overview}>
      {({ days, spots, cases }) => {
        const kinds = [...new Map(cases.map(({ disease }) => [disease.id, disease])).values()]
          .map((disease) => {
            const same = cases.filter((one) => one.disease.id === disease.id);
            return { ...disease, count: same.length, here: same.filter(({ caughtHere }) => caughtHere).length };
          })
          .sort((one, two) => two.count - one.count);
        return (
          <>
            <Card title={t('disease.spots')}>
              <p className="muted">{t('disease.spots-note')}</p>
              {spots.length ? (
                <ul className="rooms">
                  {spots.map(({ disease, room, cases: count, expected }) => (
                    <li key={`${disease.id}-${room.id}`}>
                      <Link className="home" to={`/beds/room/${room.id}`}>
                        <span className="drawn">
                          <HomeDrawing />
                          <span className="alarms">
                            <b className="alarm danger" aria-hidden="true">
                              {number(count)}
                            </b>
                          </span>
                        </span>
                        <strong>{room.name}</strong>
                        <span>{named(disease)}</span>
                        <small>{t('disease.against', { count: number(count), usual: number(expected, 1) })}</small>
                      </Link>
                    </li>
                  ))}
                </ul>
              ) : (
                <Notice tone="good">{t('disease.no-spots')}</Notice>
              )}
            </Card>
            <Card title={t('disease.recent', { count: number(days) })}>
              <Numbers
                items={[
                  { title: t('disease.cases'), value: number(cases.length) },
                  {
                    title: t('disease.caught-here'),
                    value: number(cases.filter(({ caughtHere }) => caughtHere).length),
                  },
                ]}
              />
              {kinds.length > 1 && (
                <Table
                  label={t('disease')}
                  rows={kinds}
                  empty=""
                  columns={[
                    { title: t('disease'), show: named },
                    { title: t('spread'), show: ({ spread }) => code('spread', spread) },
                    { title: t('disease.cases'), show: ({ count }) => number(count), isNumber: true },
                    { title: t('disease.caught-here'), show: ({ here }) => number(here), isNumber: true },
                  ]}
                />
              )}
            </Card>
            <Card title={t('disease.cases')}>
              <Table
                label={t('disease.cases')}
                rows={cases}
                empty={t('disease.none')}
                columns={[
                  { title: t('patient'), show: ({ admission }) => <Patient admission={admission} /> },
                  { title: t('disease'), show: ({ disease }) => named(disease) },
                  { title: t('disease.found'), show: ({ foundAt }) => day(foundAt) },
                  { title: t('bed'), show: ({ bed }) => bed && <BedLink bed={bed} /> },
                  {
                    title: t('disease.caught'),
                    show: ({ caughtHere }) =>
                      caughtHere ? (
                        <Badge tone="warn">{t('disease.here')}</Badge>
                      ) : (
                        <Badge tone="calm">{t('disease.before')}</Badge>
                      ),
                  },
                  {
                    title: t('actions'),
                    show: ({ id }) => <Link to={`/beds/case/${id}`}>{t('disease.contacts')}</Link>,
                  },
                ]}
              />
            </Card>
          </>
        );
      }}
    </Loaded>
  );
}

interface Traced extends Found {
  contagiousFrom: string;
  note: string | null;
  withdrawnAt: string | null;
  withdrawReason: string | null;
  recordedBy: Person;
  admission: {
    id: number;
    patient: PatientLine;
    stays: { id: number; bed: Place; startsAt: string; endsAt: string | null }[];
  };
  exposed: {
    id: number;
    patient: PatientLine;
    hours: number;
    nextInBed: boolean;
    watchUntil: string;
    isWatched: boolean;
    bed: Place | null;
    foundAt: string | null;
  }[];
}

/** One major disease: where the patient lay, and who else may have caught it. */
export function DiseaseCasePage() {
  const { t, code, named, day, time, number } = useText();
  const found = useRead<Traced>(`/disease-cases/${useParams().id}`);
  return (
    <Loaded from={found}>
      {(one) => (
        <Page
          title={`${named(one.disease)} · ${one.admission.patient.fullName}`}
          note={
            <>
              <Link to="/beds/diseases">{t('diseases')}</Link> ·{' '}
              <Link to={`/stays/${one.admission.id}`}>{t('stay')}</Link> · {code('spread', one.disease.spread)}
            </>
          }
        >
          {one.withdrawnAt && (
            <Notice tone="warn">
              {t('disease.withdrawn')} {one.withdrawReason}
            </Notice>
          )}
          <Card title={t('disease.path')}>
            <dl className="facts">
              <dt>{t('disease.found')}</dt>
              <dd>
                {day(one.foundAt)} {time(one.foundAt)}
              </dd>
              <dt>{t('disease.since')}</dt>
              <dd>
                {day(one.contagiousFrom)} {time(one.contagiousFrom)}
              </dd>
              {one.note && (
                <>
                  <dt>{t('note')}</dt>
                  <dd>{one.note}</dd>
                </>
              )}
            </dl>
            <Table
              label={t('disease.path')}
              rows={one.admission.stays}
              empty="–"
              columns={[
                { title: t('bed'), show: ({ bed }) => <BedLink bed={bed} /> },
                { title: t('from'), show: ({ startsAt }) => `${day(startsAt)} ${time(startsAt)}` },
                {
                  title: t('to'),
                  show: ({ endsAt }) => (endsAt ? `${day(endsAt)} ${time(endsAt)}` : t('disease.still-in')),
                },
              ]}
            />
          </Card>
          <Card title={t('disease.exposed')}>
            <p className="muted">{t('disease.exposed-note', { count: number(one.disease.watchDays) })}</p>
            <Table
              label={t('disease.exposed')}
              rows={one.exposed}
              empty={t('disease.nobody')}
              columns={[
                { title: t('patient'), show: (row) => <Patient admission={row} /> },
                {
                  title: t('disease.how'),
                  show: ({ nextInBed, hours }) => (
                    <>
                      {nextInBed && <Badge tone="warn">{t('disease.next-in-bed')}</Badge>}{' '}
                      {(hours > 0 || !nextInBed) && t('disease.shared', { count: number(hours) })}
                    </>
                  ),
                },
                {
                  title: t('disease.now'),
                  show: ({ bed }) => (bed ? <BedLink bed={bed} /> : t('disease.gone-home')),
                },
                {
                  title: t('disease.watch-until'),
                  show: ({ watchUntil, isWatched, foundAt }) =>
                    foundAt ? (
                      <Badge tone="bad">{t('disease.found-too')}</Badge>
                    ) : isWatched ? (
                      day(watchUntil)
                    ) : (
                      <Badge tone="good">{t('disease.watch-over')}</Badge>
                    ),
                },
              ]}
            />
          </Card>
        </Page>
      )}
    </Loaded>
  );
}

export interface StayDisease extends Found {
  note: string | null;
  recordedBy: { name: string };
}

/** The major diseases of one stay. A result may come after the patient has left. */
export function StayDiseases({
  admissionId,
  admittedAt,
  diseases,
}: {
  admissionId: number;
  admittedAt: string;
  diseases: StayDisease[];
}) {
  const { t, code, named, day, isPast } = useText();
  const send = useSend();
  const mayWrite = useCan()('medical');
  const { data: known = [] } = useList('diseases', mayWrite);
  // Right after someone comes in, the start suggested must still be before the finding.
  const isSettled = isPast(new Date(Date.parse(admittedAt) + 1_800_000).toISOString());
  return (
    <Card
      title={t('diseases')}
      actions={
        mayWrite && (
          <DialogButton title={t('disease.add')}>
            {(close) => (
              <Form<object>
                action={t('save')}
                submit={async (body) => {
                  await send.mutateAsync({ path: `/admissions/${admissionId}/diseases`, body });
                  close();
                }}
              >
                <Pick
                  key={known.length}
                  label={t('disease')}
                  name="diseaseId"
                  isNumber
                  options={known
                    .filter(({ isActive }) => isActive)
                    .map((one) => ({ value: one.id, title: `${named(one)} (${code('spread', one.spread)})` }))}
                />
                <When label={t('disease.found')} name="foundAt" inHours={-0.25} />
                <When
                  label={t('disease.since')}
                  name="contagiousFrom"
                  value={isSettled ? admittedAt : undefined}
                  inHours={-1}
                />
                <Field label={t('note')} name="note" wide />
              </Form>
            )}
          </DialogButton>
        )
      }
    >
      {diseases.length ? (
        <ul className="plain">
          {diseases.map(({ id, disease, foundAt, note, recordedBy }) => (
            <li key={id} className="row">
              <Badge tone="bad">{named(disease)}</Badge> {code('spread', disease.spread)} · {day(foundAt)} ·{' '}
              <bdi>{recordedBy.name}</bdi>
              {note && ` · ${note}`} <Link to={`/beds/case/${id}`}>{t('disease.contacts')}</Link>
              {mayWrite && (
                <ReasonButton
                  title="disease.withdraw"
                  look="quiet"
                  send={(body) => send.mutateAsync({ path: `/disease-cases/${id}/withdraw`, body })}
                />
              )}
            </li>
          ))}
        </ul>
      ) : (
        <p className="muted">{t('disease.none-stay')}</p>
      )}
    </Card>
  );
}
