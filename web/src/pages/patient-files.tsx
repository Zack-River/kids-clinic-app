import { useRead, useSend } from '../lib/api.ts';
import { useText } from '../lib/language.tsx';
import { useCan } from '../lib/session.tsx';
import { Button, Card, Loaded, Table } from '../ui/basics.tsx';
import { DialogButton, Field, Form, Pick, useOptions } from '../ui/form.tsx';
import { usePatient } from './patient.tsx';

interface Document {
  id: number;
  kind: string;
  title: string;
  sizeBytes: number;
  createdAt: string;
  uploadedBy: { name: string };
}

export function PatientFiles() {
  const { t, code, day, number } = useText();
  const { id } = usePatient();
  const send = useSend();
  const options = useOptions();
  const kinds = useCan()('file.medical') ? ['LAB', 'SCAN', 'REFERRAL', 'CONSENT', 'OTHER'] : ['CONSENT'];
  const files = useRead<Document[]>(`/patients/${id}/files`);
  const add = (
    <DialogButton title={t('file.add')} look="main">
      {(close) => (
        <Form<FormData>
          hasFile
          action={t('save')}
          submit={async (body) => {
            await send.mutateAsync({ path: `/patients/${id}/files`, body });
            close();
          }}
        >
          <Field label={t('title')} name="title" />
          <Pick label={t('file.kind')} name="kind" options={options('file', kinds)} />
          <Field
            label={t('file')}
            name="file"
            type="file"
            accept="application/pdf,image/jpeg,image/png"
            hint={t('file.hint')}
            wide
          />
        </Form>
      )}
    </DialogButton>
  );
  return (
    <Card title={t('files')} actions={add}>
      <Loaded from={files}>
        {(rows) => (
          <Table
            label={t('files')}
            rows={rows}
            empty={t('none')}
            columns={[
              {
                title: t('title'),
                show: (file) => (
                  <a href={`/api/files/${file.id}`} target="_blank" rel="noreferrer">
                    {file.title}
                  </a>
                ),
              },
              { title: t('file.kind'), show: (file) => code('file', file.kind) },
              { title: t('date'), show: (file) => day(file.createdAt) },
              { title: t('file.size'), show: (file) => `${number(file.sizeBytes / 1024, 0)} KB` },
              {
                title: t('actions'),
                show: (file) => (
                  <Button look="quiet" onClick={() => send.mutate({ path: `/files/${file.id}/archive` })}>
                    {t('archive')}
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
