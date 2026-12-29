import { useParams } from 'react-router';
import { useRead, useSend } from '../lib/api.ts';
import { type Language, useText } from '../lib/language.tsx';
import { doctorName } from '../lib/names.ts';
import type { PatientLine, Clinic, DueDose, Person, VisitStatus } from '../lib/types.ts';
import { TimeFields } from '../pages/booking.tsx';
import { doseTone } from '../pages/patient-vaccines.tsx';
import { Badge, Button, Card, Loaded, Notice, Page, StatusBadge, Table } from '../ui/basics.tsx';
import { Face } from '../ui/face.tsx';
import { DialogButton, Field, Form } from '../ui/form.tsx';

interface Family extends PatientLine {
  visits: { id: number; startsAt: string; status: VisitStatus; doctor: Person }[];
  vaccines: { given: { id: number; vaccine: string; doseNumber: number; givenOn: string }[]; due: DueDose[] } | null;
  reminders: {
    consent: { id: number; givenAt: string } | null;
    canConsent: boolean;
    wording: Record<Language, string>;
  };
}

export function ParentPatientPage() {
  const { t, code, day, time, age, language, today, isPast } = useText();
  const { id } = useParams();
  const send = useSend();
  const { data: clinic } = useRead<Clinic>('/clinic');
  const patient = useRead<Family>(`/portal/patients/${id}`);
  const last = new Date(Date.parse(`${today()}T00:00:00Z`) + (clinic?.bookingDays ?? 30) * 86_400_000)
    .toISOString()
    .slice(0, 10);
  const ask = (
    <DialogButton title={t('parent.ask')} look="main">
      {(close) => (
        <Form<object>
          action={t('parent.ask')}
          submit={async (values) => {
            await send.mutateAsync({ path: '/portal/visits', body: { ...values, patientId: Number(id) } });
            close();
          }}
        >
          <TimeFields from="/portal/doctors" max={last} />
          <Field label={t('parent.note')} name="note" wide />
          <p className="wide muted">{t('parent.ask-note')}</p>
        </Form>
      )}
    </DialogButton>
  );
  return (
    <Loaded from={patient}>
      {({ fullName, birthDate, visits, vaccines, reminders }) => (
        <Page
          title={fullName}
          note={age(birthDate)}
          face={<Face name={fullName} id={Number(id)} big />}
          actions={clinic?.bookingOpen !== false && ask}
        >
          <Card title={t('visits')}>
            {clinic?.bookingOpen === false && (
              <Notice tone="warn">
                {t('error.booking_closed')} {clinic.phone && <bdi dir="ltr">{clinic.phone}</bdi>}
              </Notice>
            )}
            <Table
              label={t('visits')}
              rows={visits}
              empty={t('visits.none')}
              columns={[
                { title: t('date'), show: (visit) => `${day(visit.startsAt)} ${time(visit.startsAt)}` },
                { title: t('doctor'), show: (visit) => doctorName(visit.doctor) },
                { title: t('state'), phone: 'corner', show: (visit) => <StatusBadge status={visit.status} /> },
                {
                  title: t('actions'),
                  show: (visit) =>
                    ['REQUESTED', 'SCHEDULED'].includes(visit.status) &&
                    !isPast(visit.startsAt) && (
                      <DialogButton title={t('step.cancel')} look="quiet">
                        {(close) => (
                          <Form
                            action={t('step.cancel')}
                            look="danger"
                            submit={async () => {
                              await send.mutateAsync({ path: `/portal/visits/${visit.id}/cancel` });
                              close();
                            }}
                          >
                            <p className="wide">
                              {day(visit.startsAt)} {time(visit.startsAt)}
                            </p>
                          </Form>
                        )}
                      </DialogButton>
                    ),
                },
              ]}
            />
          </Card>
          {vaccines && (
            <>
              <Card title={t('vaccine.next')}>
                <Table
                  label={t('vaccine.next')}
                  rows={vaccines.due.map((dose) => ({ ...dose, id: dose.scheduleId }))}
                  empty={t('vaccine.complete')}
                  columns={[
                    { title: t('vaccine'), show: (dose) => dose.vaccine },
                    { title: t('dose'), show: (dose) => dose.doseNumber },
                    { title: t('vaccine.due'), show: (dose) => day(dose.dueOn) },
                    {
                      title: t('state'),
                      phone: 'corner',
                      show: (dose) => <Badge tone={doseTone[dose.state]}>{code('dose', dose.state)}</Badge>,
                    },
                  ]}
                />
              </Card>
              <Card title={t('vaccine.given')}>
                <Table
                  label={t('vaccine.given')}
                  rows={vaccines.given}
                  empty={t('none')}
                  columns={[
                    { title: t('vaccine'), show: (dose) => dose.vaccine },
                    { title: t('dose'), show: (dose) => dose.doseNumber },
                    { title: t('date'), show: (dose) => day(dose.givenOn) },
                  ]}
                />
              </Card>
            </>
          )}
          <Card
            title={t('reminders')}
            actions={<Badge tone={reminders.consent ? 'good' : 'calm'}>{t(reminders.consent ? 'on' : 'off')}</Badge>}
          >
            <p>{reminders.wording[language]}</p>
            {reminders.consent ? (
              <Button onClick={() => send.mutate({ path: `/portal/patients/${id}/reminders/stop` })}>
                {t('reminders.stop')}
              </Button>
            ) : reminders.canConsent ? (
              <Button look="main" onClick={() => send.mutate({ path: `/portal/patients/${id}/reminders` })}>
                {t('reminders.allow')}
              </Button>
            ) : (
              <p className="muted">{t('reminders.cannot')}</p>
            )}
          </Card>
        </Page>
      )}
    </Loaded>
  );
}
