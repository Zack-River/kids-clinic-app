import { Link } from 'react-router';
import { useRead } from '../lib/api.ts';
import { useText } from '../lib/language.tsx';
import { doctorName } from '../lib/names.ts';
import type { Consultation } from '../lib/types.ts';
import { Badge, Card, Loaded } from '../ui/basics.tsx';
import { usePatient } from './patient.tsx';

export function PatientHistory() {
  const { t, day } = useText();
  const notes = useRead<Consultation[]>(`/patients/${usePatient().id}/history`);
  return (
    <Loaded from={notes}>
      {(rows) =>
        rows.length ? (
          rows.map((note) => (
            <Card
              key={note.id}
              title={day(note.visit!.startsAt)}
              actions={<Link to={`/visits/${note.visit!.id}`}>{t('visit.open')}</Link>}
            >
              <NoteText note={note} />
            </Card>
          ))
        ) : (
          <Card>
            <p className="muted">{t('none')}</p>
          </Card>
        )
      }
    </Loaded>
  );
}

/** A note to read, with whatever was added later. */
export function NoteText({ note }: { note: Consultation }) {
  const { t, day, comma } = useText();
  const parts = [
    ['note.symptoms', note.symptoms],
    ['note.examination', note.examination],
    ['note.plan', note.plan],
  ] as const;
  return (
    <>
      <p>
        <strong>
          {note.diagnoses.map(({ label, icdCode }) => (icdCode ? `${label} (${icdCode})` : label)).join(comma) || '–'}
        </strong>{' '}
        <Badge tone={note.signedAt ? 'good' : 'warn'}>{t(note.signedAt ? 'note.signed' : 'note.open')}</Badge>
      </p>
      <dl className="facts">
        {parts.map(
          ([word, value]) =>
            value && (
              <div key={word}>
                <dt>{t(word)}</dt>
                <dd className="lines">{value}</dd>
              </div>
            ),
        )}
        {note.followUpOn && (
          <div>
            <dt>{t('note.follow-up')}</dt>
            <dd>{day(note.followUpOn)}</dd>
          </div>
        )}
        <div>
          <dt>{t('doctor')}</dt>
          <dd>{doctorName(note.doctor)}</dd>
        </div>
        {note.addenda.map((one) => (
          <div key={one.id}>
            <dt>
              {t('note.added')} · {day(one.createdAt)} · {one.author.name}
            </dt>
            <dd className="lines">{one.note}</dd>
          </div>
        ))}
      </dl>
    </>
  );
}
