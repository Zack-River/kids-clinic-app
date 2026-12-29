import { useNavigate, useParams } from 'react-router';
import { call, search, useRead } from '../lib/api.ts';
import { useText } from '../lib/language.tsx';
import { Arrivals, type Found, type Ticket } from '../pages/arrivals.tsx';
import { Card, Loaded, Page } from '../ui/basics.tsx';

/** A parent who scanned the code at the entrance checks in from their own phone. */
export function ParentArrive() {
  const { t } = useText();
  const { code } = useParams();
  const navigate = useNavigate();
  const found = useRead<Found>(`/portal/arrival${search({ code })}`);
  return (
    <Page title={t('gate.start')}>
      <Card>
        <Loaded from={found}>
          {(answer) => (
            <Arrivals
              found={answer}
              send={async (one) => {
                const { key } = await call<Ticket>('POST', '/portal/arrive', { ...one, code });
                void navigate(`/turn/${key}`, { replace: true });
              }}
            />
          )}
        </Loaded>
      </Card>
    </Page>
  );
}
