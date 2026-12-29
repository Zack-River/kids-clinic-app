import { useState } from 'react';
import { useRead, useSend } from '../lib/api.ts';
import { type Language, useText } from '../lib/language.tsx';
import { useCan } from '../lib/session.tsx';
import type { Child, Guardian } from '../lib/types.ts';
import { Badge, Button, Card, Loaded, Table } from '../ui/basics.tsx';
import { Dialog, DialogButton, Field, Form, Pick, useOptions } from '../ui/form.tsx';
import { useChild } from './child.tsx';
import { bloodTypes, PersonFields } from './children.tsx';

interface Consent {
  id: number;
  guardianId: number;
  purpose: 'CARE_RECORD' | 'REMINDERS';
  givenAt: string;
  withdrawnAt: string | null;
  recordedBy: { name: string } | null;
}

export function ChildOverview() {
  const { t, code } = useText();
  const child = useChild();
  const can = useCan()('family.write');
  const send = useSend();
  return (
    <>
      <Card title={t('guardians')} actions={can && <AddGuardian child={child} />}>
        <Table
          label={t('guardians')}
          rows={child.guardians}
          empty={t('none')}
          columns={[
            {
              title: t('name'),
              show: (one) => (
                <>
                  <strong>{one.fullName}</strong> {one.primary && <Badge tone="info">{t('guardian.main')}</Badge>}
                </>
              ),
            },
            { title: t('relationship'), show: (one) => code('relationship', one.relationship) },
            {
              title: t('phone'),
              show: (one) => <bdi dir="ltr">{[one.phone, one.secondPhone].filter(Boolean).join(' / ') || '–'}</bdi>,
            },
            { title: t('address'), show: (one) => one.address ?? '–' },
            {
              title: t('actions'),
              show: (one) =>
                can && (
                  <div className="row">
                    <EditGuardian guardian={one} />
                    {!one.primary && (
                      <Button
                        look="quiet"
                        onClick={() =>
                          send.mutate({
                            method: 'PATCH',
                            path: `/children/${child.id}/guardians/${one.id}`,
                            body: { primary: true },
                          })
                        }
                      >
                        {t('guardian.make-main')}
                      </Button>
                    )}
                    {one.phone && <PortalCode guardian={one} />}
                  </div>
                ),
            },
          ]}
        />
      </Card>
      <Consents child={child} />
      {can && (
        <Card title={t('child.details')}>
          <EditChild key={child.version} child={child} />
        </Card>
      )}
    </>
  );
}

function AddGuardian({ child }: { child: Child }) {
  const { t } = useText();
  const send = useSend();
  return (
    <DialogButton title={t('guardian.add')}>
      {(close) => (
        <Form<{ guardian: object }>
          action={t('save')}
          submit={async ({ guardian }) => {
            await send.mutateAsync({ path: `/children/${child.id}/guardians`, body: guardian });
            close();
          }}
        >
          <PersonFields />
        </Form>
      )}
    </DialogButton>
  );
}

function EditGuardian({ guardian }: { guardian: Guardian }) {
  const { t } = useText();
  const send = useSend();
  return (
    <DialogButton title={t('edit')} look="quiet">
      {(close) => (
        <Form<object>
          action={t('save')}
          submit={async (values) => {
            await send.mutateAsync({
              method: 'PATCH',
              path: `/guardians/${guardian.id}`,
              body: { ...values, version: guardian.version },
            });
            close();
          }}
        >
          <Field label={t('guardian.name')} name="fullName" defaultValue={guardian.fullName} />
          <Field label={t('phone')} name="phone" type="tel" dir="ltr" defaultValue={guardian.phone ?? ''} />
          <Field
            label={t('phone.second')}
            name="secondPhone"
            type="tel"
            dir="ltr"
            defaultValue={guardian.secondPhone ?? ''}
            clears
          />
          <Field label={t('address')} name="address" defaultValue={guardian.address ?? ''} clears />
        </Form>
      )}
    </DialogButton>
  );
}

/** A code to read out to a parent who cannot receive one. */
function PortalCode({ guardian }: { guardian: Guardian }) {
  const { t } = useText();
  const send = useSend<{ code: string; minutes: number }>();
  const [answer, setAnswer] = useState<{ code: string; minutes: number } | null>(null);
  return (
    <>
      <Button
        look="quiet"
        busy={send.isPending}
        onClick={async () => setAnswer(await send.mutateAsync({ path: `/guardians/${guardian.id}/portal-code` }))}
      >
        {t('portal.code')}
      </Button>
      {answer && (
        <Dialog title={t('portal.code')} onClose={() => setAnswer(null)}>
          <p className="big-code" dir="ltr">
            {answer.code}
          </p>
          <p>{t('portal.code.note', { n: answer.minutes })}</p>
        </Dialog>
      )}
    </>
  );
}

function Consents({ child }: { child: Child }) {
  const { t, code, day, language } = useText();
  const can = useCan()('family.write');
  const send = useSend();
  const options = useOptions();
  const consents = useRead<Consent[]>(`/children/${child.id}/consents`);
  const { data: wording } = useRead<Record<string, Record<Language, string>>>('/consent-wording');
  const nameOf = (id: number) => child.guardians.find((one) => one.id === id)?.fullName ?? '–';
  const agree = (
    <DialogButton title={t('consent.add')}>
      {(close) => (
        <Form<object>
          action={t('save')}
          submit={async (values) => {
            await send.mutateAsync({ path: `/children/${child.id}/consents`, body: values });
            close();
          }}
        >
          <Pick
            label={t('guardian')}
            name="guardianId"
            isNumber
            options={child.guardians
              .filter((one) => one.canConsent)
              .map((one) => ({ value: one.id, title: one.fullName }))}
          />
          <Pick label={t('consent.for')} name="purpose" options={options('consent', ['CARE_RECORD', 'REMINDERS'])} />
          <div className="wide muted">
            {wording &&
              (['CARE_RECORD', 'REMINDERS'] as const).map((purpose) => (
                <p key={purpose}>
                  <strong>{code('consent', purpose)}:</strong> {wording[purpose][language]}
                </p>
              ))}
          </div>
        </Form>
      )}
    </DialogButton>
  );
  return (
    <Card title={t('consents')} actions={can && agree}>
      <Loaded from={consents}>
        {(rows) => (
          <Table
            label={t('consents')}
            rows={rows}
            empty={t('consent.none')}
            columns={[
              { title: t('consent.for'), show: (one) => code('consent', one.purpose) },
              { title: t('guardian'), show: (one) => nameOf(one.guardianId) },
              { title: t('date'), show: (one) => day(one.givenAt) },
              {
                title: t('state'),
                phone: 'corner',
                show: (one) =>
                  one.withdrawnAt ? (
                    <Badge>
                      {t('consent.ended')} {day(one.withdrawnAt)}
                    </Badge>
                  ) : (
                    <Badge tone="good">{t('consent.on')}</Badge>
                  ),
              },
              {
                title: t('actions'),
                show: (one) =>
                  can &&
                  !one.withdrawnAt && (
                    <Button look="quiet" onClick={() => send.mutate({ path: `/consents/${one.id}/withdraw` })}>
                      {t('consent.withdraw')}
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

function EditChild({ child }: { child: Child }) {
  const { t } = useText();
  const options = useOptions();
  const send = useSend();
  return (
    <>
      <Form<object>
        action={t('save')}
        submit={(values) =>
          send.mutateAsync({
            method: 'PATCH',
            path: `/children/${child.id}`,
            body: { ...values, version: child.version },
          })
        }
      >
        <Field label={t('child.name')} name="fullName" defaultValue={child.fullName} />
        <Field label={t('birth-date')} name="birthDate" type="date" defaultValue={child.birthDate.slice(0, 10)} />
        <Pick label={t('sex')} name="sex" defaultValue={child.sex} options={options('sex', ['FEMALE', 'MALE'])} />
        <Pick
          label={t('blood')}
          name="bloodType"
          defaultValue={child.bloodType ?? ''}
          empty={t('unknown')}
          options={bloodTypes}
        />
      </Form>
      <DialogButton title={t(child.archivedAt ? 'restore' : 'archive')} look="quiet">
        {(close) => (
          <Form
            action={t(child.archivedAt ? 'restore' : 'archive')}
            submit={async () => {
              await send.mutateAsync({
                path: `/children/${child.id}/archive`,
                body: { archived: !child.archivedAt, version: child.version },
              });
              close();
            }}
          >
            <p className="wide">{t('archive.note')}</p>
          </Form>
        )}
      </DialogButton>
    </>
  );
}
