import { useParams } from 'react-router';
import { useRead } from '../lib/api.ts';
import { useText } from '../lib/language.tsx';
import { doctorName } from '../lib/names.ts';
import type { PatientLine, Prescription } from '../lib/types.ts';
import { Loaded } from '../ui/basics.tsx';
import { Sheet } from './sheet.tsx';

interface Printed extends Prescription {
  picture: string;
  link: string;
  consultation: { diagnoses: { label: string }[]; visit: { patient: PatientLine } };
}

export function PrintPrescription() {
  const { t, day, age, number, comma } = useText();
  const prescription = useRead<Printed>(`/prescriptions/${useParams().id}/print`);
  return (
    <Loaded from={prescription}>
      {(row) => {
        const { patient } = row.consultation.visit;
        return (
          <Sheet title={`${t('prescription')} ${row.id}`}>
            {row.cancelledAt && <p className="stamp">{t('cancelled')}</p>}
            <dl className="facts">
              <dt>{t('patient')}</dt>
              <dd>
                <bdi>{patient.fullName}</bdi> · <bdi>{age(patient.birthDate)}</bdi>{' '}
                {row.weightKg && <bdi>{`· ${number(Number(row.weightKg))} ${t('kg')}`}</bdi>}
              </dd>
              <dt>{t('date')}</dt>
              <dd>{day(row.createdAt)}</dd>
              <dt>{t('diagnosis')}</dt>
              <dd>{row.consultation.diagnoses.map(({ label }) => label).join(comma)}</dd>
            </dl>
            <ol className="medicines">
              {row.items.map((item) => (
                <li key={item.id}>
                  <strong dir="auto">{item.medicineName}</strong>
                  <br />
                  <bdi>{item.doseText}</bdi> · <bdi>{t('times', { n: item.timesPerDay })}</bdi> ·{' '}
                  <bdi>{t('for-days', { n: item.durationDays })}</bdi>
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
