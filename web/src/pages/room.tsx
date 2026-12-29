import { type PointerEvent, useState } from 'react';
import { Link, useParams } from 'react-router';
import { search, useRead, useSend } from '../lib/api.ts';
import { useText } from '../lib/language.tsx';
import type { Named } from '../lib/lists.ts';
import { useCan } from '../lib/session.tsx';
import { Button, Card, Failure, Loaded, Notice, Page } from '../ui/basics.tsx';
import { alarms, BedDrawing, HomeDrawing, Mark } from '../ui/bed.tsx';
import { useCarry } from '../ui/carry.ts';
import { Dialog, Form, Pick, useOptions } from '../ui/form.tsx';
import {
  alarmsOf,
  type Alert,
  type Bed,
  bedStates,
  type InBed,
  lookOf,
  StateKey,
  useAlerts,
  type Ward,
} from './beds.tsx';

/** The beds that suit someone now, those of their own ward first. */
interface Choices {
  version: number;
  beds: { id: number; label: string; room: { id: number; name: string; department: Named } }[];
}
const choicesFor = (admissionId: number) => `/admissions/${admissionId}/beds`;
/** Homes that are offered while a patient is carried. The window that follows lists every bed. */
const homesShown = 6;

/** One room with its beds, each in the colour of its state. */
export function RoomPage() {
  const { t, code, named } = useText();
  const { id } = useParams();
  const wards = useRead<Ward[]>(`/beds${search({ roomId: id })}`, 30_000);
  return (
    <Loaded from={wards}>
      {([ward]) => {
        const room = ward?.rooms[0];
        if (!room)
          return (
            <Page title={t('nav.beds')} note={<Link to="/beds">{t('rooms.all')}</Link>}>
              <Notice>{t('rooms.none')}</Notice>
            </Page>
          );
        return (
          <Page
            title={t('rooms.one', { name: room.name })}
            note={
              <>
                <Link to="/beds">{t('rooms.all')}</Link> · {named(ward)} · {code('room', room.kind)}
                {room.guests !== 'ANY' && ` · ${code('guests', room.guests)}`}
              </>
            }
          >
            <Beds key={room.id} roomId={room.id} beds={room.beds} />
          </Page>
        );
      }}
    </Loaded>
  );
}

/** The beds of a room. A patient is moved by dragging their bed, or with the button under it. */
function Beds({ roomId, beds }: { roomId: number; beds: Bed[] }) {
  const { t } = useText();
  const can = useCan();
  const alerts = useAlerts({ roomId: String(roomId) });
  const [moving, setMoving] = useState<{ stay: InBed; bedId?: number } | null>(null);
  const stayIn = (bedId: number) => beds.find(({ id }) => id === bedId)?.now;
  const { carried, lift } = useCarry((from, place) => {
    const stay = stayIn(from);
    if (stay) setMoving({ stay, bedId: Number(place) });
  });
  const stay = carried && stayIn(carried.id);
  const choices = useRead<Choices>(stay ? choicesFor(stay.admission.id) : null);
  const fitting = stay ? (choices.data?.beds ?? []) : [];
  const homes = fitting.filter(({ room }, index) => fitting.findIndex((one) => one.room.id === room.id) === index);
  // On a phone the tray covers the beds of this room, so the room itself stands in it too.
  const offered = [
    ...homes.filter(({ room }) => room.id === roomId),
    ...homes.filter(({ room }) => room.id !== roomId).slice(0, homesShown),
  ];

  /** While someone is carried, beds that suit them stay clear and the others fade. */
  const placeOf = (bed: Bed) => {
    if (!stay) return {};
    if (bed.id === carried.id) return { className: 'lifted' };
    if (!fitting.some(({ id }) => id === bed.id)) return { className: 'faded' };
    return { className: carried.over === String(bed.id) ? 'fits over' : 'fits', 'data-drop': bed.id };
  };
  return (
    <Card>
      {alerts.error && <Failure error={alerts.error} />}
      {choices.error && <Failure error={choices.error} />}
      {beds.length ? (
        <ul className="beds">
          {beds.map((bed) => (
            <li key={bed.id} {...placeOf(bed)}>
              <OneBed
                bed={bed}
                alert={alerts.data?.find(({ bedId }) => bedId === bed.id)}
                onLift={bed.now && can('admit') ? lift(bed.id) : undefined}
              />
              {bed.now && can('admit') && (
                <Button
                  look="quiet"
                  aria-label={t('bed.move-name', { name: bed.now.admission.patient.fullName })}
                  onClick={() => setMoving({ stay: bed.now! })}
                >
                  {t('bed.move-short')}
                </Button>
              )}
              {can('ward') && (
                <Link className="bed-past" to={`/beds/bed/${bed.id}`}>
                  {t('bed.history')}
                  <span className="unseen"> {bed.label}</span>
                </Link>
              )}
            </li>
          ))}
        </ul>
      ) : (
        <p className="muted">{t('rooms.empty')}</p>
      )}
      <StateKey marks={alerts.data ? alarms : []} />
      {stay && (
        <>
          <div className="tray">
            <p>{!choices.data ? t('loading') : fitting.length ? t('bed.drop') : t('bed.no-fit')}</p>
            <ul>
              {offered.map(({ id, room }) => (
                <li
                  key={id}
                  data-drop={id}
                  className={`${room.id === roomId ? 'here ' : ''}fits${carried.over === String(id) ? ' over' : ''}`}
                >
                  <HomeDrawing />
                  <strong>{room.name}</strong>
                </li>
              ))}
            </ul>
          </div>
          <div className="bed occupied carried" style={{ left: carried.x, top: carried.y }} aria-hidden="true">
            <BedDrawing look="OCCUPIED" />
          </div>
        </>
      )}
      {moving && <MoveTo stay={moving.stay} bedId={moving.bedId} onClose={() => setMoving(null)} />}
    </Card>
  );
}

/** Asks before anyone is moved, and lets the bed be changed. */
function MoveTo({ stay: { admission }, bedId, onClose }: { stay: InBed; bedId?: number; onClose: () => void }) {
  const { t, named } = useText();
  const send = useSend();
  const choices = useRead<Choices>(choicesFor(admission.id));
  return (
    <Dialog title={t('bed.move')} onClose={onClose}>
      <p>
        <strong>{admission.patient.fullName}</strong>
      </p>
      <Loaded from={choices}>
        {({ version, beds }) =>
          beds.length ? (
            <Form<{ bedId: number }>
              action={t('bed.move-short')}
              submit={async (body) => {
                await send.mutateAsync({ path: `/admissions/${admission.id}/move`, body: { ...body, version } });
                onClose();
              }}
            >
              <Pick
                label={t('bed.to')}
                name="bedId"
                isNumber
                defaultValue={bedId}
                options={beds.map(({ id, label, room }) => ({
                  value: id,
                  title: `${t('rooms.one', { name: room.name })} · ${t('bed.number', { label })} · ${named(room.department)}`,
                }))}
              />
              <p className="wide muted">{t('bed.move-note')}</p>
            </Form>
          ) : (
            <Notice>{t('bed.no-fit')}</Notice>
          )
        }
      </Loaded>
    </Dialog>
  );
}

/** A bed with someone in it opens the patient. An empty one asks for its state. */
function OneBed({ bed, alert, onLift }: { bed: Bed; alert?: Alert; onLift?: (down: PointerEvent) => void }) {
  const { t, code, day } = useText();
  const can = useCan();
  const [open, setOpen] = useState(false);
  const { label, now, next } = bed;
  const look = lookOf(bed);
  const stay = now ?? next[0];
  const face = (
    <>
      <span className="drawn">
        <BedDrawing look={look} />
        <span className="alarms">
          {alarmsOf(alert).map((one) => (
            <Mark key={one} kind={one} />
          ))}
        </span>
      </span>
      <strong>{t('bed.number', { label })}</strong>
      <span className="bed-state">{code('bed', look)}</span>
      {alert && (
        <span className="unseen">
          {alarmsOf(alert)
            .map((one) => (one === 'danger' ? code('danger', alert.danger!) : t(`alarm.${one}`)))
            .join('. ')}
        </span>
      )}
      {stay && <span className="bed-patient">{stay.admission.patient.fullName}</span>}
      {now && <small>{t('bed.since', { day: day(now.startsAt) })}</small>}
      {stay && (
        <small>{now ? t('bed.until', { day: day(now.endsAt) }) : t('bed.next', { day: day(stay.startsAt) })}</small>
      )}
    </>
  );
  const className = `bed ${look.toLowerCase()}`;
  if (stay)
    return (
      <Link
        className={onLift ? `${className} movable` : className}
        to={`/patients/${stay.admission.patient.id}${can('medical') ? '/history' : ''}`}
        draggable={false}
        onPointerDown={onLift}
      >
        {face}
      </Link>
    );
  if (!can('admit')) return <div className={className}>{face}</div>;
  return (
    <>
      <button type="button" className={className} title={t('bed.change')} onClick={() => setOpen(true)}>
        {face}
      </button>
      {open && <ChangeState bed={bed} onClose={() => setOpen(false)} />}
    </>
  );
}

function ChangeState({ bed: { id, label, state }, onClose }: { bed: Bed; onClose: () => void }) {
  const { t } = useText();
  const send = useSend();
  const options = useOptions();
  return (
    <Dialog title={t('bed.number', { label })} onClose={onClose}>
      <Form<{ state: string }>
        action={t('save')}
        submit={async (body) => {
          await send.mutateAsync({ method: 'PUT', path: `/beds/${id}/state`, body });
          onClose();
        }}
      >
        <Pick
          label={t('bed.state')}
          name="state"
          // A bed that waits is most often opened to say that it is ready.
          defaultValue={state === 'READY' ? 'CLEANING' : 'READY'}
          options={options('bed', bedStates)}
        />
      </Form>
    </Dialog>
  );
}
