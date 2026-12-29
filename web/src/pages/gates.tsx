import { useNavigate } from 'react-router';
import { call, queryClient, useRead, useSend } from '../lib/api.ts';
import { useText } from '../lib/language.tsx';
import { Button, Card, Loaded, Table } from '../ui/basics.tsx';
import { DialogButton, Field, Form } from '../ui/form.tsx';

interface Gate {
  id: number;
  name: string;
  openedAt: string;
  seenAt: string | null;
}

/** The clinic's entrance screens, and the button that makes one of this device. */
export function Gates() {
  const { t, day, time } = useText();
  const navigate = useNavigate();
  const send = useSend<null>();
  const gates = useRead<Gate[]>('/gates', 60_000);
  return (
    <Card
      title={t('gates')}
      actions={
        <DialogButton title={t('gate.make')}>
          {() => (
            <Form<{ name: string }>
              action={t('gate.make')}
              submit={async (body) => {
                await call('POST', '/gates', body);
                void navigate('/gate', { replace: true });
                queryClient.clear();
              }}
            >
              <p className="wide">{t('gate.make-note')}</p>
              <Field label={t('gate.name')} name="name" maxLength={60} wide autoFocus />
            </Form>
          )}
        </DialogButton>
      }
    >
      <Loaded from={gates}>
        {(rows) => (
          <Table
            label={t('gates')}
            rows={rows}
            empty={t('gates.none')}
            columns={[
              { title: t('gate.name'), show: ({ name }) => name },
              {
                title: t('gate.seen'),
                show: ({ seenAt }) => (seenAt ? `${day(seenAt)} ${time(seenAt)}` : '–'),
              },
              {
                title: t('actions'),
                show: ({ id }) => (
                  <Button
                    look="quiet"
                    onClick={() => void send.mutateAsync({ method: 'DELETE', path: `/gates/${id}` })}
                  >
                    {t('gate.close')}
                  </Button>
                ),
              },
            ]}
          />
        )}
      </Loaded>
    </Card>
  );
}

/** Families at the entrance who need a person. */
export function GateCalls() {
  const { t, time } = useText();
  const send = useSend<null>();
  const { data = [] } = useRead<
    { id: number; kind: 'NEW_FAMILY' | 'HELP'; createdAt: string; gate: { name: string } }[]
  >('/gate-calls', 60_000);
  if (!data.length) return null;
  return (
    <Card title={t('gate-calls')}>
      <ul className="lines">
        {data.map(({ id, kind, createdAt, gate }) => (
          <li key={id} className="row">
            <span>
              <strong>{t(`gate-calls.${kind}`)}</strong> {gate.name} · {time(createdAt)}
            </span>
            <Button look="main" onClick={() => void send.mutateAsync({ path: `/gate-calls/${id}/answer` })}>
              {t('gate-calls.answer')}
            </Button>
          </li>
        ))}
      </ul>
    </Card>
  );
}
