import { useState } from 'react';
import { Link } from 'react-router';
import { search, useRead, useSend } from '../lib/api.ts';
import { useText } from '../lib/language.tsx';
import { Badge, Button, Card, Loaded, Notice, Page, Table, type Tone } from '../ui/basics.tsx';

interface Message {
  id: number;
  patientId: number;
  patient: string;
  guardian: string;
  phone: string | null;
  status: string;
  sendAt: string;
  error: string | null;
  text: string;
}
const tones: Record<string, Tone> = {
  WAITING: 'info',
  SENT: 'good',
  DELIVERED: 'good',
  FAILED: 'bad',
  CANCELLED: 'calm',
};

export function MessagesPage() {
  const { t, code, day, time } = useText();
  const send = useSend();
  const [status, setStatus] = useState('');
  const messages = useRead<{ automatic: boolean; messages: Message[] }>(`/messages${search({ status, size: 50 })}`);
  return (
    <Page title={t('nav.messages')}>
      <Card>
        <div className="filters">
          <label>
            {t('state')}
            <select value={status} onChange={(event) => setStatus(event.target.value)}>
              <option value="">{t('all')}</option>
              {Object.keys(tones).map((one) => (
                <option key={one} value={one}>
                  {code('message', one)}
                </option>
              ))}
            </select>
          </label>
        </div>
        <Loaded from={messages}>
          {({ automatic, messages: rows }) => (
            <>
              {!automatic && <Notice tone="warn">{t('messages.by-hand')}</Notice>}
              <Table
                label={t('nav.messages')}
                rows={rows}
                empty={t('none')}
                columns={[
                  { title: t('messages.when'), show: (row) => `${day(row.sendAt)} ${time(row.sendAt)}` },
                  {
                    title: t('patient'),
                    phone: 'head',
                    show: (row) => <Link to={`/patients/${row.patientId}`}>{row.patient}</Link>,
                  },
                  {
                    title: t('phone'),
                    phone: 'whole',
                    show: (row) => (
                      <>
                        {row.guardian}{' '}
                        <a href={`tel:${row.phone}`} dir="ltr">
                          {row.phone}
                        </a>
                      </>
                    ),
                  },
                  {
                    title: t('messages.text'),
                    phone: 'whole',
                    show: (row) => (
                      <span lang="ar" dir="rtl">
                        {row.text}
                      </span>
                    ),
                  },
                  {
                    title: t('state'),
                    phone: 'corner',
                    show: (row) => (
                      <>
                        <Badge tone={tones[row.status]}>{code('message', row.status)}</Badge> {row.error}
                      </>
                    ),
                  },
                  {
                    title: t('actions'),
                    show: (row) =>
                      ['WAITING', 'FAILED'].includes(row.status) && (
                        <div className="row">
                          {row.phone && (
                            <a
                              className="button"
                              href={`https://wa.me/${row.phone.replace(/\D/g, '')}?text=${encodeURIComponent(row.text)}`}
                              target="_blank"
                              rel="noreferrer"
                            >
                              {t('messages.whatsapp')}
                            </a>
                          )}
                          <Button look="quiet" onClick={() => send.mutate({ path: `/messages/${row.id}/done` })}>
                            {t('messages.called')}
                          </Button>
                        </div>
                      ),
                  },
                ]}
              />
            </>
          )}
        </Loaded>
      </Card>
    </Page>
  );
}
