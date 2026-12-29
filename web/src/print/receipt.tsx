import { useParams } from 'react-router';
import { useRead } from '../lib/api.ts';
import { useText } from '../lib/language.tsx';
import { doctorName } from '../lib/names.ts';
import type { ChildLine, Payment, Person } from '../lib/types.ts';
import { Loaded } from '../ui/basics.tsx';
import { Sheet } from './sheet.tsx';

interface Receipt extends Payment {
  paidSoFar: number;
  clinic: { print_footer: string };
  visit: { id: number; startsAt: string; fee: number; child: ChildLine; doctor: Person };
}

export function PrintReceipt() {
  const { t, code, day, time, number } = useText();
  const receipt = useRead<Receipt>(`/payments/${useParams().id}/receipt`);
  return (
    <Loaded from={receipt}>
      {(row) => (
        <Sheet title={`${t(row.amount < 0 ? 'receipt.refund' : 'receipt')} ${row.id}`} footer={row.clinic.print_footer}>
          <dl className="facts">
            <dt>{t('date')}</dt>
            <dd>
              {day(row.paidAt)} {time(row.paidAt)}
            </dd>
            <dt>{t('child')}</dt>
            <dd>
              {row.visit.child.fullName} ({row.visit.child.id})
            </dd>
            <dt>{t('doctor')}</dt>
            <dd>{doctorName(row.visit.doctor)}</dd>
            <dt>{t('visit.date')}</dt>
            <dd>{day(row.visit.startsAt)}</dd>
            <dt>{t('amount')}</dt>
            <dd>
              <strong>
                <bdi dir="ltr">{number(row.amount)}</bdi>
              </strong>{' '}
              ({code('method', row.method)})
            </dd>
            <dt>{t('fee')}</dt>
            <dd>{number(row.visit.fee)}</dd>
            <dt>{t('money.paid')}</dt>
            <dd>{number(row.paidSoFar)}</dd>
            <dt>{t('receipt.by')}</dt>
            <dd>{row.takenBy.name}</dd>
          </dl>
          {row.refunded && (
            <p>
              <strong>{t('refunded')}</strong>
            </p>
          )}
        </Sheet>
      )}
    </Loaded>
  );
}
