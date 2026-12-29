import { useRead, useSend } from '../lib/api.ts';
import { useText } from '../lib/language.tsx';
import { useCan } from '../lib/session.tsx';
import type { DueDose, GivenDose, StockLine } from '../lib/types.ts';
import { Badge, ButtonLink, Card, Loaded, Table } from '../ui/basics.tsx';
import { DialogButton, Field, Form, Pick, ReasonButton } from '../ui/form.tsx';
import { CatchUpPlan } from './catch-up.tsx';
import { usePatient } from './patient.tsx';

export const doseTone = { late: 'bad', due: 'warn', later: 'calm' } as const;

export function PatientVaccines() {
  const { t, code, day } = useText();
  const { id } = usePatient();
  const can = useCan()('vaccine.give');
  const send = useSend();
  const card = useRead<{ given: GivenDose[]; due: DueDose[] }>(`/patients/${id}/vaccines`);
  return (
    <Loaded from={card}>
      {({ given, due }) => (
        <>
          <Card
            title={t('vaccine.next')}
            actions={<ButtonLink to={`/print/vaccines/${id}`}>{t('print.card')}</ButtonLink>}
          >
            <Table
              label={t('vaccine.next')}
              rows={due.map((dose) => ({ ...dose, id: dose.scheduleId }))}
              empty={t('vaccine.complete')}
              columns={[
                { title: t('vaccine'), show: (dose) => <strong>{dose.vaccine}</strong> },
                { title: t('dose'), show: (dose) => dose.doseNumber },
                { title: t('vaccine.due'), show: (dose) => day(dose.dueOn) },
                {
                  title: t('state'),
                  phone: 'corner',
                  show: (dose) => <Badge tone={doseTone[dose.state]}>{code('dose', dose.state)}</Badge>,
                },
                {
                  title: t('actions'),
                  show: (dose) =>
                    can && (
                      <div className="row">
                        {dose.state !== 'later' && <Give patientId={id} dose={dose} />}
                        <Elsewhere patientId={id} dose={dose} />
                      </div>
                    ),
                },
              ]}
            />
          </Card>
          <CatchUpPlan patientId={id} />
          <Card title={t('vaccine.given')}>
            <Table
              label={t('vaccine.given')}
              rows={given}
              empty={t('none')}
              columns={[
                { title: t('vaccine'), show: (dose) => dose.vaccine.name },
                { title: t('dose'), show: (dose) => dose.doseNumber ?? '–' },
                { title: t('date'), show: (dose) => day(dose.givenOn) },
                {
                  title: t('batch'),
                  show: (dose) =>
                    dose.givenElsewhere ? t('vaccine.elsewhere') : <bdi dir="ltr">{dose.batch?.batchNumber}</bdi>,
                },
                {
                  title: t('state'),
                  phone: 'corner',
                  show: (dose) =>
                    dose.voidedAt ? (
                      <Badge tone="bad">
                        {t('voided')}: {dose.voidReason}
                      </Badge>
                    ) : (
                      can && (
                        <ReasonButton
                          title="void"
                          look="quiet"
                          send={({ reason }) =>
                            send.mutateAsync({
                              path: `/vaccinations/${dose.id}/void`,
                              body: { reason, version: dose.version },
                            })
                          }
                        />
                      )
                    ),
                },
              ]}
            />
          </Card>
        </>
      )}
    </Loaded>
  );
}

function Give({ patientId, dose }: { patientId: number; dose: DueDose }) {
  const { t, day } = useText();
  const send = useSend();
  const { data: stock } = useRead<StockLine[]>('/stock');
  const batches =
    stock?.find(({ id }) => id === dose.vaccineId)?.batches.filter(({ state }) => state !== 'expired') ?? [];
  return (
    <DialogButton title={`${t('vaccine.give')}: ${dose.vaccine}`} label={t('vaccine.give')} look="main">
      {(close) => (
        <Form<object>
          action={t('vaccine.give')}
          submit={async (values) => {
            await send.mutateAsync({
              path: `/patients/${patientId}/vaccines`,
              body: { ...values, doseNumber: dose.doseNumber },
            });
            close();
          }}
        >
          <Pick
            label={t('batch')}
            name="batchId"
            isNumber
            hint={batches.length ? undefined : t('stock.none')}
            options={batches.map((batch) => ({
              value: batch.id,
              title: `${batch.batchNumber} · ${day(batch.expiresOn)} · ${batch.left}`,
            }))}
          />
          <Field label={t('note')} name="note" />
        </Form>
      )}
    </DialogButton>
  );
}

function Elsewhere({ patientId, dose }: { patientId: number; dose: DueDose }) {
  const { t, today } = useText();
  const send = useSend();
  return (
    <DialogButton title={t('vaccine.copy')} look="quiet">
      {(close) => (
        <Form<object>
          action={t('save')}
          submit={async (values) => {
            await send.mutateAsync({
              path: `/patients/${patientId}/vaccines/elsewhere`,
              body: { ...values, vaccineId: dose.vaccineId, doseNumber: dose.doseNumber },
            });
            close();
          }}
        >
          <p className="wide">
            {dose.vaccine} · {t('dose')} {dose.doseNumber}
          </p>
          <Field label={t('date')} name="givenOn" type="date" max={today()} />
          <Field label={t('note')} name="note" />
        </Form>
      )}
    </DialogButton>
  );
}
