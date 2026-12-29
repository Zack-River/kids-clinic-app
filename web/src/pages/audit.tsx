import { useState } from 'react';
import { search, useRead } from '../lib/api.ts';
import { useText } from '../lib/language.tsx';
import { Button, Card, Loaded, Page, Table } from '../ui/basics.tsx';

interface Line {
  id: number;
  actorName: string;
  action: string;
  subjectType: string | null;
  subjectId: number | null;
  oldValues: Record<string, unknown> | null;
  newValues: Record<string, unknown> | null;
  createdAt: string;
}

export function AuditPage() {
  const { t, code, day, time } = useText();
  const [pages, setPages] = useState<number[]>([]);
  const lines = useRead<Line[]>(`/audit${search({ before: pages.at(-1), size: 50 })}`);
  return (
    <Page title={t('nav.log')} note={t('log.note')}>
      <Card>
        <Loaded from={lines}>
          {(rows) => (
            <>
              <Table
                label={t('nav.log')}
                rows={rows}
                empty={t('none')}
                columns={[
                  { title: t('date'), show: (row) => `${day(row.createdAt)} ${time(row.createdAt)}` },
                  { title: t('who'), phone: 'head', show: (row) => row.actorName },
                  { title: t('did'), show: (row) => code('action', row.action) },
                  {
                    title: t('about'),
                    show: (row) =>
                      row.subjectType ? `${code('subject', row.subjectType)} ${row.subjectId ?? ''}` : '–',
                  },
                  {
                    title: t('changes'),
                    phone: 'whole',
                    show: (row) => (row.newValues ? <Changes line={row} /> : '–'),
                  },
                ]}
              />
              <div className="row end">
                {pages.length > 0 && <Button onClick={() => setPages(pages.slice(0, -1))}>{t('previous')}</Button>}
                {rows.length === 50 && (
                  <Button onClick={() => setPages([...pages, rows.at(-1)!.id])}>{t('next')}</Button>
                )}
              </div>
            </>
          )}
        </Loaded>
      </Card>
    </Page>
  );
}

function Changes({ line }: { line: Line }) {
  const { t } = useText();
  if (!line.newValues) return '–';
  const show = (value: unknown) =>
    value === null || value === undefined ? '–' : typeof value === 'object' ? JSON.stringify(value) : String(value);
  return (
    <details>
      <summary>{t('show')}</summary>
      <ul className="changes" dir="ltr">
        {Object.entries(line.newValues).map(([key, value]) => (
          <li key={key}>
            <code>{key}</code>:{' '}
            {line.oldValues && key in line.oldValues && (
              <>
                <del>{show(line.oldValues[key])}</del> →{' '}
              </>
            )}
            {show(value)}
          </li>
        ))}
      </ul>
    </details>
  );
}
