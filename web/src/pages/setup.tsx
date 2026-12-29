import { type ReactNode, useState } from 'react';
import { Navigate, useParams } from 'react-router';
import { useRead, useSend } from '../lib/api.ts';
import { useText } from '../lib/language.tsx';
import { type Department, type Lists, type Named, useList } from '../lib/lists.ts';
import { useMe } from '../lib/session.tsx';
import type { Clinic, Module } from '../lib/types.ts';
import type { Word } from '../lib/words.ts';
import { Badge, Button, Card, type Column, Loaded, Notice, Page, Table, Tabs } from '../ui/basics.tsx';
import { Area, Check, DialogButton, Field, Form, Pick, useOptions } from '../ui/form.tsx';

const modules: Module[] = ['vaccines', 'growth', 'games', 'beds', 'surgery', 'emergency', 'tests', 'bills'];
const colours = ['teal', 'blue', 'violet', 'plum', 'forest', 'slate'];

/** What each tab needs to be useful. A place without beds has no rooms to set up. */
const tabs: { tab: string; title: Word; part?: Module; ownerOnly?: boolean }[] = [
  { tab: '', title: 'setup.start' },
  { tab: 'departments', title: 'departments' },
  { tab: 'services', title: 'services' },
  { tab: 'questions', title: 'questions' },
  { tab: 'positions', title: 'positions', ownerOnly: true },
  { tab: 'rooms', title: 'rooms', part: 'beds' },
  { tab: 'diseases', title: 'diseases', part: 'beds' },
  { tab: 'theatres', title: 'theatres', part: 'surgery' },
  { tab: 'procedures', title: 'procedures', part: 'surgery' },
  { tab: 'equipment', title: 'equipment', part: 'surgery' },
  { tab: 'tests', title: 'nav.tests', part: 'tests' },
  { tab: 'insurers', title: 'insurers', part: 'bills' },
];

export function SetupPage() {
  const { t } = useText();
  const me = useMe();
  const { tab = '' } = useParams();
  const { data: clinic } = useRead<Clinic>('/clinic');
  if (!clinic) return null;
  const open = tabs.filter(
    ({ part, ownerOnly }) => (!part || clinic.modules.includes(part)) && (!ownerOnly || me.role === 'OWNER'),
  );
  if (!open.some((one) => one.tab === tab)) return <Navigate to="/setup" replace />;
  return (
    <Page title={t('nav.setup')} note={t('setup.note')}>
      <Tabs
        label={t('nav.setup')}
        items={open.map((one) => ({ to: one.tab ? `/setup/${one.tab}` : '/setup', title: t(one.title) }))}
      />
      {tab === '' ? (
        <Start clinic={clinic} />
      ) : tab === 'questions' ? (
        <QuestionList />
      ) : tab === 'positions' ? (
        <Positions />
      ) : (
        <ListTab key={tab} list={tab as keyof Lists} />
      )}
    </Page>
  );
}

interface Profile extends Named {
  key: string;
  size: string;
  modules: Module[];
  departments: Named[];
  fields: number;
}

function Start({ clinic }: { clinic: Clinic }) {
  const { t, code, named, number, comma } = useText();
  const isOwner = useMe().role === 'OWNER';
  const options = useOptions();
  const send = useSend<{ departments: number; services: number; fields: number }>();
  const [added, setAdded] = useState<{ departments: number; services: number; fields: number } | null>(null);
  const profiles = useRead<Profile[]>('/setup/profiles');
  return (
    <>
      {isOwner && (
        <Card title={t('profiles')}>
          <p className="muted">{t('profiles.note')}</p>
          {added && (
            <Notice tone="good">
              {t('profiles.added', {
                departments: number(added.departments),
                services: number(added.services),
                fields: number(added.fields),
              })}
            </Notice>
          )}
          <Loaded from={profiles}>
            {(rows) => (
              <ul className="profiles">
                {rows.map((one) => (
                  <li key={one.key}>
                    <strong>{named(one)}</strong>
                    <small className="muted">
                      {code('size', one.size)} · {one.departments.slice(0, 4).map(named).join(comma)}
                      {one.departments.length > 4 && ` +${one.departments.length - 4}`}
                    </small>
                    <DialogButton title={`${t('profiles.use')}: ${named(one)}`} label={t('profiles.use')}>
                      {(close) => (
                        <Form
                          action={t('profiles.use')}
                          submit={async () => {
                            setAdded(await send.mutateAsync({ path: '/setup/profile', body: { profile: one.key } }));
                            close();
                          }}
                        >
                          <div className="wide">
                            <p>{t('profiles.what')}</p>
                            <p>
                              {t('modules')}: {one.modules.map((module) => code('module', module)).join(comma)}
                            </p>
                            <p>
                              {t('departments')}: {one.departments.map(named).join(comma)}
                            </p>
                          </div>
                        </Form>
                      )}
                    </DialogButton>
                  </li>
                ))}
              </ul>
            )}
          </Loaded>
        </Card>
      )}
      <Card title={t('setup.shape')}>
        <Form<Record<string, unknown> & { module?: Record<Module, boolean> }>
          key={JSON.stringify([clinic.size, clinic.patients, clinic.colour, clinic.modules])}
          action={t('save')}
          submit={({ module, ...body }) =>
            send.mutateAsync({
              method: 'PATCH',
              path: '/clinic/settings',
              body: { ...body, ...(module && { modules: modules.filter((one) => module[one]) }) },
            })
          }
        >
          <Pick
            label={t('setup.size')}
            name="size"
            defaultValue={clinic.size}
            options={options('size', ['CLINIC', 'CENTRE', 'HOSPITAL'])}
          />
          <Pick
            label={t('setup.patients')}
            name="patients"
            defaultValue={clinic.patients}
            hint={t('setup.patients-hint')}
            options={options('patients', ['CHILDREN', 'EVERYONE'])}
          />
          <Pick
            label={t('setup.colour')}
            name="colour"
            defaultValue={clinic.colour}
            options={options('colour', colours)}
          />
          {isOwner && (
            <fieldset className="wide line">
              <legend>{t('modules')}</legend>
              <p className="muted">{t('modules.note')}</p>
              <div className="ticks">
                {modules.map((one) => (
                  <Check
                    key={one}
                    label={code('module', one)}
                    name={`module.${one}`}
                    defaultChecked={clinic.modules.includes(one)}
                  />
                ))}
              </div>
            </fieldset>
          )}
        </Form>
      </Card>
    </>
  );
}

/** One field of a list: how it is asked, and whether the table shows it. */
interface Part {
  name: string;
  title: Word;
  kind?: 'text' | 'number' | 'check' | 'clock' | 'department' | 'pick';
  group?: string;
  values?: string[];
  /** Which departments may be chosen. Left out, any of them, or none. */
  only?: Department['kind'];
  start?: string | number;
  clears?: boolean;
  isHidden?: boolean;
}
const both: Part[] = [
  { name: 'nameAr', title: 'name.ar', isHidden: true },
  { name: 'nameEn', title: 'name.en', isHidden: true },
];
const price: Part = { name: 'price', title: 'price', kind: 'number', start: 0 };
const active: Part = { name: 'isActive', title: 'in-use', kind: 'check' };
const parts: Record<keyof Lists, Part[]> = {
  departments: [
    ...both,
    {
      name: 'kind',
      title: 'entry.type',
      kind: 'pick',
      group: 'department',
      values: ['CLINIC', 'WARD', 'EMERGENCY', 'THEATRE', 'LAB', 'OFFICE'],
    },
    { name: 'location', title: 'location', clears: true },
    active,
  ],
  services: [
    ...both,
    { name: 'departmentId', title: 'department', kind: 'department' },
    price,
    { name: 'minutes', title: 'service.minutes', kind: 'number', start: 15 },
    active,
  ],
  rooms: [
    { name: 'name', title: 'name', isHidden: true },
    { name: 'departmentId', title: 'ward', kind: 'department', only: 'WARD' },
    {
      name: 'kind',
      title: 'room.kind',
      kind: 'pick',
      group: 'room',
      values: ['WARD', 'PRIVATE', 'INTENSIVE', 'ISOLATION'],
    },
    { name: 'guests', title: 'room.guests', kind: 'pick', group: 'guests', values: ['ANY', 'MALE', 'FEMALE'] },
    { name: 'nightPrice', title: 'room.night-price', kind: 'number', start: 0 },
    active,
  ],
  theatres: [
    { name: 'name', title: 'name', isHidden: true },
    { name: 'departmentId', title: 'department', kind: 'department', only: 'THEATRE' },
    { name: 'openMinute', title: 'theatre.opens', kind: 'clock', start: 480 },
    { name: 'closeMinute', title: 'theatre.closes', kind: 'clock', start: 960 },
    { name: 'turnoverMinutes', title: 'theatre.turnover', kind: 'number', start: 20 },
    active,
  ],
  equipment: [...both, { name: 'count', title: 'count', kind: 'number', start: 1 }],
  procedures: [
    ...both,
    { name: 'departmentId', title: 'department', kind: 'department' },
    { name: 'minutes', title: 'surgery.minutes', kind: 'number', start: 60 },
    price,
    { name: 'hasSide', title: 'procedure.has-side', kind: 'check' },
    active,
  ],
  tests: [
    ...both,
    { name: 'kind', title: 'entry.type', kind: 'pick', group: 'test-kind', values: ['LAB', 'IMAGING'] },
    { name: 'unit', title: 'unit', clears: true },
    { name: 'low', title: 'test.low', kind: 'number', clears: true },
    { name: 'high', title: 'test.high', kind: 'number', clears: true },
    { name: 'criticalLow', title: 'test.critical-low', kind: 'number', clears: true, isHidden: true },
    { name: 'criticalHigh', title: 'test.critical-high', kind: 'number', clears: true, isHidden: true },
    price,
    active,
  ],
  diseases: [
    ...both,
    { name: 'spread', title: 'spread', kind: 'pick', group: 'spread', values: ['CONTACT', 'DROPLET', 'AIR'] },
    { name: 'hiddenDays', title: 'disease.hidden-days', kind: 'number', start: 2 },
    { name: 'watchDays', title: 'disease.watch-days', kind: 'number', start: 14 },
    { name: 'surfaceDays', title: 'disease.surface-days', kind: 'number', start: 0 },
    active,
  ],
  insurers: [{ name: 'name', title: 'name', isHidden: true }, { name: 'phone', title: 'phone', clears: true }, active],
};
const titles: Record<keyof Lists, Word> = {
  departments: 'departments',
  services: 'services',
  rooms: 'rooms',
  theatres: 'theatres',
  equipment: 'equipment',
  procedures: 'procedures',
  tests: 'nav.tests',
  diseases: 'diseases',
  insurers: 'insurers',
};

const clockOf = (minute: number) =>
  `${String(Math.floor(minute / 60)).padStart(2, '0')}:${String(minute % 60).padStart(2, '0')}`;
const minuteOf = (text: string) => Number(text.slice(0, 2)) * 60 + Number(text.slice(3, 5));
type Row = { id: number; [name: string]: unknown };

/** One editor for every list: a table, a form to add a line, and the same form to change one. */
function ListTab({ list }: { list: keyof Lists }) {
  const { t, code, named, number, comma } = useText();
  const send = useSend();
  const rows = useList(list) as unknown as { data?: Row[]; error: null };
  const { data: departments = [] } = useList('departments');
  const fields = parts[list];
  const nameOf = (row: Row) => (typeof row.name === 'string' ? row.name : named(row as unknown as Named));
  const show = (part: Part) => (row: Row) => {
    const value = row[part.name];
    if (part.kind === 'check') return <Badge tone={value ? 'good' : 'calm'}>{t(value ? 'yes' : 'no')}</Badge>;
    if (value === null || value === undefined) return '–';
    if (part.kind === 'department') return named(departments.find(({ id }) => id === value));
    if (part.kind === 'pick') return code(part.group!, String(value));
    if (part.kind === 'clock') return <bdi dir="ltr">{clockOf(Number(value))}</bdi>;
    return part.kind === 'number' ? number(Number(value), 3) : String(value);
  };
  const save = (row: Row | undefined, close: () => void) => (
    <Form<Record<string, unknown>>
      action={t('save')}
      submit={async (values) => {
        const body = { ...values };
        for (const { name, kind } of fields) if (kind === 'clock') body[name] = minuteOf(String(values[name] ?? ''));
        await send.mutateAsync(
          row ? { method: 'PATCH', path: `/lists/${list}/${row.id}`, body } : { path: `/lists/${list}`, body },
        );
        close();
      }}
    >
      {fields.map((part) => (
        <PartField key={part.name} part={part} row={row} departments={departments} />
      ))}
    </Form>
  );
  const columns: Column<Row>[] = [
    { title: t('name'), show: (row) => <strong>{nameOf(row)}</strong> },
    ...fields
      .filter(({ isHidden }) => !isHidden)
      .map((part): Column<Row> => ({
        title: t(part.title),
        show: show(part),
        isNumber: part.kind === 'number',
        phone: part === active ? 'corner' : undefined,
      })),
    ...(list === 'rooms'
      ? [
          {
            title: t('beds'),
            show: (row: Row) => (row.beds as { label: string }[]).map(({ label }) => label).join(comma),
          },
        ]
      : []),
    ...(list === 'procedures'
      ? [
          {
            title: t('equipment'),
            show: (row: Row) =>
              (row.equipment as { equipment: Named }[]).map(({ equipment }) => named(equipment)).join(comma),
          },
        ]
      : []),
    {
      title: t('actions'),
      show: (row) => (
        <div className="row">
          <DialogButton title={`${t('edit')}: ${nameOf(row)}`} label={t('edit')} look="quiet">
            {(close) => save(row, close)}
          </DialogButton>
          {list === 'rooms' && <AddBeds room={row} />}
          {list === 'procedures' && <Needs procedure={row} />}
        </div>
      ),
    },
  ];
  return (
    <Card
      title={t(titles[list])}
      actions={
        <DialogButton title={t('add')} look="main">
          {(close) => save(undefined, close)}
        </DialogButton>
      }
    >
      {list === 'diseases' && <Notice tone="warn">{t('disease.list-note')}</Notice>}
      {list === 'tests' && <Notice tone="warn">{t('test.limits-note')}</Notice>}
      <Loaded from={rows}>
        {(all) => <Table label={t(titles[list])} rows={all} empty={t('none')} columns={columns} />}
      </Loaded>
    </Card>
  );
}

function PartField({ part, row, departments }: { part: Part; row?: Row; departments: Department[] }): ReactNode {
  const { t, named } = useText();
  const options = useOptions();
  const { name, title, kind = 'text', group, values = [], only, start, clears } = part;
  const value = row ? row[name] : start;
  const label = t(title);
  if (kind === 'check')
    return <Check label={label} name={name} defaultChecked={row ? Boolean(value) : name === 'isActive'} />;
  if (kind === 'pick')
    return (
      <Pick label={label} name={name} defaultValue={value as string | undefined} options={options(group!, values)} />
    );
  if (kind === 'department')
    return (
      <Pick
        key={departments.length}
        label={label}
        name={name}
        isNumber
        empty={only || name !== 'departmentId' ? undefined : '–'}
        defaultValue={(value as number | null) ?? undefined}
        options={departments
          .filter((one) => (one.isActive || one.id === value) && (!only || one.kind === only))
          .map((one) => ({ value: one.id, title: named(one) }))}
      />
    );
  if (kind === 'clock')
    return <Field label={label} name={name} type="time" defaultValue={clockOf(Number(value ?? 0))} />;
  return (
    <Field
      label={label}
      name={name}
      type={kind}
      inputMode={kind === 'number' ? 'decimal' : undefined}
      defaultValue={value === null || value === undefined ? '' : String(value)}
      dir={name === 'nameEn' ? 'ltr' : name === 'nameAr' ? 'rtl' : undefined}
      clears={clears}
    />
  );
}

function AddBeds({ room }: { room: Row }) {
  const { t } = useText();
  const send = useSend();
  return (
    <DialogButton title={t('beds.add')} look="quiet">
      {(close) => (
        <Form<object>
          action={t('beds.add')}
          submit={async (body) => {
            await send.mutateAsync({ path: `/rooms/${room.id}/beds`, body });
            close();
          }}
        >
          <Field label={t('beds.count')} name="count" type="number" inputMode="numeric" defaultValue={1} />
        </Form>
      )}
    </DialogButton>
  );
}

function Needs({ procedure }: { procedure: Row }) {
  const { t, named } = useText();
  const send = useSend();
  const { data: equipment = [] } = useList('equipment');
  const needed = new Set((procedure.equipment as { equipment: Named }[]).map((one) => one.equipment.id));
  return (
    <DialogButton title={t('equipment')} look="quiet">
      {(close) => (
        <Form<{ needs?: Record<string, boolean> }>
          action={t('save')}
          submit={async ({ needs = {} }) => {
            const equipmentIds = equipment.flatMap(({ id }) => (needs[`e${id}`] ? [id] : []));
            await send.mutateAsync({
              method: 'PUT',
              path: `/procedures/${procedure.id}/equipment`,
              body: { equipmentIds },
            });
            close();
          }}
        >
          <div className="wide ticks">
            {equipment.map((one) => (
              <Check key={one.id} label={named(one)} name={`needs.e${one.id}`} defaultChecked={needed.has(one.id)} />
            ))}
          </div>
        </Form>
      )}
    </DialogButton>
  );
}

interface QuestionRow extends Named {
  place: string;
  kind: string;
  departmentId: number | null;
  unit: string | null;
  minimum: string | null;
  maximum: string | null;
  isRequired: boolean;
  isMedical: boolean;
  position: number;
  isActive: boolean;
  options: Named[];
}
const kinds = ['TEXT', 'LONG_TEXT', 'NUMBER', 'DATE', 'YES_NO', 'CHOICE', 'CHOICES'];

function QuestionList() {
  const { t, code, named, comma } = useText();
  const questions = useRead<QuestionRow[]>('/setup/fields');
  return (
    <Card
      title={t('questions')}
      actions={
        <DialogButton title={t('question.add')} look="main">
          {(close) => <QuestionForm onDone={close} />}
        </DialogButton>
      }
    >
      <p className="muted">{t('questions.note')}</p>
      <Loaded from={questions}>
        {(rows) => (
          <Table
            label={t('questions')}
            rows={rows}
            empty={t('none')}
            columns={[
              { title: t('question'), show: (one) => <strong>{named(one)}</strong> },
              { title: t('question.place'), show: (one) => code('place', one.place) },
              { title: t('entry.type'), show: (one) => code('kind', one.kind) },
              { title: t('question.options'), show: (one) => one.options.map(named).join(comma), phone: 'whole' },
              {
                title: t('in-use'),
                phone: 'corner',
                show: (one) => <Badge tone={one.isActive ? 'good' : 'calm'}>{t(one.isActive ? 'yes' : 'no')}</Badge>,
              },
              {
                title: t('actions'),
                show: (one) => (
                  <DialogButton title={`${t('edit')}: ${named(one)}`} label={t('edit')} look="quiet">
                    {(close) => <QuestionForm row={one} onDone={close} />}
                  </DialogButton>
                ),
              },
            ]}
          />
        )}
      </Loaded>
    </Card>
  );
}

/** Each line of the options is "Arabic | English". */
const linesOf = (options: Named[]) => options.map(({ nameAr, nameEn }) => `${nameAr} | ${nameEn}`).join('\n');
const optionsOf = (text: string, known: Named[]) =>
  text
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => {
      const [nameAr, nameEn = nameAr] = line.split('|').map((part) => part.trim());
      return { id: known.find((one) => one.nameEn === nameEn)?.id, nameAr, nameEn };
    });

function QuestionForm({ row, onDone }: { row?: QuestionRow; onDone: () => void }) {
  const { t, named } = useText();
  const options = useOptions();
  const send = useSend();
  const { data: departments = [] } = useList('departments');
  const [kind, setKind] = useState(row?.kind ?? 'TEXT');
  return (
    <Form<Record<string, unknown>>
      action={t('save')}
      submit={async ({ options: text, departmentId = null, ...values }) => {
        const body = {
          ...values,
          departmentId,
          ...(kind.startsWith('CHOICE') && { options: optionsOf(String(text ?? ''), row?.options ?? []) }),
        };
        await send.mutateAsync(
          row ? { method: 'PATCH', path: `/setup/fields/${row.id}`, body } : { path: '/setup/fields', body },
        );
        onDone();
      }}
    >
      <Field label={t('name.ar')} name="nameAr" dir="rtl" defaultValue={row?.nameAr} />
      <Field label={t('name.en')} name="nameEn" dir="ltr" defaultValue={row?.nameEn} />
      {!row && (
        <>
          <Pick
            label={t('question.place')}
            name="place"
            options={options('place', ['PATIENT', 'VISIT', 'ADMISSION', 'SURGERY'])}
          />
          <Pick label={t('entry.type')} name="kind" value={kind} onChange={setKind} options={options('kind', kinds)} />
        </>
      )}
      <Pick
        key={departments.length}
        label={t('department')}
        name="departmentId"
        isNumber
        empty={t('all')}
        defaultValue={row?.departmentId ?? undefined}
        options={departments.map((one) => ({ value: one.id, title: named(one) }))}
      />
      {kind === 'NUMBER' && (
        <>
          <Field label={t('unit')} name="unit" defaultValue={row?.unit ?? ''} clears />
          <Field label={t('question.minimum')} name="minimum" type="number" defaultValue={row?.minimum ?? ''} clears />
          <Field label={t('question.maximum')} name="maximum" type="number" defaultValue={row?.maximum ?? ''} clears />
        </>
      )}
      {kind.startsWith('CHOICE') && (
        <Area
          label={t('question.options')}
          name="options"
          hint={t('question.options-hint')}
          rows={5}
          defaultValue={linesOf(row?.options ?? [])}
        />
      )}
      <Field label={t('question.position')} name="position" type="number" defaultValue={row?.position ?? 0} />
      <Check label={t('question.required')} name="isRequired" defaultChecked={row?.isRequired} />
      <Check label={t('question.medical')} name="isMedical" defaultChecked={row?.isMedical ?? true} />
      <Check label={t('in-use')} name="isActive" defaultChecked={row?.isActive ?? true} />
    </Form>
  );
}

interface PositionRow extends Named {
  isActive: boolean;
  staff: number;
  permissions: string[];
}

function Positions() {
  const { t, code, named, number, comma } = useText();
  const positions = useRead<{ choices: string[]; positions: PositionRow[] }>('/setup/positions');
  return (
    <Loaded from={positions}>
      {({ choices, positions: rows }) => (
        <Card
          title={t('positions')}
          actions={
            <DialogButton title={t('position.add')} look="main">
              {(close) => <PositionForm choices={choices} onDone={close} />}
            </DialogButton>
          }
        >
          <p className="muted">{t('positions.note')}</p>
          <Table
            label={t('positions')}
            rows={rows}
            empty={t('positions.none')}
            columns={[
              { title: t('name'), show: (one) => <strong>{named(one)}</strong> },
              { title: t('nav.staff'), show: (one) => number(one.staff), phone: 'corner' },
              {
                title: t('position.may'),
                phone: 'whole',
                show: (one) => one.permissions.map((may) => code('permission', may)).join(comma),
              },
              {
                title: t('actions'),
                show: (one) => (
                  <DialogButton title={`${t('edit')}: ${named(one)}`} label={t('edit')} look="quiet">
                    {(close) => <PositionForm choices={choices} row={one} onDone={close} />}
                  </DialogButton>
                ),
              },
            ]}
          />
        </Card>
      )}
    </Loaded>
  );
}

function PositionForm({ choices, row, onDone }: { choices: string[]; row?: PositionRow; onDone: () => void }) {
  const { t, code } = useText();
  const send = useSend();
  const [all, setAll] = useState<{ key: number; isOn?: boolean }>({ key: 0 });
  return (
    <Form<{ nameAr: string; nameEn: string; isActive: boolean; may?: Record<string, boolean> }>
      action={t('save')}
      submit={async ({ may = {}, ...values }) => {
        const body = { ...values, permissions: choices.filter((_, index) => may[`p${index}`]) };
        await send.mutateAsync(
          row ? { method: 'PUT', path: `/setup/positions/${row.id}`, body } : { path: '/setup/positions', body },
        );
        onDone();
      }}
      more={
        <Button look="quiet" onClick={() => setAll({ key: all.key + 1, isOn: !all.isOn })}>
          {t(all.isOn ? 'none-of-them' : 'all')}
        </Button>
      }
    >
      <Field label={t('name.ar')} name="nameAr" dir="rtl" defaultValue={row?.nameAr} />
      <Field label={t('name.en')} name="nameEn" dir="ltr" defaultValue={row?.nameEn} />
      <fieldset key={all.key} className="wide line">
        <legend>{t('position.may')}</legend>
        <div className="ticks">
          {choices.map((one, index) => (
            <Check
              key={one}
              label={code('permission', one)}
              name={`may.p${index}`}
              defaultChecked={all.isOn ?? row?.permissions.includes(one)}
            />
          ))}
        </div>
      </fieldset>
      <Check label={t('in-use')} name="isActive" defaultChecked={row?.isActive ?? true} />
    </Form>
  );
}
