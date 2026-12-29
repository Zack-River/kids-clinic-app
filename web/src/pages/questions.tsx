import { useRead, useSend } from '../lib/api.ts';
import { useText } from '../lib/language.tsx';
import type { Named } from '../lib/lists.ts';
import { useCan } from '../lib/session.tsx';
import type { Permission } from '../lib/types.ts';
import { Card } from '../ui/basics.tsx';
import { Area, Check, Field, Form, Pick } from '../ui/form.tsx';

export type Place = 'PATIENT' | 'VISIT' | 'ADMISSION' | 'SURGERY';
interface Question extends Named {
  kind: 'TEXT' | 'LONG_TEXT' | 'NUMBER' | 'DATE' | 'YES_NO' | 'CHOICE' | 'CHOICES';
  unit: string | null;
  minimum: number | null;
  maximum: number | null;
  isRequired: boolean;
  options: Named[];
  value: string | number | boolean | number[] | null;
}
const writers: Record<Place, Permission[]> = {
  PATIENT: ['family.write', 'allergy'],
  VISIT: ['visit.write', 'measure'],
  ADMISSION: ['admit', 'ward'],
  SURGERY: ['surgery.plan', 'surgery.team'],
};

/** The questions that this place added itself. Nothing shows when there are none. */
export function Questions({ place, id }: { place: Place; id: number }) {
  const { t, named, code, day, number, comma } = useText();
  const can = useCan();
  const send = useSend();
  const path = `/forms/${place}/${id}`;
  const { data = [] } = useRead<Question[]>(path);
  if (!data.length) return null;

  const shown = ({ kind, value, unit, options }: Question): string => {
    if (value === null) return '–';
    if (kind === 'YES_NO') return code('answer', String(value));
    if (kind === 'DATE') return day(String(value));
    if (kind === 'NUMBER') return [number(Number(value), 3), unit].filter(Boolean).join(' ');
    if (kind === 'CHOICE' || kind === 'CHOICES')
      return options
        .filter((one) => [value].flat().includes(one.id))
        .map(named)
        .join(comma);
    return String(value);
  };
  if (!writers[place].some(can)) {
    return (
      <Card title={t('questions')}>
        <dl className="facts">
          {data.map((one) => [<dt key={`${one.id}q`}>{named(one)}</dt>, <dd key={one.id}>{shown(one)}</dd>])}
        </dl>
      </Card>
    );
  }
  return (
    <Card title={t('questions')}>
      <Form<{ answers?: (string | number)[]; many?: Record<string, Record<string, boolean>> }>
        key={JSON.stringify(data.map(({ id: one, value }) => [one, value]))}
        action={t('save')}
        submit={({ answers = [], many = {} }) =>
          send.mutateAsync({
            method: 'PUT',
            path,
            body: {
              answers: Object.fromEntries(
                data.map(({ id: one, kind }) => {
                  const chosen = Object.entries(many[`f${one}`] ?? {}).flatMap(([name, isOn]) =>
                    isOn ? [Number(name.slice(1))] : [],
                  );
                  const value = answers[one] ?? null;
                  if (kind === 'CHOICES') return [one, chosen];
                  return [one, kind === 'YES_NO' && value !== null ? value === 'true' : value];
                }),
              ),
            },
          })
        }
      >
        {data.map((one) => {
          const label = [named(one), one.unit && `(${one.unit})`, one.isRequired && '*'].filter(Boolean).join(' ');
          const name = `answers.${one.id}`;
          const text = one.value === null ? '' : String(one.value);
          if (one.kind === 'LONG_TEXT') return <Area key={one.id} label={label} name={name} defaultValue={text} />;
          if (one.kind === 'CHOICES')
            return (
              <fieldset key={one.id} className="wide line">
                <legend>{label}</legend>
                <div className="row">
                  {one.options.map((option) => (
                    <Check
                      key={option.id}
                      label={named(option)}
                      name={`many.f${one.id}.o${option.id}`}
                      defaultChecked={Array.isArray(one.value) && one.value.includes(option.id)}
                    />
                  ))}
                </div>
              </fieldset>
            );
          if (one.kind === 'YES_NO' || one.kind === 'CHOICE')
            return (
              <Pick
                key={one.id}
                label={label}
                name={name}
                empty="–"
                isNumber={one.kind === 'CHOICE'}
                defaultValue={text}
                options={
                  one.kind === 'CHOICE'
                    ? one.options.map((option) => ({ value: option.id, title: named(option) }))
                    : ['true', 'false'].map((value) => ({ value, title: code('answer', value) }))
                }
              />
            );
          const type = one.kind === 'NUMBER' ? 'number' : one.kind === 'DATE' ? 'date' : 'text';
          return <Field key={one.id} label={label} name={name} type={type} defaultValue={text} />;
        })}
      </Form>
    </Card>
  );
}
