import { useState } from 'react';
import { useRead, useSend } from '../lib/api.ts';
import { useText } from '../lib/language.tsx';
import { type Named, useList } from '../lib/lists.ts';
import { doctorName } from '../lib/names.ts';
import { useMe } from '../lib/session.tsx';
import type { Role } from '../lib/types.ts';
import { Badge, Button, Card, Loaded, Page, Table } from '../ui/basics.tsx';
import { Check, Dialog, DialogButton, Field, Form, Pick, useOptions } from '../ui/form.tsx';

interface Member {
  id: number;
  role: Role;
  name: string;
  title: string | null;
  licenseNumber: string | null;
  username: string;
  isPractitioner: boolean;
  isActive: boolean;
  twoStepConfirmedAt: string | null;
  lastLoginAt: string | null;
  departmentId: number | null;
  positionId: number | null;
}
const roles = ['OWNER', 'MANAGER', 'DOCTOR', 'NURSE', 'RECEPTION'];

export function StaffPage() {
  const { t, code, day } = useText();
  const me = useMe();
  const send = useSend<{ password: string }>();
  const staff = useRead<Member[]>('/staff');
  const [password, setPassword] = useState<string | null>(null);
  const fields = (member?: Member) => <MemberFields member={member} />;
  return (
    <Page
      title={t('nav.staff')}
      actions={
        <DialogButton title={t('staff.add')} look="main">
          {(close) => (
            <Form<object>
              action={t('save')}
              submit={async (body) => {
                setPassword((await send.mutateAsync({ path: '/staff', body })).password);
                close();
              }}
            >
              <Field label={t('username')} name="username" dir="ltr" autoCapitalize="none" />
              {fields()}
            </Form>
          )}
        </DialogButton>
      }
    >
      {password && (
        <Dialog title={t('staff.password')} onClose={() => setPassword(null)}>
          <p className="big-code" dir="ltr">
            {password}
          </p>
          <p>{t('staff.password-note')}</p>
        </Dialog>
      )}
      <Card>
        <Loaded from={staff}>
          {(rows) => (
            <Table
              label={t('nav.staff')}
              rows={rows}
              empty=""
              columns={[
                {
                  title: t('name'),
                  show: (one) => (
                    <>
                      <strong>{doctorName(one)}</strong> {!one.isActive && <Badge>{t('closed')}</Badge>}
                    </>
                  ),
                },
                { title: t('username'), show: (one) => <bdi dir="ltr">{one.username}</bdi> },
                { title: t('role'), show: (one) => code('role', one.role) },
                {
                  title: t('two-step'),
                  show: (one) => (
                    <Badge tone={one.twoStepConfirmedAt ? 'good' : 'calm'}>
                      {t(one.twoStepConfirmedAt ? 'on' : 'off')}
                    </Badge>
                  ),
                },
                { title: t('staff.last'), show: (one) => (one.lastLoginAt ? day(one.lastLoginAt) : t('never')) },
                {
                  title: t('actions'),
                  show: (one) => (
                    <div className="row">
                      <DialogButton title={t('edit')} look="quiet">
                        {(close) => (
                          <Form<object>
                            action={t('save')}
                            submit={async (body) => {
                              await send.mutateAsync({ method: 'PATCH', path: `/staff/${one.id}`, body });
                              close();
                            }}
                          >
                            {fields(one)}
                            <Check label={t('staff.open')} name="isActive" defaultChecked={one.isActive} />
                          </Form>
                        )}
                      </DialogButton>
                      {one.id !== me.id && (
                        <Button
                          look="quiet"
                          onClick={async () =>
                            setPassword((await send.mutateAsync({ path: `/staff/${one.id}/reset` })).password)
                          }
                        >
                          {t('staff.reset')}
                        </Button>
                      )}
                      {one.id !== me.id && one.isActive && (
                        <DialogButton title={t('staff.sign-out')} look="quiet">
                          {(close) => (
                            <Form
                              action={t('staff.sign-out')}
                              look="danger"
                              submit={async () => {
                                await send.mutateAsync({ path: `/staff/${one.id}/sign-out` });
                                close();
                              }}
                            >
                              <p className="wide">{t('staff.sign-out-note', { name: doctorName(one) })}</p>
                            </Form>
                          )}
                        </DialogButton>
                      )}
                    </div>
                  ),
                },
              ]}
            />
          )}
        </Loaded>
      </Card>
    </Page>
  );
}

function MemberFields({ member }: { member?: Member }) {
  const { t, named } = useText();
  const { data: departments = [] } = useList('departments');
  const isOwner = useMe().role === 'OWNER';
  const { data: setup } = useRead<{ positions: (Named & { isActive: boolean })[] }>('/setup/positions');
  const positions = setup?.positions.filter(({ id, isActive }) => isActive || id === member?.positionId) ?? [];
  const options = useOptions();
  return (
    <>
      <Field label={t('name')} name="name" defaultValue={member?.name} />
      <Pick label={t('role')} name="role" defaultValue={member?.role ?? 'RECEPTION'} options={options('role', roles)} />
      <Field label={t('staff.title')} name="title" defaultValue={member?.title ?? ''} clears />
      <Field label={t('staff.license')} name="licenseNumber" defaultValue={member?.licenseNumber ?? ''} clears />
      {departments.length > 0 && (
        <Pick
          clears
          isNumber
          label={t('department')}
          name="departmentId"
          empty="–"
          defaultValue={member?.departmentId ?? ''}
          options={departments.map((one) => ({ value: one.id, title: named(one) }))}
        />
      )}
      {isOwner && positions.length > 0 && (
        <Pick
          clears
          isNumber
          label={t('position')}
          name="positionId"
          empty={t('position.none')}
          defaultValue={member?.positionId ?? ''}
          options={positions.map((one) => ({ value: one.id, title: named(one) }))}
        />
      )}
      <Check label={t('staff.practitioner')} name="isPractitioner" defaultChecked={member?.isPractitioner} />
    </>
  );
}
