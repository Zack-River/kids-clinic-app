import { type CSSProperties, useState } from 'react';
import { Link } from 'react-router';
import { search, useRead } from '../lib/api.ts';
import { useText } from '../lib/language.tsx';
import { Card, Loaded, Notice } from '../ui/basics.tsx';
import { type Bed, type InBed, lookOf, type Ward, WardPick } from './beds.tsx';

const dayLength = 86_400_000;
const spans = [7, 14];

/** The next two weeks of every bed: who is in, who comes next, and where the two run into each other. */
export function Timeline() {
  const { t, code, named, number, moment, today } = useText();
  const [ward, setWard] = useState('');
  // A phone has room for one week.
  const [days, setDays] = useState(() => (window.matchMedia('(max-width: 40rem)').matches ? 7 : 14));
  const wards = useRead<Ward[]>(`/beds${search({ departmentId: ward })}`, 30_000);
  const from = Date.parse(moment(today(), '00:00'));
  const dates = Array.from({ length: days }, (_, index) => new Date(from + (index + 0.5) * dayLength));
  /** Someone still in bed after the day they were expected to leave. */
  const isLate = ({ now }: Bed) => now !== null && Date.parse(now.endsAt) < from;
  const clashes = ({ now, next }: Bed) => now !== null && next.some((one) => Date.parse(one.startsAt) < end(now));
  /** A patient who is late to leave still fills today. */
  const end = (stay: InBed) => Math.max(Date.parse(stay.endsAt), from + dayLength);
  return (
    <>
      <Card>
        <WardPick value={ward} onChange={setWard}>
          <label>
            {t('timeline.show')}
            <select value={days} onChange={(event) => setDays(Number(event.target.value))}>
              {spans.map((span) => (
                <option key={span} value={span}>
                  {t('timeline.days', { n: span })}
                </option>
              ))}
            </select>
          </label>
        </WardPick>
        <p className="dots key">
          {(['in', 'next', 'clash', 'stopped'] as const).map((kind) => (
            <span key={kind}>
              <i className={`stay-${kind}`} /> {t(`timeline.${kind}`)}
            </span>
          ))}
        </p>
      </Card>
      <Loaded from={wards}>
        {(rows) => (
          <>
            {!rows.length && <Notice>{t('beds.none')}</Notice>}
            {rows.map((one) => {
              const beds = one.rooms.flatMap((room) =>
                room.beds.filter(({ state }) => state !== 'REMOVED').map((bed) => ({ room, bed })),
              );
              const late = beds.filter(({ bed }) => isLate(bed)).length;
              const clash = beds.filter(({ bed }) => clashes(bed)).length;
              return (
                <Card key={one.id} title={named(one)}>
                  {clash > 0 && <Notice tone="bad">{t('timeline.clashes', { count: number(clash) })}</Notice>}
                  {late > 0 && <Notice tone="warn">{t('timeline.late', { count: number(late) })}</Notice>}
                  <div className="timeline" style={{ '--days': days } as CSSProperties}>
                    <div className="dates" aria-hidden="true">
                      <span />
                      <span>
                        {dates.map((date) => (
                          <DayName key={date.getTime()} date={date} />
                        ))}
                      </span>
                    </div>
                    <ul>
                      {beds.map(({ room, bed }) => (
                        <li key={bed.id}>
                          <Link to={`/beds/room/${room.id}`}>
                            <span className="unseen">{t('room')} </span>
                            <bdi dir="ltr">{room.name}</bdi> · {bed.label}
                          </Link>
                          <div>
                            {bed.now && (
                              <Span
                                stay={bed.now}
                                from={from}
                                until={end(bed.now)}
                                days={days}
                                kind="in"
                                note={isLate(bed) ? t('timeline.is-late') : undefined}
                              />
                            )}
                            {bed.next.map((stay) => {
                              const isClash = bed.now !== null && Date.parse(stay.startsAt) < end(bed.now);
                              return (
                                <Span
                                  key={stay.admission.id}
                                  stay={stay}
                                  from={from}
                                  until={Math.max(Date.parse(stay.endsAt), from + dayLength)}
                                  days={days}
                                  kind={isClash ? 'clash' : 'next'}
                                  note={isClash ? t('timeline.is-clash') : undefined}
                                />
                              );
                            })}
                            {bed.state !== 'READY' && !bed.now && (
                              <span className={`stopped ${lookOf(bed).toLowerCase()}`}>{code('bed', bed.state)}</span>
                            )}
                            {bed.state === 'READY' && !bed.now && !bed.next.length && (
                              <span className="unseen">{code('bed', 'READY')}</span>
                            )}
                          </div>
                        </li>
                      ))}
                    </ul>
                  </div>
                </Card>
              );
            })}
          </>
        )}
      </Loaded>
    </>
  );
}

function DayName({ date }: { date: Date }) {
  const { language, dayOf, number } = useText();
  const weekday = new Intl.DateTimeFormat(language === 'ar' ? 'ar-EG' : 'en', { weekday: 'short', timeZone: 'UTC' });
  const day = dayOf(date);
  return (
    <span>
      <small>{weekday.format(new Date(`${day}T00:00:00Z`))}</small>
      {number(Number(day.slice(8)))}
    </span>
  );
}

/** One stay as a strip that opens it. It is cut where the days on screen begin and end. */
function Span({
  stay: { startsAt, endsAt, admission },
  from,
  until,
  days,
  kind,
  note,
}: {
  stay: InBed;
  from: number;
  until: number;
  days: number;
  kind: 'in' | 'next' | 'clash';
  note?: string;
}) {
  const { t, day } = useText();
  const share = (at: number) => Math.min(100, Math.max(0, (100 * (at - from)) / (days * dayLength)));
  const [start, end] = [share(Date.parse(startsAt)), share(until)];
  if (start >= 100) return null;
  return (
    <Link
      className={`stay-${kind}`}
      to={`/stays/${admission.id}`}
      style={{ insetInlineStart: `min(${start}%, 100% - 1.75rem)`, width: `${end - start}%` }}
    >
      {admission.patient.fullName}
      <span className="unseen">
        {' '}
        {t('from')} {day(startsAt)}, {t('bed.until', { day: day(endsAt) })}. {note}
      </span>
    </Link>
  );
}
