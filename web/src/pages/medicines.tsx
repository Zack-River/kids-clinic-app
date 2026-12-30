import { useDeferredValue, useState } from 'react';
import { useParams } from 'react-router';
import { search, useRead, useSend } from '../lib/api.ts';
import { useText } from '../lib/language.tsx';
import { useCan } from '../lib/session.tsx';
import type { Medicine } from '../lib/types.ts';
import { Badge, Button, Card, Loaded, Notice, Page, Table, Tabs } from '../ui/basics.tsx';
import { Check, DialogButton, Field, Form, Pick, useOptions } from '../ui/form.tsx';

const forms = ['SYRUP', 'DROPS', 'TABLET', 'SUPPOSITORY', 'INJECTION', 'INHALER', 'CREAM', 'OTHER'];
const routes = ['ORAL', 'RECTAL', 'INJECTION', 'INHALED', 'TOPICAL'];

export function MedicinesPage() {
  const { t } = useText();
  const { tab } = useParams();
  const can = useCan();
  return (
    <Page title={t('nav.medicines')}>
      <Tabs
        label={t('nav.medicines')}
        items={[
          { to: '/medicines', title: t('nav.medicines') },
          { to: '/medicines/rules', title: t('rules') },
          { to: '/medicines/pairs', title: t('pairs') },
          ...(can('medical') ? [{ to: '/medicines/mine', title: t('mine') }] : []),
        ]}
      />
      {tab === 'rules' ? (
        <Rules />
      ) : tab === 'pairs' ? (
        <Pairs />
      ) : tab === 'mine' && can('medical') ? (
        <Mine />
      ) : (
        <List />
      )}
    </Page>
  );
}

const useIngredients = () =>
  (useRead<{ id: number; name: string }[]>('/ingredients').data ?? []).map(({ id, name }) => ({
    value: id,
    title: name,
  }));

function List() {
  const { t, code, number } = useText();
  const send = useSend();
  const options = useOptions();
  const ingredients = useIngredients();
  const [text, setText] = useState('');
  const medicines = useRead<Medicine[]>(`/medicines${search({ q: useDeferredValue(text.trim()) })}`);
  return (
    <Card
      title={t('nav.medicines')}
      actions={
        <>
          <DialogButton title={t('ingredient.add')}>
            {(close) => (
              <Form<object>
                action={t('save')}
                submit={async (body) => {
                  await send.mutateAsync({ path: '/ingredients', body });
                  close();
                }}
              >
                <Field label={t('name')} name="name" dir="ltr" />
                <Field label={t('allergy.family')} name="family" dir="ltr" hint={t('ingredient.family-hint')} />
                <Check label={t('antibiotic')} name="isAntibiotic" />
              </Form>
            )}
          </DialogButton>
          <DialogButton title={t('medicine.add')} look="main">
            {(close) => (
              <Form<object>
                action={t('save')}
                submit={async (body) => {
                  await send.mutateAsync({ path: '/medicines', body });
                  close();
                }}
              >
                <Field label={t('name')} name="name" dir="ltr" />
                <Pick label={t('form')} name="form" options={options('form', forms)} />
                <Pick label={t('route')} name="route" options={options('route', routes)} />
                <Field label={t('strength.label')} name="strengthLabel" dir="ltr" placeholder="120 mg / 5 ml" />
                <Pick label={t('ingredient')} name="ingredients.0.ingredientId" isNumber options={ingredients} />
                <Field label={t('strength.mg')} name="ingredients.0.strengthMg" type="number" />
                <Field label={t('strength.per')} name="perAmount" type="number" hint={t('strength.per-hint')} />
              </Form>
            )}
          </DialogButton>
        </>
      }
    >
      <div className="filters">
        <label className="grow">
          {t('medicine.find')}
          <input type="search" value={text} onChange={(event) => setText(event.target.value)} />
        </label>
      </div>
      <Loaded from={medicines}>
        {(rows) => (
          <Table
            label={t('nav.medicines')}
            rows={rows}
            empty={t('none.found')}
            columns={[
              {
                title: t('name'),
                show: (row) => (
                  <strong dir="auto">
                    {row.name} {row.strengthLabel}
                  </strong>
                ),
              },
              { title: t('form'), show: (row) => code('form', row.form) },
              {
                title: t('ingredient'),
                phone: 'whole',
                show: (row) =>
                  row.ingredients.map(({ ingredient, strengthMg }) => (
                    <span key={ingredient.id}>
                      <bdi dir="ltr">
                        {ingredient.name} {number(Number(strengthMg))} mg
                      </bdi>{' '}
                      {ingredient.isAntibiotic && <Badge tone="info">{t('antibiotic')}</Badge>}
                    </span>
                  )),
              },
              {
                title: t('state'),
                phone: 'corner',
                show: (row) => (
                  <Button
                    look="quiet"
                    onClick={() =>
                      send.mutate({ method: 'PATCH', path: `/medicines/${row.id}`, body: { isActive: !row.isActive } })
                    }
                  >
                    {t(row.isActive ? 'stop' : 'restart')}
                  </Button>
                ),
              },
            ]}
          />
        )}
      </Loaded>
    </Card>
  );
}

interface Rule {
  id: number;
  route: string;
  minAgeDays: number;
  maxAgeDays: number;
  minMgKgDay: string;
  maxMgKgDay: string;
  maxMgDay: string;
  source: string;
  approvedAt: string | null;
  approvedBy: { name: string } | null;
  ingredient: { name: string };
}

function Rules() {
  const { t, code, number } = useText();
  const can = useCan()('rules.approve');
  const send = useSend();
  const options = useOptions();
  const ingredients = useIngredients();
  const rules = useRead<Rule[]>('/dose-rules');
  const add = (
    <DialogButton title={t('rule.add')} look="main">
      {(close) => (
        <Form<object>
          action={t('save')}
          submit={async (body) => {
            await send.mutateAsync({ path: '/dose-rules', body });
            close();
          }}
        >
          <Pick label={t('ingredient')} name="ingredientId" isNumber options={ingredients} />
          <Pick label={t('route')} name="route" options={options('route', routes)} />
          <Field label={t('rule.min-age')} name="minAgeDays" type="number" />
          <Field label={t('rule.max-age')} name="maxAgeDays" type="number" />
          <Field label={t('rule.min')} name="minMgKgDay" type="number" />
          <Field label={t('rule.max')} name="maxMgKgDay" type="number" />
          <Field label={t('rule.day')} name="maxMgDay" type="number" />
          <Field label={t('source')} name="source" />
        </Form>
      )}
    </DialogButton>
  );
  return (
    <Card title={t('rules')} actions={can && add}>
      <Notice tone="warn">{t('rules.note')}</Notice>
      <Loaded from={rules}>
        {(rows) => (
          <Table
            label={t('rules')}
            rows={rows}
            empty={t('none')}
            columns={[
              { title: t('ingredient'), show: (row) => <strong dir="auto">{row.ingredient.name}</strong> },
              { title: t('route'), show: (row) => code('route', row.route) },
              {
                title: t('rule.ages'),
                show: (row) => (
                  <bdi dir="ltr">
                    {row.minAgeDays} – {row.maxAgeDays}
                  </bdi>
                ),
              },
              {
                title: t('rule.range'),
                show: (row) => (
                  <bdi dir="ltr">
                    {number(Number(row.minMgKgDay))} – {number(Number(row.maxMgKgDay))}
                  </bdi>
                ),
              },
              { title: t('rule.day'), show: (row) => number(Number(row.maxMgDay)), isNumber: true },
              { title: t('source'), phone: 'whole', show: (row) => <bdi className="muted">{row.source}</bdi> },
              {
                title: t('approved'),
                show: (row) =>
                  row.approvedAt ? (
                    <Badge tone="good">{row.approvedBy?.name}</Badge>
                  ) : can ? (
                    <Button look="main" onClick={() => send.mutate({ path: `/dose-rules/${row.id}/approve` })}>
                      {t('approve')}
                    </Button>
                  ) : (
                    <Badge tone="warn">{t('not-approved')}</Badge>
                  ),
              },
            ]}
          />
        )}
      </Loaded>
    </Card>
  );
}

interface Pair {
  id: number;
  isForbidden: boolean;
  daysAfter: number;
  riskAr: string;
  riskEn: string;
  source: string;
  approvedAt: string | null;
  approvedBy: { name: string } | null;
  ingredient: { name: string } | null;
  family: { name: string } | null;
  otherIngredient: { name: string } | null;
  otherFamily: { name: string } | null;
}
type PairForm = Record<'one' | 'two' | 'riskAr' | 'riskEn' | 'source', string> & {
  isForbidden: boolean;
  daysAfter: number;
};

/** The menu holds ingredients and families together: i12 is an ingredient, f3 a family. */
const sideOf = (value: string) => {
  const id = Number(value.slice(1));
  return value.startsWith('f') ? { familyId: id } : { ingredientId: id };
};

/** Medicines that harm together. */
function Pairs() {
  const { t, named } = useText();
  const can = useCan()('rules.approve');
  const send = useSend();
  const { data: known = [] } =
    useRead<{ id: number; name: string; family: { id: number; name: string } | null }[]>('/ingredients');
  const families = new Map(known.flatMap(({ family }) => (family ? [[family.id, family.name] as const] : [])));
  const sides = [
    ...known.map(({ id, name }) => ({ value: `i${id}`, title: name })),
    ...[...families].map(([id, name]) => ({ value: `f${id}`, title: t('pair.whole-family', { name }) })),
  ];
  const pairs = useRead<Pair[]>('/medicine-pairs');
  const nameOf = (one: { name: string } | null, family: { name: string } | null) =>
    one ? one.name : t('pair.whole-family', { name: family?.name ?? '' });
  const add = (
    <DialogButton title={t('pair.add')} look="main">
      {(close) => (
        <Form<PairForm>
          action={t('save')}
          submit={async ({ one, two, ...rest }) => {
            await send.mutateAsync({ path: '/medicine-pairs', body: { ...rest, one: sideOf(one), two: sideOf(two) } });
            close();
          }}
        >
          <Pick label={t('pair.one')} name="one" options={sides} />
          <Pick label={t('pair.two')} name="two" options={sides} />
          <Field label={t('pair.risk-ar')} name="riskAr" dir="rtl" />
          <Field label={t('pair.risk-en')} name="riskEn" dir="ltr" />
          <Field label={t('pair.days')} name="daysAfter" type="number" defaultValue={0} hint={t('pair.days-hint')} />
          <Field label={t('source')} name="source" />
          <Check label={t('pair.forbidden')} name="isForbidden" />
        </Form>
      )}
    </DialogButton>
  );
  return (
    <Card title={t('pairs')} actions={can && add}>
      <Notice tone="warn">{t('pairs.note')}</Notice>
      <Loaded from={pairs}>
        {(rows) => (
          <Table
            label={t('pairs')}
            rows={rows}
            empty={t('none')}
            columns={[
              {
                title: t('nav.medicines'),
                show: (row) => (
                  <strong>
                    <bdi>{nameOf(row.ingredient, row.family)}</bdi>
                    {' + '}
                    <bdi>{nameOf(row.otherIngredient, row.otherFamily)}</bdi>
                  </strong>
                ),
              },
              {
                title: t('state'),
                phone: 'corner',
                show: (row) => (
                  <Badge tone={row.isForbidden ? 'bad' : 'warn'}>
                    {t(row.isForbidden ? 'pair.never' : 'pair.careful')}
                  </Badge>
                ),
              },
              {
                title: t('pair.risk'),
                phone: 'whole',
                show: (row) => named({ nameAr: row.riskAr, nameEn: row.riskEn }),
              },
              { title: t('pair.days'), show: (row) => row.daysAfter, isNumber: true },
              { title: t('source'), phone: 'whole', show: (row) => <bdi className="muted">{row.source}</bdi> },
              {
                title: t('approved'),
                show: (row) =>
                  row.approvedAt ? (
                    <Badge tone="good">{row.approvedBy?.name}</Badge>
                  ) : can ? (
                    <Button look="main" onClick={() => send.mutate({ path: `/medicine-pairs/${row.id}/approve` })}>
                      {t('approve')}
                    </Button>
                  ) : (
                    <Badge tone="warn">{t('not-approved')}</Badge>
                  ),
              },
            ]}
          />
        )}
      </Loaded>
    </Card>
  );
}

/** A doctor's own templates, and how often they prescribe an antibiotic. Nobody else sees either. */
function Mine() {
  const { t, number, comma } = useText();
  const send = useSend();
  const { data: medicines = [] } = useRead<Medicine[]>('/medicines');
  const templates =
    useRead<
      { id: number; name: string; items: { position: number; medicine: { name: string; strengthLabel: string } }[] }[]
    >('/templates');
  const rate = useRead<{ month: string; prescriptions: number; withAntibiotic: number }[]>('/my/antibiotic-rate');
  const add = (
    <DialogButton title={t('template.add')} look="main">
      {(close) => (
        <Form<object>
          action={t('save')}
          submit={async (body) => {
            await send.mutateAsync({ path: '/templates', body });
            close();
          }}
        >
          <Field label={t('name')} name="name" />
          <Pick
            label={t('medicine')}
            name="items.0.medicineId"
            isNumber
            options={medicines.map((one) => ({ value: one.id, title: `${one.name} ${one.strengthLabel}` }))}
          />
          <Field
            label={t('template.per-kg')}
            name="items.0.amountPerKg"
            type="number"
            hint={t('template.per-kg-hint')}
          />
          <Field label={t('dose.amount')} name="items.0.amountPerDose" type="number" />
          <Field label={t('dose.times')} name="items.0.timesPerDay" type="number" />
          <Field label={t('dose.days')} name="items.0.durationDays" type="number" />
        </Form>
      )}
    </DialogButton>
  );
  return (
    <>
      <Card title={t('templates')} actions={add}>
        <Loaded from={templates}>
          {(rows) => (
            <Table
              label={t('templates')}
              rows={rows}
              empty={t('none')}
              columns={[
                { title: t('name'), show: (row) => <strong>{row.name}</strong> },
                {
                  title: t('medicine'),
                  show: (row) =>
                    row.items.map(({ medicine }) => `${medicine.name} ${medicine.strengthLabel}`).join(comma),
                },
                {
                  title: t('actions'),
                  show: (row) => (
                    <Button
                      look="quiet"
                      onClick={() => send.mutate({ method: 'DELETE', path: `/templates/${row.id}` })}
                    >
                      {t('remove')}
                    </Button>
                  ),
                },
              ]}
            />
          )}
        </Loaded>
      </Card>
      <Card title={t('antibiotic.rate')}>
        <p className="muted">{t('antibiotic.rate-note')}</p>
        <Loaded from={rate}>
          {(rows) => (
            <Table
              label={t('antibiotic.rate')}
              rows={rows.map((row) => ({ ...row, id: row.month }))}
              empty={t('none')}
              columns={[
                { title: t('month'), show: (row) => row.month },
                { title: t('prescriptions'), show: (row) => row.prescriptions, isNumber: true },
                { title: t('antibiotic.with'), show: (row) => row.withAntibiotic, isNumber: true },
                {
                  title: '%',
                  show: (row) => (row.prescriptions ? number((100 * row.withAntibiotic) / row.prescriptions, 0) : '–'),
                  isNumber: true,
                },
              ]}
            />
          )}
        </Loaded>
      </Card>
    </>
  );
}
