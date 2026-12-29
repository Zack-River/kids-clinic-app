import { useParams } from 'react-router';
import { useRead } from '../lib/api.ts';
import { useText } from '../lib/language.tsx';
import { doctorName } from '../lib/names.ts';
import type { ChildLine, Prescription } from '../lib/types.ts';
import { Loaded } from '../ui/basics.tsx';
import { Sheet } from './sheet.tsx';

interface Printed extends Prescription {
  picture: string;
  link: string;
  clinic: { print_footer: string };
  consultation: { diagnoses: { label: string }[]; visit: { child: ChildLine } };
}

export function PrintPrescription() {
  const { t, day, age, number } = useText();
  const prescription = useRead<Printed>(`/prescriptions/${useParams().id}/print`);
  return (
    <Loaded from={prescription}>
      {(row) => {
        const { child } = row.consultation.visit;
        return (
          <Sheet title={`${t('prescription')} ${row.id}`} footer={row.clinic.print_footer}>
            {row.cancelledAt && <p className="stamp">{t('cancelled')}</p>}
            <dl className="facts">
              <dt>{t('child')}</dt>
              <dd>
                {child.fullName} · {age(child.birthDate)}{' '}
                {row.weightKg && `· ${number(Number(row.weightKg))} ${t('kg')}`}
              </dd>
              <dt>{t('date')}</dt>
              <dd>{day(row.createdAt)}</dd>
              <dt>{t('diagnosis')}</dt>
              <dd>{row.consultation.diagnoses.map(({ label }) => label).join('، ')}</dd>
            </dl>
            <ol className="medicines">
              {row.items.map((item) => (
                <li key={item.id}>
                  <strong dir="auto">{item.medicineName}</strong>
                  <br />
                  <bdi>{item.doseText}</bdi>، {t('times', { n: item.timesPerDay })}،{' '}
                  {t('for-days', { n: item.durationDays })}
                  {item.instructions && (
                    <>
                      <br />
                      {item.instructions}
                    </>
                  )}
                </li>
              ))}
            </ol>
            {row.note && <p className="lines">{row.note}</p>}
            <div className="signature">
              <div>
                <p>{doctorName(row.doctor)}</p>
                {row.doctor.licenseNumber && (
                  <p>
                    {t('staff.license')}: {row.doctor.licenseNumber}
                  </p>
                )}
                <p className="line-to-sign">{t('signature')}</p>
              </div>
              <figure>
                <img src={row.picture} alt={t('verify')} width="110" height="110" />
                <figcaption>{t('verify.scan')}</figcaption>
              </figure>
            </div>
          </Sheet>
        );
      }}
    </Loaded>
  );
}
