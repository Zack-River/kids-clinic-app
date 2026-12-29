import { Outlet, useOutletContext, useParams } from 'react-router';
import { useRead } from '../lib/api.ts';
import { useText } from '../lib/language.tsx';
import { useCan } from '../lib/session.tsx';
import type { Child, Permission } from '../lib/types.ts';
import type { Word } from '../lib/words.ts';
import { Badge, Loaded, Page, Tabs } from '../ui/basics.tsx';
import { Face } from '../ui/face.tsx';
import { BookButton } from './booking.tsx';

const tabs: [string, Word, Permission][] = [
  ['', 'child.file', 'family.read'],
  ['/visits', 'visits', 'visit.read'],
  ['/health', 'allergies', 'allergy'],
  ['/vaccines', 'nav.vaccines', 'vaccine.read'],
  ['/growth', 'growth', 'measure'],
  ['/history', 'history', 'medical'],
  ['/files', 'files', 'family.read'],
];

export function ChildPage() {
  const { t, age, code, day } = useText();
  const can = useCan();
  const child = useRead<Child>(`/children/${useParams().id}`);
  return (
    <Loaded from={child}>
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
                <BookButton child={found} walkIn />
                <BookButton child={found} />
              </>
            )
          }
        >
          <Tabs
            label={found.fullName}
            items={tabs
              .filter(([, , permission]) => can(permission))
              .map(([path, title]) => ({ to: `/children/${found.id}${path}`, title: t(title) }))}
          />
          <Outlet context={found} />
        </Page>
      )}
    </Loaded>
  );
}

export const useChild = () => useOutletContext<Child>();
