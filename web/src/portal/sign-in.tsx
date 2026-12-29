import { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router';
import { call, queryClient, useRead } from '../lib/api.ts';
import { LanguageSwitch, useText } from '../lib/language.tsx';
import type { Clinic } from '../lib/types.ts';
import { Button, Notice, Page } from '../ui/basics.tsx';
import { Field, Form } from '../ui/form.tsx';

export function ParentSignIn() {
  const { t } = useText();
  const navigate = useNavigate();
  const { data: clinic } = useRead<Clinic>('/clinic');
  const { ended } = (useLocation().state ?? {}) as { ended?: boolean };
  const [phone, setPhone] = useState<string | null>(null);
  return (
    <main className="door">
      <div className="door-top">
        <LanguageSwitch />
      </div>
      <Page title={t('parent.door')} note={clinic?.name}>
        {ended && <Notice tone="warn">{t('sign-in.ended')}</Notice>}
        {phone === null ? (
          <Form<{ phone: string }>
            action={t('parent.send')}
            submit={async (values) => {
              await call('POST', '/portal/code', values);
              setPhone(values.phone);
            }}
          >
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
          </Form>
        ) : (
          <Form<object>
            action={t('sign-in')}
            submit={async (values) => {
              await call('POST', '/portal/sign-in', { ...values, phone });
              queryClient.clear();
              void navigate('/parent', { replace: true });
            }}
            more={
              <Button look="quiet" onClick={() => setPhone(null)}>
                {t('parent.other-phone')}
              </Button>
            }
          >
            <Notice>{t('parent.sent')}</Notice>
            <Field
              label={t('sign-in.code')}
              name="code"
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={6}
              wide
              autoFocus
            />
          </Form>
        )}
        <p>
          <Link to="/sign-in">{t('staff.door')}</Link>
        </p>
      </Page>
    </main>
  );
}
