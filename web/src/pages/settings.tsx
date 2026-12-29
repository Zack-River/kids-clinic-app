import { useState } from 'react';
import { ApiError, useRead, useSend } from '../lib/api.ts';
import { useText } from '../lib/language.tsx';
import { doctorName } from '../lib/names.ts';
import type { Person } from '../lib/types.ts';
import { Button, Card, Loaded, Page, Table } from '../ui/basics.tsx';
import { DialogButton, Field, Form, Pick } from '../ui/form.tsx';

type Settings = Record<'clinic_name' | 'clinic_address' | 'clinic_phone' | 'print_footer', string> &
  Record<'visit_fee' | 'booking_days' | 'low_stock' | 'expiry_days', number>;
interface Hour {
  weekday: number;
  startMinute: number;
  endMinute: number;
  slotMinutes: number;
}
interface Hours {
  hours: (Hour & { id: number })[];
  absences: { id: number; startsOn: string; endsOn: string; reason: string | null }[];
}

export function SettingsPage() {
  const { t } = useText();
  const send = useSend();
  const settings = useRead<Settings>('/clinic/settings');
  const { data: doctors = [] } = useRead<Person[]>('/staff/doctors');
  return (
    <Page title={t('nav.settings')}>
      <Card title={t('clinic')}>
        <Loaded from={settings}>
          {(values) => (
            <Form<object>
              key={JSON.stringify(values)}
              action={t('save')}
              submit={(body) => send.mutateAsync({ method: 'PATCH', path: '/clinic/settings', body })}
            >
              {(['clinic_name', 'clinic_phone', 'clinic_address', 'print_footer'] as const).map((name) => (
                <Field
                  key={name}
                  label={t(`setting.${name}`)}
                  name={name}
                  defaultValue={values[name]}
                  dir={name === 'clinic_phone' ? 'ltr' : undefined}
                />
              ))}
              {(['visit_fee', 'booking_days', 'low_stock', 'expiry_days'] as const).map((name) => (
                <Field key={name} label={t(`setting.${name}`)} name={name} type="number" defaultValue={values[name]} />
              ))}
            </Form>
          )}
        </Loaded>
      </Card>
      {doctors.map((doctor) => (
        <DoctorHours key={doctor.id} doctor={doctor} />
      ))}
    </Page>
  );
}

const clock = (minute: number) =>
  `${String(Math.floor(minute / 60)).padStart(2, '0')}:${String(minute % 60).padStart(2, '0')}`;
const minutes = (text: string) => Number(text.slice(0, 2)) * 60 + Number(text.slice(3, 5));
/** The week starts on Saturday in Egypt. */
const week = [6, 0, 1, 2, 3, 4, 5];

function DoctorHours({ doctor }: { doctor: Person }) {
  const { t, code, day, today } = useText();
  const send = useSend<{ toMove: number }>();
  const [toMove, setToMove] = useState(0);
  const hours = useRead<Hours>(`/doctors/${doctor.id}/hours`);
  const save = (list: Hour[]) =>
    send.mutateAsync({
      method: 'PUT',
      path: `/doctors/${doctor.id}/hours`,
      body: {
        hours: list.map(({ weekday, startMinute, endMinute, slotMinutes }) => ({
          weekday,
          startMinute,
          endMinute,
          slotMinutes,
        })),
      },
    });
  return (
    <Card title={`${t('hours')}: ${doctorName(doctor)}`}>
      <Loaded from={hours}>
        {({ hours: list, absences }) => (
          <>
            <Table
              label={`${t('hours')}: ${doctorName(doctor)}`}
              rows={[...list].sort(
                (a, b) => week.indexOf(a.weekday) - week.indexOf(b.weekday) || a.startMinute - b.startMinute,
              )}
              empty={t('hours.none')}
              columns={[
                { title: t('weekday'), show: (hour) => code('weekday', String(hour.weekday)) },
                {
                  title: t('hours'),
                  show: (hour) => (
                    <bdi dir="ltr">
                      {clock(hour.startMinute)} – {clock(hour.endMinute)}
                    </bdi>
                  ),
                },
                { title: t('slot'), show: (hour) => t('minutes', { n: hour.slotMinutes }) },
                {
                  title: t('actions'),
                  show: (hour) => (
                    <Button look="quiet" onClick={() => void save(list.filter(({ id }) => id !== hour.id))}>
                      {t('remove')}
                    </Button>
                  ),
                },
              ]}
            />
            <div className="row">
              <DialogButton title={t('hours.add')}>
                {(close) => (
                  <Form<{ weekday: string; startMinute?: string; endMinute?: string; slotMinutes?: number }>
                    action={t('save')}
                    submit={async ({ weekday, startMinute = '', endMinute = '', slotMinutes = 0 }) => {
                      try {
                        await save([
                          ...list,
                          {
                            weekday: Number(weekday),
                            startMinute: minutes(startMinute),
                            endMinute: minutes(endMinute),
                            slotMinutes,
                          },
                        ]);
                        close();
                      } catch (error) {
                        // The server names the line as well. This form holds one line only.
                        if (!(error instanceof ApiError)) throw error;
                        const fields = Object.fromEntries(
                          Object.entries(error.fields).map(([name, code]) => [name.split('.').at(-1)!, code]),
                        );
                        throw new ApiError(error.status, { code: error.code, fields, details: error.details });
                      }
                    }}
                  >
                    <Pick
                      label={t('weekday')}
                      name="weekday"
                      options={week.map((value) => ({ value, title: code('weekday', String(value)) }))}
                    />
                    <Field label={t('from')} name="startMinute" type="time" defaultValue="10:00" />
                    <Field label={t('to')} name="endMinute" type="time" defaultValue="16:00" />
                    <Field label={t('slot')} name="slotMinutes" type="number" defaultValue={15} />
                  </Form>
                )}
              </DialogButton>
              <DialogButton title={t('absence.add')}>
                {(close) => (
                  <Form<object>
                    action={t('save')}
                    submit={async (body) => {
                      setToMove((await send.mutateAsync({ path: `/doctors/${doctor.id}/absences`, body })).toMove);
                      close();
                    }}
                  >
                    <Field label={t('from')} name="startsOn" type="date" min={today()} />
                    <Field label={t('to')} name="endsOn" type="date" min={today()} />
                    <Field label={t('reason')} name="reason" wide />
                  </Form>
                )}
              </DialogButton>
            </div>
            {toMove > 0 && <p role="status">{t('absence.to-move', { n: toMove })}</p>}
            <ul>
              {absences.map((one) => (
                <li key={one.id}>
                  {t('absence')}: {day(one.startsOn)} – {day(one.endsOn)} {one.reason}{' '}
                  <Button look="quiet" onClick={() => send.mutate({ method: 'DELETE', path: `/absences/${one.id}` })}>
                    {t('remove')}
                  </Button>
                </li>
              ))}
            </ul>
          </>
        )}
      </Loaded>
    </Card>
  );
}
