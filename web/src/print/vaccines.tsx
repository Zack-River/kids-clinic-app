import { useParams } from 'react-router';
import { useRead } from '../lib/api.ts';
import { useText } from '../lib/language.tsx';
import type { Patient, DueDose, GivenDose } from '../lib/types.ts';
import { Loaded, Table } from '../ui/basics.tsx';
import { Sheet } from './sheet.tsx';

export function PrintVaccines() {
  const { t, day } = useText();
  const { id } = useParams();
  const patient = useRead<Patient>(`/patients/${id}`);
  const card = useRead<{ given: GivenDose[]; due: DueDose[] }>(`/patients/${id}/vaccines`);
  return (
    <Loaded from={patient}>
      {({ fullName, birthDate }) => (
        <Loaded from={card}>
          {({ given, due }) => (
            <Sheet title={t('vaccine.card')}>
              <p>
                <strong>{fullName}</strong> · {t('birth-date')}: {day(birthDate)}
              </p>
              <h2>{t('vaccine.given')}</h2>
              <Table
                label={t('vaccine.given')}
                rows={given.filter(({ voidedAt }) => !voidedAt)}
                empty={t('none')}
                columns={[
                  { title: t('vaccine'), show: (dose) => dose.vaccine.name },
                  { title: t('dose'), show: (dose) => dose.doseNumber },
                  { title: t('date'), show: (dose) => day(dose.givenOn) },
                  {
                    title: t('batch'),
                    show: (dose) =>
                      dose.givenElsewhere ? t('vaccine.elsewhere') : <bdi dir="ltr">{dose.batch?.batchNumber}</bdi>,
                  },
                ]}
              />
              <h2>{t('vaccine.next')}</h2>
              <Table
                label={t('vaccine.next')}
                rows={due.map((dose) => ({ ...dose, id: dose.scheduleId }))}
                empty={t('vaccine.complete')}
                columns={[
                  { title: t('vaccine'), show: (dose) => dose.vaccine },
                  { title: t('dose'), show: (dose) => dose.doseNumber },
                  { title: t('vaccine.due'), show: (dose) => day(dose.dueOn) },
                ]}
              />
            </Sheet>
          )}
        </Loaded>
      )}
    </Loaded>
  );
}
