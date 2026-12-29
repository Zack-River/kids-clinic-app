import { Link } from 'react-router';
import { useText } from '../lib/language.tsx';
import { Page } from '../ui/basics.tsx';
import { useParent } from './shell.tsx';

export function ParentHome() {
  const { t, age } = useText();
  const { name, children } = useParent();
  return (
    <Page title={t('parent.hello', { name })}>
      <ul className="children">
        {children.map((child) => (
          <li key={child.id}>
            <Link to={`/parent/children/${child.id}`}>
              <strong>{child.fullName}</strong>
              <span>{age(child.birthDate)}</span>
            </Link>
          </li>
        ))}
      </ul>
      {!children.length && <p className="muted">{t('none')}</p>}
    </Page>
  );
}
