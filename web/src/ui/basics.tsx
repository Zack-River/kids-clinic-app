import { type ButtonHTMLAttributes, type ReactNode, useEffect } from 'react';
import { Link, NavLink } from 'react-router';
import type { ApiError } from '../lib/api.ts';
import { useText } from '../lib/language.tsx';
import type { VisitStatus } from '../lib/types.ts';

type Look = 'main' | 'plain' | 'danger' | 'quiet';

export function Button({
  look = 'plain',
  busy,
  children,
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & { look?: Look; busy?: boolean }) {
  return (
    <button type="button" {...rest} className={`button ${look}`} disabled={rest.disabled || busy} aria-busy={busy}>
      {children}
    </button>
  );
}

export const ButtonLink = ({ to, look = 'plain', children }: { to: string; look?: Look; children: ReactNode }) => (
  <Link to={to} className={`button ${look}`}>
    {children}
  </Link>
);

/** The heading of a page, which is also the title of the browser tab. */
export function Page({
  title,
  note,
  actions,
  face,
  children,
}: {
  title: string;
  note?: ReactNode;
  actions?: ReactNode;
  /** A picture: beside the title for a person, or at the end of the band. */
  face?: ReactNode;
  children: ReactNode;
}) {
  useEffect(() => {
    document.title = title;
  }, [title]);
  return (
    <>
      <header className="page-head">
        <div className="title">
          {face}
          <div>
            <h1>{title}</h1>
            {note && <p className="muted">{note}</p>}
          </div>
        </div>
        {actions && <div className="row">{actions}</div>}
      </header>
      {children}
    </>
  );
}

export const Card = ({
  title,
  actions,
  children,
  id,
}: {
  title?: string;
  actions?: ReactNode;
  children: ReactNode;
  id?: string;
}) => (
  <section className="card" id={id}>
    {(title || actions) && (
      <div className="card-head">
        {title && <h2>{title}</h2>}
        {actions && <div className="row">{actions}</div>}
      </div>
    )}
    {children}
  </section>
);

export type Tone = 'good' | 'warn' | 'bad' | 'info' | 'calm';
export const Badge = ({ tone = 'calm', children }: { tone?: Tone; children: ReactNode }) => (
  <span className={`badge ${tone}`}>{children}</span>
);

const statusTone: Record<VisitStatus, Tone> = {
  REQUESTED: 'warn',
  SCHEDULED: 'info',
  CHECKED_IN: 'warn',
  WITH_DOCTOR: 'info',
  COMPLETED: 'good',
  CANCELLED: 'calm',
  NO_SHOW: 'bad',
};
export function StatusBadge({ status }: { status: VisitStatus }) {
  const { code } = useText();
  return <Badge tone={statusTone[status]}>{code('status', status)}</Badge>;
}

export const Notice = ({ tone = 'info', children }: { tone?: Tone; children: ReactNode }) => (
  <div className={`notice ${tone}`} role={tone === 'bad' ? 'alert' : 'status'}>
    {children}
  </div>
);

export function Loading() {
  const { t } = useText();
  return (
    <p className="muted pad" role="status">
      {t('loading')}
    </p>
  );
}

export function Failure({ error }: { error: ApiError }) {
  const { code, t } = useText();
  return (
    <Notice tone="bad">
      {code('error', error.code)}
      {typeof error.details.reference === 'string' && ` (${t('reference')}: ${error.details.reference.slice(0, 8)})`}
    </Notice>
  );
}

/** Shows an answer once it is here, or says what went wrong. */
export function Loaded<T>({
  from,
  children,
}: {
  from: { data?: T; error: ApiError | null };
  children: (data: T) => ReactNode;
}) {
  if (from.data !== undefined) return children(from.data);
  return from.error ? <Failure error={from.error} /> : <Loading />;
}

export interface Column<T> {
  title: string;
  show: (row: T) => ReactNode;
  /** Lines numbers up. */
  isNumber?: boolean;
}

/** A table that becomes a list of cards on a phone, so nothing scrolls sideways. */
export function Table<T extends { id: number | string }>({
  rows,
  columns,
  empty,
  label,
}: {
  rows: T[];
  columns: Column<T>[];
  empty: string;
  label: string;
}) {
  if (!rows.length) return <p className="muted pad">{empty}</p>;
  return (
    <table aria-label={label}>
      <thead>
        <tr>
          {columns.map(({ title, isNumber }) => (
            <th key={title} scope="col" className={isNumber ? 'number' : undefined}>
              {title}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {rows.map((row) => (
          <tr key={row.id}>
            {columns.map(({ title, show, isNumber }) => (
              <td key={title} data-title={title} className={isNumber ? 'number' : undefined}>
                {show(row)}
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/** Links that look like tabs, so each tab has its own address. */
export const Tabs = ({ items, label }: { items: { to: string; title: string }[]; label: string }) => (
  <nav className="tabs" aria-label={label}>
    {items.map(({ to, title }) => (
      <NavLink key={to} to={to} end replace>
        {title}
      </NavLink>
    ))}
  </nav>
);
