import { useRead, useSend } from '../lib/api.ts';
import { useText } from '../lib/language.tsx';
import { Badge, Button, Card, Loaded, Notice, Table } from '../ui/basics.tsx';
import { Area, DialogButton, Field, Form, Pick, ReasonButton, useOptions } from '../ui/form.tsx';
import { useChild } from './child.tsx';

export interface Allergy {
  id: number;
  substance: string;
  reaction: string | null;
  severity: string;
  endedAt: string | null;
  endedReason: string | null;
  ingredient: { name: string } | null;
  family: { name: string } | null;
}
export interface Allergies {
  reviewedAt: string | null;
  allergies: Allergy[];
}

export function ChildHealth() {
  const { t, day } = useText();
  const child = useChild();
  const send = useSend();
  const allergies = useRead<Allergies>(`/children/${child.id}/allergies`);
  return (
    <>
      <Card
        title={t('allergies')}
        actions={
          <>
            <AddAllergy childId={child.id} />
            <Button onClick={() => send.mutate({ path: `/children/${child.id}/allergies/reviewed` })}>
              {t('allergy.reviewed')}
            </Button>
          </>
        }
      >
        <Loaded from={allergies}>
          {({ reviewedAt, allergies: rows }) => (
            <>
              <Notice tone={reviewedAt ? 'info' : 'warn'}>
                {reviewedAt ? t('allergy.asked', { day: day(reviewedAt) }) : t('allergy.never')}
              </Notice>
              <AllergyTable rows={rows} />
            </>
          )}
        </Loaded>
      </Card>
      <Card title={t('health')}>
        <Form<object>
          key={child.version}
          action={t('save')}
          submit={(values) =>
            send.mutateAsync({
              method: 'PATCH',
              path: `/children/${child.id}/health`,
              body: { ...values, version: child.version },
            })
          }
        >
          <Area
            label={t('health.chronic')}
            name="chronicConditions"
            defaultValue={child.health?.chronicConditions ?? ''}
          />
          <Area
            label={t('health.medicines')}
            name="currentMedicines"
            defaultValue={child.health?.currentMedicines ?? ''}
          />
        </Form>
      </Card>
    </>
  );
}

function AllergyTable({ rows }: { rows: Allergy[] }) {
  const { t, code } = useText();
  const send = useSend();
  return (
    <Table
      label={t('allergies')}
      rows={rows}
      empty={t('allergy.none')}
      columns={[
        { title: t('allergy.to'), show: (one) => <strong>{one.substance}</strong> },
        {
          title: t('allergy.checked-as'),
          show: (one) => one.ingredient?.name ?? one.family?.name ?? <Badge tone="warn">{t('allergy.unlinked')}</Badge>,
        },
        { title: t('allergy.reaction'), show: (one) => one.reaction ?? '–' },
        { title: t('allergy.severity'), show: (one) => code('severity', one.severity) },
        {
          title: t('state'),
          phone: 'corner',
          show: (one) =>
            one.endedAt ? (
              <Badge>
                {t('allergy.ended')}: {one.endedReason}
              </Badge>
            ) : (
              <ReasonButton
                title="allergy.end"
                look="quiet"
                send={(body) => send.mutateAsync({ path: `/allergies/${one.id}/end`, body })}
              />
            ),
        },
      ]}
    />
  );
}

function AddAllergy({ childId }: { childId: number }) {
  const { t } = useText();
  const options = useOptions();
  const send = useSend();
  const { data } = useRead<{ families: { id: number; name: string }[]; ingredients: { id: number; name: string }[] }>(
    '/allergy-choices',
  );
  const choices = (list: { id: number; name: string }[] = []) =>
    list.map(({ id, name }) => ({ value: id, title: name }));
  return (
    <DialogButton title={t('allergy.add')} look="main">
      {(close) => (
        <Form<object>
          action={t('save')}
          submit={async (body) => {
            await send.mutateAsync({ path: `/children/${childId}/allergies`, body });
            close();
          }}
        >
          <Field label={t('allergy.to')} name="substance" autoFocus />
          <Pick
            label={t('allergy.severity')}
            name="severity"
            options={options('severity', ['UNKNOWN', 'MILD', 'MODERATE', 'SEVERE'])}
          />
          <Pick
            label={t('allergy.ingredient')}
            name="ingredientId"
            isNumber
            empty="–"
            options={choices(data?.ingredients)}
          />
          <Pick
            label={t('allergy.family')}
            name="familyId"
            isNumber
            empty="–"
            options={choices(data?.families)}
            hint={t('allergy.link-hint')}
          />
          <Field label={t('allergy.reaction')} name="reaction" wide />
        </Form>
      )}
    </DialogButton>
  );
}
