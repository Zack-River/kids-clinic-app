import { useState } from 'react';
import { useRead } from '../lib/api.ts';
import { useText } from '../lib/language.tsx';
import { Badge, Button, Card, Loaded, Table } from '../ui/basics.tsx';

interface CatchUp {
  visits: {
    on: string;
    doses: { vaccineId: number; vaccine: string; doseNumber: number; why: string; batch: string | null }[];
  }[];
  isProven: boolean;
  plainVisits: number;
  extraWait: number;
}
const shown = 4;

/** Every missing dose in the fewest visits, with the reason for each day. */
export function CatchUpPlan({ patientId }: { patientId: number }) {
  const { t, code, day, today } = useText();
  const plan = useRead<CatchUp>(`/patients/${patientId}/vaccines/plan`);
  const [all, setAll] = useState(false);
  return (
    <Loaded from={plan}>
      {({ visits, plainVisits, extraWait, isProven }) =>
        visits.length > 0 && (
          <Card title={t('catch-up')}>
            <p>
              {plainVisits > visits.length
                ? t('catch-up.saves', { visits: visits.length, plain: plainVisits, days: extraWait })
                : t('catch-up.same', { visits: visits.length })}{' '}
              {isProven && <Badge tone="good">{t('catch-up.proven')}</Badge>}
            </p>
            <Table
              label={t('catch-up')}
              empty=""
              rows={(all ? visits : visits.slice(0, shown)).map((visit) => ({ ...visit, id: visit.on }))}
              columns={[
                {
                  title: t('date'),
                  show: ({ on }) => <strong>{on === today() ? t('today') : day(on)}</strong>,
                },
                {
                  title: t('catch-up.doses'),
                  phone: 'whole',
                  show: ({ doses }) => (
                    <ul className="lines">
                      {doses.map((dose) => (
                        <li key={dose.vaccineId}>
                          {dose.vaccine} · {t('dose')} {dose.doseNumber}{' '}
                          <small className="muted">
                            {code('why', dose.why)}
                            {dose.batch && (
                              <>
                                {' · '}
                                {t('batch')} <bdi dir="ltr">{dose.batch}</bdi>
                              </>
                            )}
                          </small>
                        </li>
                      ))}
                    </ul>
                  ),
                },
              ]}
            />
            {visits.length > shown && (
              <Button look="quiet" onClick={() => setAll(!all)}>
                {all ? t('catch-up.less') : t('catch-up.all', { all: visits.length })}
              </Button>
            )}
            <p className="muted">{t('catch-up.note')}</p>
          </Card>
        )
      }
    </Loaded>
  );
}
