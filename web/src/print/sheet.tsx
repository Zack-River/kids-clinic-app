import type { ReactNode } from 'react';
import { useNavigate } from 'react-router';
import { useRead } from '../lib/api.ts';
import { useText } from '../lib/language.tsx';
import type { Clinic } from '../lib/types.ts';
import { Button, Page } from '../ui/basics.tsx';

/** One sheet of paper: the clinic on top, and buttons that never reach the printer. */
export function Sheet({ title, footer, children }: { title: string; footer?: string; children: ReactNode }) {
  const { t } = useText();
  const navigate = useNavigate();
  const { data: clinic } = useRead<Clinic>('/clinic');
  return (
    <main className="sheet">
      <div className="row no-print">
        <Button look="main" onClick={() => window.print()}>
          {t('print')}
        </Button>
        <Button onClick={() => navigate(-1)}>{t('back')}</Button>
      </div>
      <div className="letterhead">
        <strong>{clinic?.name}</strong>
        <span>
          {clinic?.address} <bdi dir="ltr">{clinic?.phone}</bdi>
        </span>
      </div>
      <Page title={title}>{children}</Page>
      <footer>
        {footer}
        {clinic?.demo && <p>{t('demo.bar')}</p>}
      </footer>
    </main>
  );
}
