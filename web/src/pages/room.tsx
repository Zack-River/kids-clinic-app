import { useState } from 'react';
import { Link, useParams } from 'react-router';
import { search, useRead, useSend } from '../lib/api.ts';
import { useText } from '../lib/language.tsx';
import { useCan } from '../lib/session.tsx';
import { Card, Failure, Loaded, Notice, Page } from '../ui/basics.tsx';
import { alarms, BedDrawing, Mark } from '../ui/bed.tsx';
import { Dialog, Form, Pick, useOptions } from '../ui/form.tsx';
import { alarmsOf, type Alert, type Bed, bedStates, lookOf, StateKey, useAlerts, type Ward } from './beds.tsx';

/** One room with its beds, each in the colour of its state. */
export function RoomPage() {
  const { t, code, named } = useText();
  const { id } = useParams();
  const wards = useRead<Ward[]>(`/beds${search({ roomId: id })}`, 30_000);
  const alerts = useAlerts({ roomId: id });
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
            <Card>
              {alerts.error && <Failure error={alerts.error} />}
              {room.beds.length ? (
                <ul className="beds">
                  {room.beds.map((bed) => (
                    <li key={bed.id}>
                      <OneBed bed={bed} alert={alerts.data?.find(({ bedId }) => bedId === bed.id)} />
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="muted">{t('rooms.empty')}</p>
              )}
              <StateKey marks={alerts.data ? alarms : []} />
            </Card>
          </Page>
        );
      }}
    </Loaded>
  );
}

/** A bed with someone in it opens the patient. An empty one asks for its state. */
function OneBed({ bed, alert }: { bed: Bed; alert?: Alert }) {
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
      {stay && (
        <small>{now ? t('bed.until', { day: day(now.endsAt) }) : t('bed.next', { day: day(stay.startsAt) })}</small>
      )}
    </>
  );
  const className = `bed ${look.toLowerCase()}`;
  if (stay)
    return (
      <Link className={className} to={`/patients/${stay.admission.patient.id}${can('medical') ? '/history' : ''}`}>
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
