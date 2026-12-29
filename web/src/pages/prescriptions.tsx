import { useEffect, useRef, useState } from 'react';
import { ApiError, call, useRead, useSend } from '../lib/api.ts';
import { useText } from '../lib/language.tsx';
import type { Finding, Medicine, Prescription } from '../lib/types.ts';
import { Badge, Button, ButtonLink, Card, Loaded, Notice } from '../ui/basics.tsx';
import { Check, Field, Form, Pick, ReasonButton } from '../ui/form.tsx';
import type { Allergies } from './patient-health.tsx';

export interface Item {
  medicineId?: number;
  medicineName?: string;
  amountPerDose?: number;
  doseText?: string;
  timesPerDay?: number;
  durationDays?: number;
  instructions?: string | null;
}
interface Checked {
  weightKg: number | null;
  findings: Finding[];
}

export function Prescriptions({
  noteId,
  patientId,
  mayWrite,
}: {
  noteId: number;
  patientId: number;
  mayWrite: boolean;
}) {
  const { t, day, time, number } = useText();
  const send = useSend();
  const [writing, setWriting] = useState(false);
  const list = useRead<Prescription[]>(`/consultations/${noteId}/prescriptions`);
  return (
    <Card
      title={t('prescriptions')}
      actions={
        mayWrite &&
        !writing && (
          <Button look="main" onClick={() => setWriting(true)}>
            {t('prescription.new')}
          </Button>
        )
      }
    >
      {writing && <Writer noteId={noteId} patientId={patientId} onClose={() => setWriting(false)} />}
      <Loaded from={list}>
        {(rows) =>
          rows.length === 0 && !writing ? (
            <p className="muted">{t('prescription.none')}</p>
          ) : (
            rows.map((one) => (
              <article key={one.id} className="slip">
                <div className="card-head">
                  <strong>
                    {t('prescription')} {one.id} · {day(one.createdAt)} {time(one.createdAt)}
                  </strong>
                  <div className="row">
                    {one.cancelledAt ? (
                      <Badge tone="bad">
                        {t('cancelled')}: {one.cancelReason}
                      </Badge>
                    ) : one.dispensedAt ? (
                      <Badge tone="good">{t('dispensed')}</Badge>
                    ) : (
                      <>
                        <ButtonLink to={`/print/prescription/${one.id}`}>{t('print')}</ButtonLink>
                        <Button
                          look="quiet"
                          onClick={() =>
                            send.mutate({ path: `/prescriptions/${one.id}/dispense`, body: { version: one.version } })
                          }
                        >
                          {t('dispense')}
                        </Button>
                        <ReasonButton
                          title="cancel"
                          look="quiet"
                          send={({ reason }) =>
                            send.mutateAsync({
                              path: `/prescriptions/${one.id}/cancel`,
                              body: { reason, version: one.version },
                            })
                          }
                        />
                      </>
                    )}
                  </div>
                </div>
                <ul>
                  {one.items.map((item) => (
                    <li key={item.id}>
                      <strong dir="auto">{item.medicineName}</strong>: <bdi>{item.doseText}</bdi>،{' '}
                      {t('times', { n: number(item.timesPerDay) })}، {t('for-days', { n: number(item.durationDays) })}{' '}
                      {item.instructions}
                      {item.overrideReason && (
                        <Badge tone="warn">
                          {t('override')}: {item.overrideReason}
                        </Badge>
                      )}
                    </li>
                  ))}
                </ul>
              </article>
            ))
          )
        }
      </Loaded>
    </Card>
  );
}

function Writer({ noteId, patientId, onClose }: { noteId: number; patientId: number; onClose: () => void }) {
  const { t, number, comma } = useText();
  const send = useSend();
  const { data: medicines = [] } = useRead<Medicine[]>('/medicines');
  const { data: allergies } = useRead<Allergies>(`/patients/${patientId}/allergies`);
  const { data: templates = [] } = useRead<{ id: number; name: string }[]>('/templates');
  const [lines, setLines] = useState<{ key: number; start: Item }[]>([{ key: 0, start: {} }]);
  const [checked, setChecked] = useState<Checked | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const next = useRef(1);
  /** Counts what was asked, since an older answer may arrive last and must not hide a newer warning. */
  const asked = useRef(0);
  const active = allergies?.allergies.filter(({ endedAt }) => !endedAt) ?? [];

  useEffect(() => () => clearTimeout(timer.current), []);

  /** Checks while the doctor types. The server checks again on saving, so this only informs. */
  function check({ items }: { items?: Item[] }) {
    clearTimeout(timer.current);
    const turn = ++asked.current;
    const show = (answer: Checked | null) => turn === asked.current && setChecked(answer);
    timer.current = setTimeout(() => {
      call<Checked>('POST', `/consultations/${noteId}/prescriptions/check`, { items }).then(show, () => show(null));
    }, 400);
  }
  /** Shows an answer that came another way, and drops any check still on its way. */
  function replace(answer: Checked | null) {
    clearTimeout(timer.current);
    asked.current++;
    setChecked(answer);
  }
  async function save(values: object) {
    try {
      await send.mutateAsync({ path: `/consultations/${noteId}/prescriptions`, body: values });
      onClose();
    } catch (error) {
      if (error instanceof ApiError && error.details.findings)
        replace({ weightKg: checked?.weightKg ?? null, findings: error.details.findings as Finding[] });
      throw error;
    }
  }
  async function fill(templateId: string) {
    if (!templateId) return;
    const filled = await call<Checked & { items: Item[] }>('POST', `/consultations/${noteId}/templates/${templateId}`);
    setLines(filled.items.map((start) => ({ key: next.current++, start })));
    replace(filled);
  }

  return (
    <Form<object>
      action={t('prescription.save')}
      submit={save}
      watch={check}
      more={
        <Button look="quiet" onClick={onClose}>
          {t('close')}
        </Button>
      }
    >
      {checked && (
        <p className="wide muted">
          {checked.weightKg ? t('dose.by-weight', { n: number(checked.weightKg) }) : t('dose.no-weight')}
        </p>
      )}
      {templates.length > 0 && (
        <div className="field">
          <label htmlFor="template">{t('template')}</label>
          <select id="template" onChange={(event) => void fill(event.target.value)}>
            <option value="">–</option>
            {templates.map(({ id, name }) => (
              <option key={id} value={id}>
                {name}
              </option>
            ))}
          </select>
        </div>
      )}
      {lines.map(({ key, start }, index) => (
        <Line
          key={key}
          index={index}
          start={start}
          medicines={medicines}
          findings={checked?.findings.filter(({ item }) => item === index) ?? []}
          onRemove={
            lines.length > 1
              ? () => {
                  setLines(lines.filter((line) => line.key !== key));
                  replace(null);
                }
              : undefined
          }
        />
      ))}
      <div className="wide">
        <Button onClick={() => setLines([...lines, { key: next.current++, start: {} }])}>{t('medicine.add')}</Button>
      </div>
      {active.length > 0 && (
        <div className="wide">
          <Check
            name="allergiesConfirmed"
            label={t('allergy.confirm', { list: active.map(({ substance }) => substance).join(comma) })}
          />
        </div>
      )}
      <Field label={t('note')} name="note" wide />
    </Form>
  );
}

function Line({
  index,
  start,
  medicines,
  findings,
  onRemove,
}: {
  index: number;
  start: Item;
  medicines: Medicine[];
  findings: Finding[];
  onRemove?: () => void;
}) {
  const { t, code, number } = useText();
  const [medicineId, setMedicineId] = useState(String(start.medicineId ?? ''));
  const medicine = medicines.find(({ id }) => String(id) === medicineId);
  const name = (field: string) => `items.${index}.${field}`;
  const unit = medicine ? code('unit', medicine.form) : '';
  return (
    <fieldset className="wide line">
      <legend>
        {t('medicine')} {index + 1}
      </legend>
      <div className="fields">
        <Pick
          label={t('medicine')}
          name={name('medicineId')}
          isNumber
          value={medicineId}
          onChange={setMedicineId}
          empty={t('medicine.by-hand')}
          options={medicines
            .filter(({ isActive }) => isActive)
            .map((one) => ({ value: one.id, title: `${one.name} ${one.strengthLabel}` }))}
        />
        {medicine ? (
          <Field
            label={`${t('dose.amount')} (${unit})`}
            name={name('amountPerDose')}
            type="number"
            inputMode="decimal"
            defaultValue={start.amountPerDose}
          />
        ) : (
          <>
            <Field label={t('medicine.name')} name={name('medicineName')} />
            <Field label={t('dose.text')} name={name('doseText')} />
          </>
        )}
        <Field
          label={t('dose.times')}
          name={name('timesPerDay')}
          type="number"
          inputMode="numeric"
          defaultValue={start.timesPerDay}
        />
        <Field
          label={t('dose.days')}
          name={name('durationDays')}
          type="number"
          inputMode="numeric"
          defaultValue={start.durationDays}
        />
        <Field label={t('instructions')} name={name('instructions')} defaultValue={start.instructions ?? ''} />
        {medicine?.ingredients.some(({ ingredient }) => ingredient.isAntibiotic) && (
          <Field label={t('antibiotic.reason')} name={name('antibioticReason')} />
        )}
        {findings.length > 0 && (
          <div className="wide" aria-live="polite">
            {findings.map((one) => (
              <Notice
                key={`${one.code}${one.ingredient}`}
                tone={one.level === 'stop' ? 'bad' : one.level === 'warn' ? 'warn' : 'info'}
              >
                <strong>{code('finding', one.code)}</strong> {one.ingredient}
                {one.value !== undefined && one.limit !== undefined && (
                  <>
                    {' '}
                    ·{' '}
                    {t(one.code === 'over_daily_limit' ? 'finding.day' : 'finding.kg', {
                      value: number(one.value),
                      limit: number(one.limit),
                    })}
                  </>
                )}
                {one.source && (
                  <span className="muted">
                    {' '}
                    · <bdi>{one.source}</bdi>
                  </span>
                )}
              </Notice>
            ))}
          </div>
        )}
        {findings.some(({ level }) => level === 'warn') && (
          <Field label={t('override.reason')} name={name('overrideReason')} wide />
        )}
      </div>
      {onRemove && (
        <Button look="quiet" onClick={onRemove}>
          {t('remove')}
        </Button>
      )}
    </fieldset>
  );
}
