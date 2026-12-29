import {
  createContext,
  type InputHTMLAttributes,
  type ReactNode,
  type SubmitEvent,
  useContext,
  useEffect,
  useId,
  useRef,
  useState,
} from 'react';
import { ApiError } from '../lib/api.ts';
import { useText } from '../lib/language.tsx';
import type { Word } from '../lib/words.ts';
import { Button, Failure } from './basics.tsx';
import { Icon } from './icons.tsx';

type Values = Record<string, unknown>;
const Errors = createContext<Record<string, string>>({});

/** guardian.person.phone becomes { guardian: { person: { phone } } }, the shape the API reads and names in its errors. */
function put(target: Values, path: string, value: unknown): void {
  const parts = path.split('.');
  let place = target;
  for (const [index, part] of parts.slice(0, -1).entries()) {
    place = (place[part] ??= /^\d+$/.test(parts[index + 1]) ? [] : {}) as Values;
  }
  place[parts.at(-1)!] = value;
}

function read(form: HTMLFormElement): Values {
  const values: Values = {};
  for (const field of form.elements) {
    if (!(
      field instanceof HTMLInputElement ||
      field instanceof HTMLSelectElement ||
      field instanceof HTMLTextAreaElement
    ))
      continue;
    if (!field.name || field.disabled) continue;
    if (field instanceof HTMLInputElement && field.type === 'checkbox') put(values, field.name, field.checked);
    else if (field.value.trim() === '') {
      if (field.dataset.empty === 'null') put(values, field.name, null);
    } else put(values, field.name, field.dataset.kind === 'number' ? Number(field.value) : field.value.trim());
  }
  return values;
}

interface FormProps<T> {
  /** Sends the values. Anything the server refuses is shown beside its field. */
  submit: (values: T) => Promise<unknown>;
  children: ReactNode;
  action: string;
  look?: 'main' | 'danger';
  /** Other buttons beside the main one. */
  more?: ReactNode;
  resets?: boolean;
  /** Hears every change, for a live check. */
  watch?: (values: T) => void;
  /** Sends the raw form, for one with a file in it. */
  hasFile?: boolean;
}

export function Form<T = any>({ submit, children, action, look = 'main', more, resets, watch, hasFile }: FormProps<T>) {
  const { code } = useText();
  const [error, setError] = useState<ApiError | null>(null);
  /** Refused values that have no field here, shown above the form. */
  const [homeless, setHomeless] = useState<[string, string][]>([]);
  const [busy, setBusy] = useState(false);
  const form = useRef<HTMLFormElement>(null);

  useEffect(() => {
    if (error) form.current?.querySelector<HTMLElement>('[aria-invalid=true]')?.focus();
  }, [error]);

  async function send(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      await submit((hasFile ? new FormData(form.current!) : read(form.current!)) as T);
      if (resets) form.current?.reset();
    } catch (problem) {
      if (!(problem instanceof ApiError)) throw problem;
      setHomeless(Object.entries(problem.fields).filter(([name]) => !form.current?.elements.namedItem(name)));
      setError(problem);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Errors value={error?.fields ?? {}}>
      <form ref={form} onSubmit={send} onChange={watch && (() => watch(read(form.current!) as T))} noValidate>
        {error && <Failure error={error} />}
        {error &&
          homeless.map(([name, problem]) => (
            <p key={name} className="field-error">
              {code('field', problem)}
            </p>
          ))}
        <div className="fields">{children}</div>
        <div className="row end">
          {more}
          <Button type="submit" look={look} busy={busy}>
            {action}
          </Button>
        </div>
      </form>
    </Errors>
  );
}

function Around({
  label,
  hint,
  name,
  wide,
  children,
}: {
  label: string;
  hint?: string;
  name: string;
  wide?: boolean;
  children: (props: { id: string; 'aria-invalid'?: true; 'aria-describedby'?: string }) => ReactNode;
}) {
  const { code } = useText();
  const id = useId();
  const problem = useContext(Errors)[name];
  const about = [problem && `${id}-error`, hint && `${id}-hint`].filter(Boolean).join(' ');
  return (
    <div className={wide ? 'field wide' : 'field'}>
      <label htmlFor={id}>{label}</label>
      {children({ id, 'aria-invalid': problem ? true : undefined, 'aria-describedby': about || undefined })}
      {problem && (
        <p className="field-error" id={`${id}-error`}>
          {code('field', problem)}
        </p>
      )}
      {hint && (
        <p className="hint" id={`${id}-hint`}>
          {hint}
        </p>
      )}
    </div>
  );
}

interface FieldProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'name'> {
  label: string;
  name: string;
  hint?: string;
  wide?: boolean;
  /** Sends null when left empty, to clear a saved value. */
  clears?: boolean;
}

export const Field = ({ label, name, hint, wide, clears, type = 'text', ...rest }: FieldProps) => (
  <Around {...{ label, name, hint, wide }}>
    {(props) => (
      <input
        {...rest}
        {...props}
        name={name}
        type={type}
        step={type === 'number' ? (rest.step ?? 'any') : undefined}
        data-kind={type === 'number' ? 'number' : undefined}
        data-empty={clears ? 'null' : undefined}
      />
    )}
  </Around>
);

/** A day and a time by the clinic's clock, sent as a moment. */
export function When({
  label,
  name,
  value,
  inHours = 0,
}: {
  label: string;
  name: string;
  value?: string;
  /** Where it starts when there is no value: this many hours from now. */
  inHours?: number;
}) {
  const { clock, dayOf, moment } = useText();
  const [text, setText] = useState(() => {
    const at = value ? new Date(value) : new Date(Math.ceil(Date.now() / 900_000) * 900_000 + inHours * 3_600_000);
    return `${dayOf(at)}T${clock(at)}`;
  });
  const [day, time] = text.split('T');
  return (
    <Around label={label} name={name}>
      {(props) => (
        <>
          <input {...props} type="datetime-local" value={text} onChange={(event) => setText(event.target.value)} />
          <input type="hidden" name={name} value={day && time ? moment(day, time) : ''} />
        </>
      )}
    </Around>
  );
}

export const Area = ({
  label,
  name,
  hint,
  rows = 3,
  ...rest
}: {
  label: string;
  name: string;
  hint?: string;
  rows?: number;
  defaultValue?: string;
  readOnly?: boolean;
}) => (
  <Around {...{ label, name, hint }} wide>
    {(props) => <textarea {...rest} {...props} name={name} rows={rows} data-empty="null" />}
  </Around>
);

interface PickProps {
  label: string;
  name: string;
  hint?: string;
  options: { value: string | number; title: string }[];
  /** Adds an empty first line. */
  empty?: string;
  isNumber?: boolean;
  /** Sends null for the empty line, to clear a saved value. */
  clears?: boolean;
  defaultValue?: string | number;
  value?: string | number;
  onChange?: (value: string) => void;
}

export const Pick = ({ label, name, hint, options, empty, isNumber, clears, onChange, ...rest }: PickProps) => (
  <Around {...{ label, name, hint }}>
    {(props) => (
      <select
        {...rest}
        {...props}
        name={name}
        data-kind={isNumber ? 'number' : undefined}
        data-empty={clears ? 'null' : undefined}
        onChange={onChange && ((event) => onChange(event.target.value))}
      >
        {empty !== undefined && <option value="">{empty}</option>}
        {options.map(({ value, title }) => (
          <option key={value} value={value}>
            {title}
          </option>
        ))}
      </select>
    )}
  </Around>
);

export function Check({ label, name, defaultChecked }: { label: string; name: string; defaultChecked?: boolean }) {
  return (
    <label className="check">
      <input type="checkbox" name={name} defaultChecked={defaultChecked} />
      <span>{label}</span>
    </label>
  );
}

/** Choices for one group of codes, such as every visit type. */
export function useOptions() {
  const { code } = useText();
  return (group: string, values: readonly string[]) => values.map((value) => ({ value, title: code(group, value) }));
}

/** A window over the page. The browser keeps the focus inside, and Escape closes it. */
export function Dialog({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const { t } = useText();
  const id = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const element = dialog.current!;
    element.showModal();
    return () => element.close();
  }, []);
  return (
    <dialog
      ref={dialog}
      aria-labelledby={id}
      onCancel={onClose}
      onClick={(event) => event.target === dialog.current && onClose()}
    >
      <div className="dialog">
        <div className="card-head">
          <h2 id={id}>{title}</h2>
          <Button look="quiet" onClick={onClose} aria-label={t('close')}>
            <Icon name="close" />
          </Button>
        </div>
        {children}
      </div>
    </dialog>
  );
}

/** A button that opens a window with a form in it, and closes it when the form is accepted. */
export function DialogButton({
  title,
  label,
  look,
  children,
}: {
  title: string;
  label?: string;
  look?: 'main' | 'plain' | 'danger' | 'quiet';
  children: (close: () => void) => ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const close = () => setOpen(false);
  return (
    <>
      <Button look={look} onClick={() => setOpen(true)}>
        {label ?? title}
      </Button>
      {open && (
        <Dialog title={title} onClose={close}>
          {children(close)}
        </Dialog>
      )}
    </>
  );
}

/** Asks for a reason before something that is kept and logged. */
export function ReasonButton({
  title,
  action,
  look = 'plain',
  name = 'reason',
  send,
}: {
  title: Word;
  action?: Word;
  look?: 'plain' | 'danger' | 'quiet';
  name?: string;
  send: (values: Record<string, string>) => Promise<unknown>;
}) {
  const { t } = useText();
  return (
    <DialogButton title={t(title)} look={look}>
      {(close) => (
        <Form<Record<string, string>>
          action={t(action ?? title)}
          look={look === 'danger' ? 'danger' : 'main'}
          submit={async (values) => {
            await send(values);
            close();
          }}
        >
          <Field label={t('reason')} name={name} wide autoFocus />
        </Form>
      )}
    </DialogButton>
  );
}
