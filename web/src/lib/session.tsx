import { createContext, type ReactNode, useContext } from 'react';
import { Navigate, useLocation } from 'react-router';
import { Failure, Loading } from '../ui/basics.tsx';
import { useRead } from './api.ts';
import type { Me, Permission } from './types.ts';

const Context = createContext<Me | null>(null);

/** Lets staff in. When the session ends, the next answer sends the person back to sign in, and then to the same page. */
export function StaffOnly({ children }: { children: ReactNode }) {
  const { data, error } = useRead<Me>('/auth/me', 60_000);
  const { pathname } = useLocation();
  if (error?.status === 401) return <Navigate to="/sign-in" replace state={{ back: pathname, ended: Boolean(data) }} />;
  if (error?.status === 403) return <Navigate to="/parent" replace />;
  if (error && !data) return <Failure error={error} />;
  if (!data) return <Loading />;
  if (data.mustChangePassword && pathname !== '/account') return <Navigate to="/account" replace />;
  return <Context value={data}>{children}</Context>;
}

export const useMe = (): Me => useContext(Context)!;
export const useCan = () => {
  const { can } = useMe();
  return (permission: Permission) => can.includes(permission);
};

/** Opens to whoever has at least one of the permissions. */
export function Allowed({ to, children }: { to: Permission[]; children: ReactNode }) {
  return to.some(useCan()) ? children : <Navigate to="/" replace />;
}
