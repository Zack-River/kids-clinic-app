import { type ButtonHTMLAttributes, type ReactNode, useEffect, useRef } from 'react';
import { Link, NavLink, useLocation } from 'react-router';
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
  const { code, t, day } = useText();
  return (
    <Notice tone="bad">
      {code('error', error.code)}
      {typeof error.details.from === 'string' && ` ${t('error.from', { day: day(error.details.from) })}`}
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
  /** Its place on a phone, where a row is a card: the heading, the corner beside it, or a line of its own.
   *  The first column is the heading unless another one is. Everything else stands two to a line. */
  phone?: 'head' | 'corner' | 'whole';
}

/** Nothing to say about a row. A phone leaves these out. */
const isBlank = (value: ReactNode) =>
  value === null || value === undefined || typeof value === 'boolean' || value === '' || value === '–';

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
  const { t } = useText();
  if (!rows.length) return <p className="muted pad">{empty}</p>;
  const head = Math.max(
    0,
    columns.findIndex(({ phone }) => phone === 'head'),
  );
  const places = columns.map(({ title, phone }, index) =>
    index === head ? 'head' : title === t('actions') ? 'actions' : (phone ?? 'pair'),
  );
  return (
    <table aria-label={label} className={columns.length > 6 ? 'many' : undefined}>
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
            {columns.map(({ title, show, isNumber }, index) => {
              const value = show(row);
              const look = [places[index], isNumber && 'number', isBlank(value) && 'blank'].filter(Boolean).join(' ');
              return (
                <td key={title} data-title={title} className={look}>
                  {value}
                </td>
              );
            })}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/** Links that look like tabs, so each tab has its own address. On a phone they slide, and the open one stays in view. */
export function Tabs({ items, label }: { items: { to: string; title: string }[]; label: string }) {
  const { pathname } = useLocation();
  const nav = useRef<HTMLElement>(null);
  useEffect(() => {
    nav.current?.querySelector('.active')?.scrollIntoView({ block: 'nearest', inline: 'center' });
  }, [pathname]);
  return (
    <nav ref={nav} className="tabs" aria-label={label}>
      {items.map(({ to, title }) => (
        <NavLink key={to} to={to} end replace>
          {title}
        </NavLink>
      ))}
    </nav>
  );
}
