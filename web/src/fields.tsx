import { useEffect, useId, useRef, useState, type ReactNode } from 'react';

export function Field({ label, children }: { label: string; children: (id: string) => ReactNode }) {
  const id = useId();
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      {children(id)}
    </div>
  );
}

interface TextFieldProps {
  label: string;
  value: string;
  onCommit: (value: string) => Promise<boolean>;
  multiline?: boolean;
  required?: boolean;
  placeholder?: string;
  maxLength?: number;
}

/** Text input that saves when it loses focus or on Enter. Escape restores the saved value. */
export function TextField({ label, value, onCommit, multiline, required, placeholder, maxLength }: TextFieldProps) {
  const [draft, setDraft] = useState(value);
  const cancelled = useRef(false);
  useEffect(() => setDraft(value), [value]);

  async function save() {
    if (cancelled.current || draft === value) {
      cancelled.current = false;
      return;
    }
    if (required && draft.trim() === '') return setDraft(value);
    if (!(await onCommit(draft))) setDraft(value);
  }

  const props = {
    value: draft,
    placeholder,
    maxLength,
    onChange: (event: { target: { value: string } }) => setDraft(event.target.value),
    onBlur: () => void save(),
    onKeyDown: (event: React.KeyboardEvent<HTMLInputElement | HTMLTextAreaElement>) => {
      if (event.key === 'Escape') {
        cancelled.current = draft !== value;
        setDraft(value);
        event.currentTarget.blur();
      } else if (event.key === 'Enter' && !multiline) {
        event.currentTarget.blur();
      }
    },
  };
  return (
    <Field label={label}>
      {(id) => (multiline ? <textarea id={id} rows={3} {...props} /> : <input id={id} {...props} />)}
    </Field>
  );
}

interface SelectFieldProps<T extends string> {
  label: string;
  value: T | null;
  options: readonly T[];
  labels?: Partial<Record<T, string>>;
  /** Adds an option for "no value". */
  emptyLabel?: string;
  onChange: (value: T | null) => void;
}

export function SelectField<T extends string>({ label, value, options, labels, emptyLabel, onChange }: SelectFieldProps<T>) {
  return (
    <Field label={label}>
      {(id) => (
        <select id={id} value={value ?? ''} onChange={(event) => onChange((event.target.value || null) as T | null)}>
          {emptyLabel !== undefined && <option value="">{emptyLabel}</option>}
          {options.map((option) => (
            <option key={option} value={option}>{labels?.[option] ?? option}</option>
          ))}
        </select>
      )}
    </Field>
  );
}
