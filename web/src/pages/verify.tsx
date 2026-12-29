import { useParams } from 'react-router';
import { useRead } from '../lib/api.ts';
import { LanguageSwitch, useText } from '../lib/language.tsx';
import { Loaded, Notice, Page } from '../ui/basics.tsx';

interface Answer {
  state: 'valid' | 'dispensed' | 'cancelled';
  number: number;
  writtenOn: string;
  doctor: string;
  medicines: number;
  clinic: string;
}

/** What a pharmacist sees after scanning the code. */
export function VerifyPage() {
  const { t, code, day } = useText();
  const answer = useRead<Answer>(`/verify/${useParams().code}`);
  return (
    <main className="door">
      <div className="door-top">
        <LanguageSwitch />
      </div>
      <Page title={t('verify')}>
        <Loaded from={answer}>
          {(found) => (
            <>
              <Notice tone={found.state === 'valid' ? 'good' : 'bad'}>{code('verify', found.state)}</Notice>
              <dl className="facts">
                <dt>{t('clinic')}</dt>
                <dd>{found.clinic}</dd>
                <dt>{t('doctor')}</dt>
                <dd>{found.doctor}</dd>
                <dt>{t('number')}</dt>
                <dd>{found.number}</dd>
                <dt>{t('date')}</dt>
                <dd>{day(found.writtenOn)}</dd>
                <dt>{t('medicines.count')}</dt>
                <dd>{found.medicines}</dd>
              </dl>
            </>
          )}
        </Loaded>
      </Page>
    </main>
  );
}
