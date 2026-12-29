import { Link, Navigate, Outlet, useLocation, useNavigate, useOutletContext } from 'react-router';
import { call, queryClient, useRead } from '../lib/api.ts';
import { LanguageSwitch, useText } from '../lib/language.tsx';
import type { PatientLine, Clinic } from '../lib/types.ts';
import { Failure, Loading } from '../ui/basics.tsx';
import { Mark } from '../ui/giraffe.tsx';

export interface Parent {
  name: string;
  patients: PatientLine[];
}

export function ParentShell() {
  const { t } = useText();
  const navigate = useNavigate();
  const { pathname: to } = useLocation();
  const { data: clinic } = useRead<Clinic>('/clinic');
  const { data, error } = useRead<Parent>('/portal/me', 60_000);
  if (error?.status === 401) return <Navigate to="/parent/sign-in" replace state={{ ended: Boolean(data), to }} />;
  if (error?.status === 403) return <Navigate to="/" replace />;
  return (
    <div className="parent">
      <header>
        <Link to="/parent" className="brand">
          <Mark />
          <strong>{clinic?.name}</strong>
        </Link>
        <div className="row">
          <LanguageSwitch />
          <button
            type="button"
            className="link"
            onClick={async () => {
              await call('POST', '/portal/sign-out');
              queryClient.clear();
              void navigate('/parent/sign-in');
            }}
          >
            {t('sign-out')}
          </button>
        </div>
      </header>
      {clinic?.notice && <p className="announce">{clinic.notice}</p>}
      <main>{data ? <Outlet context={data} /> : error ? <Failure error={error} /> : <Loading />}</main>
    </div>
  );
}

export const useParent = () => useOutletContext<Parent>();
