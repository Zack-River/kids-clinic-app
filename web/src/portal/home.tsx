import { Link } from 'react-router';
import { useText } from '../lib/language.tsx';
import { Page } from '../ui/basics.tsx';
import { Face } from '../ui/face.tsx';
import { Mark } from '../ui/giraffe.tsx';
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
              <Face name={child.fullName} id={child.id} big />
              <span>
                <strong>{child.fullName}</strong>
                <small>{age(child.birthDate)}</small>
              </span>
            </Link>
          </li>
        ))}
      </ul>
      <p className="invite">
        <Mark />
        <span>
          <strong>{t('play.invite')}</strong>
          <Link to="/play">{t('play.open')}</Link>
        </span>
      </p>
      {!children.length && <p className="muted">{t('none')}</p>}
    </Page>
  );
}
