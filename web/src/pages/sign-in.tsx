import { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router';
import { call, queryClient, useRead } from '../lib/api.ts';
import { useText } from '../lib/language.tsx';
import type { Clinic } from '../lib/types.ts';
import { Notice, Page } from '../ui/basics.tsx';
import { Door } from '../ui/door.tsx';
import { Field, Form } from '../ui/form.tsx';

export function SignInPage() {
  const { t } = useText();
  const { data: clinic } = useRead<Clinic>('/clinic');
  const navigate = useNavigate();
  const { back = '/', ended } = (useLocation().state ?? {}) as { back?: string; ended?: boolean };
  const [ticket, setTicket] = useState<string | null>(null);

  const enter = (to: string) => {
    queryClient.clear();
    void navigate(to, { replace: true });
  };
  async function signIn(values: object) {
    const answer = await call<{ twoStep: boolean; ticket?: string }>('POST', '/auth/sign-in', values);
    if (answer.twoStep) setTicket(answer.ticket!);
    else enter(back);
  }

  return (
    <Door>
      <Page title={clinic?.name ?? t('app')} note={t('sign-in.note')}>
        {ended && <Notice tone="warn">{t('sign-in.ended')}</Notice>}
        {ticket ? (
          <Form
            key="code"
            action={t('sign-in')}
            submit={async (values: object) => {
              await call('POST', '/auth/second-step', { ...values, ticket });
              enter(back);
            }}
          >
            <Field
              label={t('sign-in.code')}
              name="code"
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={6}
              autoFocus
              wide
            />
          </Form>
        ) : (
          <Form key="password" action={t('sign-in')} submit={signIn}>
            <Field label={t('username')} name="username" autoComplete="username" autoCapitalize="none" wide />
            <Field label={t('password')} name="password" type="password" autoComplete="current-password" wide />
          </Form>
        )}
        <p className="row">
          <Link to="/parent/sign-in">{t('parent.door')}</Link>
          <Link to="/queue">{t('queue')}</Link>
        </p>
      </Page>
    </Door>
  );
}
