import { useEffect } from 'react';
import { useRouteError } from 'react-router';
import { useText } from '../lib/language.tsx';
import { Button, Card } from './basics.tsx';

/** Stands in for a page that failed to draw. What was saved is safe, so the way on is to load the page again. */
export function Broken() {
  const { t } = useText();
  const error = useRouteError();
  useEffect(() => console.error(error), [error]);
  return (
    <main className="alone" role="alert">
      <Card>
        <h1>{t('broken')}</h1>
        <p>{t('broken.note')}</p>
        <div className="row">
          <Button look="main" onClick={() => location.reload()}>
            {t('broken.again')}
          </Button>
          <Button onClick={() => location.assign('/')}>{t('broken.home')}</Button>
        </div>
      </Card>
    </main>
  );
}
