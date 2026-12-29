import { useState } from 'react';
import { useRead, useSend } from '../lib/api.ts';
import { useText } from '../lib/language.tsx';
import { useMe } from '../lib/session.tsx';
import type { Clinic } from '../lib/types.ts';
import { Badge, Button, Card, Notice, Page } from '../ui/basics.tsx';
import { DialogButton, Field, Form } from '../ui/form.tsx';

export function AccountPage() {
  const { t, code } = useText();
  const me = useMe();
  const send = useSend();
  const { data: clinic } = useRead<Clinic>('/clinic');
  const [saved, setSaved] = useState(false);
  return (
    <Page title={t('account')} note={`${me.name} · ${code('role', me.role)}`}>
      {me.mustChangePassword && <Notice tone="warn">{t('password.first')}</Notice>}
      {clinic?.demo ? (
        <Notice>{t('demo.staff')}</Notice>
      ) : (
        <>
          <Card title={t('password.change')}>
            {saved && <Notice tone="good">{t('password.changed')}</Notice>}
            <Form<object>
              action={t('save')}
              resets
              submit={async (body) => {
                await send.mutateAsync({ path: '/auth/password', body });
                setSaved(true);
              }}
            >
              <Field label={t('password.current')} name="current" type="password" autoComplete="current-password" />
              <Field
                label={t('password.next')}
                name="next"
                type="password"
                autoComplete="new-password"
                hint={t('password.hint')}
              />
            </Form>
          </Card>
          {!me.mustChangePassword && <TwoStep isOn={me.hasTwoStep} />}
        </>
      )}
    </Page>
  );
}

function TwoStep({ isOn }: { isOn: boolean }) {
  const { t } = useText();
  const send = useSend<{ secret: string; picture: string }>();
  const [setup, setSetup] = useState<{ secret: string; picture: string } | null>(null);
  return (
    <Card title={t('two-step')} actions={<Badge tone={isOn ? 'good' : 'warn'}>{t(isOn ? 'on' : 'off')}</Badge>}>
      <p>{t('two-step.note')}</p>
      {isOn ? (
        <DialogButton title={t('two-step.stop')}>
          {(close) => (
            <Form<object>
              action={t('two-step.stop')}
              look="danger"
              submit={async (body) => {
                await send.mutateAsync({ path: '/auth/two-step/stop', body });
                close();
              }}
            >
              <Field label={t('password')} name="password" type="password" autoComplete="current-password" wide />
            </Form>
          )}
        </DialogButton>
      ) : setup ? (
        <Form<object>
          action={t('two-step.confirm')}
          submit={async (body) => {
            await send.mutateAsync({ path: '/auth/two-step/confirm', body });
            setSetup(null);
          }}
        >
          <div className="wide">
            <p>{t('two-step.scan')}</p>
            <img src={setup.picture} alt={t('two-step.scan')} width="180" height="180" />
            <p>
              <code dir="ltr">{setup.secret}</code>
            </p>
          </div>
          <Field label={t('sign-in.code')} name="code" inputMode="numeric" autoComplete="one-time-code" maxLength={6} />
        </Form>
      ) : (
        <Button look="main" onClick={async () => setSetup(await send.mutateAsync({ path: '/auth/two-step' }))}>
          {t('two-step.start')}
        </Button>
      )}
    </Card>
  );
}
