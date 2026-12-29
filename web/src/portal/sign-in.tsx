import { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router';
import { call, queryClient, useRead } from '../lib/api.ts';
import { useText } from '../lib/language.tsx';
import type { Clinic } from '../lib/types.ts';
import { Button, Notice, Page } from '../ui/basics.tsx';
import { Door } from '../ui/door.tsx';
import { Field, Form } from '../ui/form.tsx';

export function ParentSignIn() {
  const { t } = useText();
  const navigate = useNavigate();
  const { data: clinic } = useRead<Clinic>('/clinic');
  const { ended, to = '/parent' } = (useLocation().state ?? {}) as { ended?: boolean; to?: string };
  // Null until there is a code to type. Reception may have given one before the parent came here.
  const [code, setCode] = useState<{ sentTo?: string } | null>(null);
  const phone = (
    <Field
      label={t('phone')}
      name="phone"
      type="tel"
      dir="ltr"
      autoComplete="tel"
      hint={t('parent.phone-hint')}
      wide
      autoFocus
    />
  );
  return (
    <Door>
      <Page title={t('parent.door')} note={clinic?.name}>
        {clinic?.notice && <Notice>{clinic.notice}</Notice>}
        {ended && <Notice tone="warn">{t('sign-in.ended')}</Notice>}
        {code === null ? (
          <Form<{ phone: string }>
            key="phone"
            action={t('parent.send')}
            submit={async (values) => {
              await call('POST', '/portal/code', values);
              setCode({ sentTo: values.phone });
            }}
            more={
              <Button look="quiet" onClick={() => setCode({})}>
                {t('parent.have-code')}
              </Button>
            }
          >
            {phone}
          </Form>
        ) : (
          <Form<object>
            key="code"
            action={t('sign-in')}
            submit={async (values) => {
              await call('POST', '/portal/sign-in', { phone: code.sentTo, ...values });
              queryClient.clear();
              void navigate(to, { replace: true });
            }}
            more={
              <Button look="quiet" onClick={() => setCode(null)}>
                {t(code.sentTo ? 'parent.other-phone' : 'parent.no-code')}
              </Button>
            }
          >
            {code.sentTo ? <Notice>{t('parent.sent')}</Notice> : phone}
            <Field
              label={t('sign-in.code')}
              name="code"
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={6}
              wide
              autoFocus={!!code.sentTo}
            />
          </Form>
        )}
        <p className="row">
          <Link to="/play">{t('play.open')}</Link>
          <Link to="/sign-in">{t('staff.door')}</Link>
        </p>
      </Page>
    </Door>
  );
}
