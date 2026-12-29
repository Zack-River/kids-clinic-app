import { Outlet, useOutletContext, useParams } from 'react-router';
import { useRead } from '../lib/api.ts';
import { useText } from '../lib/language.tsx';
import { useCan } from '../lib/session.tsx';
import type { Patient, Permission } from '../lib/types.ts';
import type { Word } from '../lib/words.ts';
import { Badge, Loaded, Page, Tabs } from '../ui/basics.tsx';
import { Face } from '../ui/face.tsx';
import { BookButton } from './booking.tsx';

export const care: Permission[] = ['bed.read', 'surgery.read', 'test.read', 'bill.write'];
const tabs: [string, Word, ...Permission[]][] = [
  ['', 'patient.file', 'family.read'],
  ['/visits', 'visits', 'visit.read'],
  ['/health', 'allergies', 'allergy'],
  ['/vaccines', 'nav.vaccines', 'vaccine.read'],
  ['/growth', 'growth', 'measure'],
  ['/history', 'history', 'medical'],
  ['/files', 'files', 'family.read'],
  ['/care', 'patient.care', ...care],
];

export function PatientPage() {
  const { t, age, code, day, uses } = useText();
  const can = useCan();
  const patient = useRead<Patient>(`/patients/${useParams().id}`);
  return (
    <Loaded from={patient}>
      {(found) => (
        <Page
          title={found.fullName}
          face={<Face name={found.fullName} id={found.id} big />}
          note={
            <>
              {t('file.number')} {found.id} · {code('sex', found.sex)} · {age(found.birthDate)} ({day(found.birthDate)}){' '}
              {found.archivedAt && <Badge>{t('archived')}</Badge>}
            </>
          }
          actions={
            can('visit.write') &&
            !found.archivedAt && (
              <>
                <BookButton patient={found} walkIn />
                <BookButton patient={found} />
              </>
            )
          }
        >
          <Tabs
            label={found.fullName}
            items={tabs
              .filter(([path, , ...permissions]) => permissions.some(can) && (path !== '/growth' || uses('growth')))
              .map(([path, title]) => ({ to: `/patients/${found.id}${path}`, title: t(title) }))}
          />
          <Outlet context={found} />
        </Page>
      )}
    </Loaded>
  );
}

export const usePatient = () => useOutletContext<Patient>();
