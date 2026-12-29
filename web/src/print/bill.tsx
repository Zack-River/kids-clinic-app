import { useParams } from 'react-router';
import { useRead } from '../lib/api.ts';
import { useText } from '../lib/language.tsx';
import type { Bill } from '../pages/bills.tsx';
import { Loaded, Table } from '../ui/basics.tsx';
import { Sheet } from './sheet.tsx';

export function PrintBill() {
  const { t, code, day, number } = useText();
  const bill = useRead<Bill>(`/bills/${useParams().id}`);
  return (
    <Loaded from={bill}>
      {(one) => (
        <Sheet title={`${t('bill')} ${one.id}`}>
          <dl className="facts">
            <dt>{t('patient')}</dt>
            <dd>
              {one.patient.fullName} ({one.patient.id})
            </dd>
            <dt>{t('date')}</dt>
            <dd>{day(one.issuedAt ?? one.createdAt)}</dd>
            {one.policy && (
              <>
                <dt>{t('insurer')}</dt>
                <dd>{one.policy.insurer.name}</dd>
              </>
            )}
          </dl>
          <Table
            label={t('bill.lines')}
            rows={one.lines.map((line, id) => ({ ...line, id }))}
            empty={t('bill.no-lines')}
            columns={[
              { title: t('title'), show: (line) => <bdi>{line.title}</bdi> },
              { title: t('entry.type'), show: (line) => code('bill-line', line.kind) },
              { title: t('count'), show: (line) => number(line.quantity), isNumber: true },
              { title: t('price'), show: (line) => number(line.price), isNumber: true },
              { title: t('amount'), show: (line) => number(line.sum), isNumber: true },
            ]}
          />
          <dl className="facts">
            <dt>{t('bill.total')}</dt>
            <dd>{number(one.total)}</dd>
            <dt>{t('bill.insurer-share')}</dt>
            <dd>{number(one.insurerShare)}</dd>
            <dt>{t('money.paid')}</dt>
            <dd>{number(one.paid)}</dd>
            <dt>{t('money.left')}</dt>
            <dd>
              <strong>{number(one.left)}</strong>
            </dd>
          </dl>
        </Sheet>
      )}
    </Loaded>
  );
}
