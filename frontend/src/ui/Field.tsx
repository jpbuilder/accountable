// A labelled form field with its error beside it (R21), and the client-side checks from spec 4.6.
// Shared by the four forms (organization, contact, deal, activity), so it lives in ui/ (decision 20).

import { useId, type ReactNode } from 'react';

export interface ControlProps {
  id: string;
  'aria-invalid': boolean | undefined;
  'aria-describedby': string | undefined;
}

interface FieldProps {
  label: string;
  error?: string;
  hint?: string;
  className?: string;
  children: (control: ControlProps) => ReactNode;
}

export function Field({ label, error, hint, className, children }: FieldProps) {
  const id = useId();
  const errorId = `${id}-error`;
  const hintId = `${id}-hint`;
  const describedBy = [hint ? hintId : '', error ? errorId : ''].filter(Boolean).join(' ') || undefined;
  return (
    <div className={['field', className].filter(Boolean).join(' ')}>
      <label htmlFor={id}>{label}</label>
      {children({ id, 'aria-invalid': error ? true : undefined, 'aria-describedby': describedBy })}
      {hint && (
        <span className="hint" id={hintId}>
          {hint}
        </span>
      )}
      {error && (
        <span className="field-error" id={errorId}>
          {error}
        </span>
      )}
    </div>
  );
}

/** Move focus to the first field with an error, so a screen reader reads it and its message. */
export function focusFirstError(form: HTMLFormElement | null) {
  const target = form?.querySelector<HTMLElement>('[aria-invalid="true"]');
  target?.focus();
}

// The checks in spec 4.6. Each returns an error message, or '' when the value is fine.

export function checkName(value: string): string {
  const trimmed = value.trim();
  if (!trimmed) return 'Enter a name.';
  if (trimmed.length > 200) return 'Use 200 characters or fewer.';
  return '';
}

export function checkLength(value: string, limit: number): string {
  return value.trim().length > limit ? `Use ${limit.toLocaleString('en-US')} characters or fewer.` : '';
}

export function checkEmail(value: string): string {
  const trimmed = value.trim();
  if (trimmed.length > 200) return 'Use 200 characters or fewer.';
  if (trimmed && !/^[^@\s]+@[^@\s]+$/.test(trimmed)) return 'Enter an email address, such as name@example.com.';
  return '';
}

/** Keep only the messages that are set. */
export function onlyErrors(errors: Record<string, string>): Record<string, string> {
  return Object.fromEntries(Object.entries(errors).filter(([, message]) => message));
}
