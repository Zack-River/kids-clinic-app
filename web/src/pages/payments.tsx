import { useRead, useSend } from '../lib/api.ts';
import { keyFor } from '../lib/keys.ts';
import { useText } from '../lib/language.tsx';
import { useMe } from '../lib/session.tsx';
import type { Payment } from '../lib/types.ts';
import { Badge, ButtonLink, Table } from '../ui/basics.tsx';
import { Field, Form, Pick, ReasonButton, useOptions } from '../ui/form.tsx';

/** Takes money for a visit or a bill, and shows what was paid. */
export function Payments({ path, left, payments }: { path: string; left: number; payments: Payment[] }) {
  const { t, code, day, time, number } = useText();
  const options = useOptions();
  const send = useSend();
  const { data: rules } = useRead<{ desk_refunds: boolean }>('/clinic/settings');
  const me = useMe();
  const canRefund = me.role !== 'RECEPTION' || Boolean(rules?.desk_refunds);
  return (
    <>
      {left > 0 && (
        // The key stays the same until the answer comes, so a second click cannot pay twice.
        <Form<object>
          key={payments.length}
          action={t('pay')}
          submit={(values) => send.mutateAsync({ path, body: values })}
        >
          <input type="hidden" name="requestKey" value={keyFor(`${path}:${payments.length}`)} />
          <Field label={t('amount')} name="amount" type="number" inputMode="decimal" defaultValue={left} />
          <Pick label={t('method')} name="method" options={options('method', ['CASH', 'CARD', 'TRANSFER', 'WALLET'])} />
          <Field label={t('note')} name="note" />
        </Form>
      )}
      <Table
        label={t('payments')}
        rows={payments}
        empty={t('payments.none')}
        columns={[
          { title: t('number'), show: ({ id }) => id },
          { title: t('date'), phone: 'head', show: ({ paidAt }) => `${day(paidAt)} ${time(paidAt)}` },
          { title: t('method'), show: ({ method }) => code('method', method) },
          {
            title: t('amount'),
            show: ({ amount }) => <bdi dir="ltr">{number(amount)}</bdi>,
            isNumber: true,
            phone: 'corner',
          },
          {
            title: t('actions'),
            show: (row) => (
              <div className="row">
                <ButtonLink to={`/print/receipt/${row.id}`} look="quiet">
                  {t('receipt')}
                </ButtonLink>
                {row.amount > 0 && !row.refunded && canRefund && (
                  <ReasonButton
                    title="refund"
                    look="quiet"
                    name="note"
                    send={(body) =>
                      send.mutateAsync({
                        path: `/payments/${row.id}/refund`,
                        body: { ...body, requestKey: keyFor(`refund:${row.id}`) },
                      })
                    }
                  />
                )}
                {row.refunded && <Badge>{t('refunded')}</Badge>}
              </div>
            ),
          },
        ]}
      />
    </>
  );
}
