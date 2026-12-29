import type { ReactNode } from 'react';

/** The first letter of a name on its own colour. The name stands beside it, so screen readers pass over this. */
export const Face = ({ name, id, big }: { name: string; id: number; big?: boolean }) => (
  <span className={`face f${id % 5}${big ? ' big' : ''}`} aria-hidden="true">
    {name.trim()[0]}
  </span>
);

export const PersonLine = ({
  name,
  id,
  note,
  children,
}: {
  name: string;
  id: number;
  note?: ReactNode;
  children: ReactNode;
}) => (
  <span className="person">
    <Face name={name} id={id} />
    <span>
      {children}
      {note && <small>{note}</small>}
    </span>
  </span>
);
