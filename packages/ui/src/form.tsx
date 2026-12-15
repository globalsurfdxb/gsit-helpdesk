'use client';

import { Check, ChevronDown, Search, X } from 'lucide-react';
import {
  createContext,
  type AriaAttributes,
  forwardRef,
  useContext,
  useId,
  type InputHTMLAttributes,
  type ReactNode,
  type SelectHTMLAttributes,
  type TextareaHTMLAttributes,
} from 'react';
import { cn } from './cn';

// ---------------------------------------------------------------------------
// Field: label, hint and error wired to the control by id (no cloneElement)
// ---------------------------------------------------------------------------

interface FieldContextValue {
  id: string;
  describedBy?: string;
  invalid: boolean;
  required: boolean;
}

const FieldContext = createContext<FieldContextValue | null>(null);

/** Inside a <Field>, controls pick up id, aria-describedby and aria-invalid automatically. */
export function useFieldControl(props: { id?: string; 'aria-describedby'?: string; 'aria-invalid'?: AriaAttributes['aria-invalid']; required?: boolean }) {
  const field = useContext(FieldContext);
  return {
    id: props.id ?? field?.id,
    'aria-describedby': cn(props['aria-describedby'], field?.describedBy) || undefined,
    'aria-invalid': props['aria-invalid'] ?? (field?.invalid || undefined),
    required: props.required ?? field?.required,
  };
}

export interface FieldProps {
  label: ReactNode;
  children: ReactNode;
  hint?: ReactNode;
  error?: string | null;
  required?: boolean;
  /** Extra element on the label row, e.g. a link */
  aside?: ReactNode;
  className?: string;
  /** Visually hide the label (it stays available to screen readers) */
  hideLabel?: boolean;
  id?: string;
}

export function Field({ label, children, hint, error, required = false, aside, className, hideLabel, id }: FieldProps) {
  const auto = useId();
  const controlId = id ?? `f${auto}`;
  const hintId = hint ? `${controlId}-hint` : undefined;
  const errorId = error ? `${controlId}-error` : undefined;
  return (
    <FieldContext.Provider value={{ id: controlId, describedBy: cn(hintId, errorId) || undefined, invalid: Boolean(error), required }}>
      <div className={cn('flex min-w-0 flex-col gap-1.5', className)}>
        <div className={cn('flex items-center justify-between gap-2', hideLabel && 'sr-only')}>
          <label htmlFor={controlId} className="text-[12.5px] font-semibold text-ink-2">
            {label}
            {required && (
              <span aria-hidden className="ml-0.5 text-danger">
                *
              </span>
            )}
          </label>
          {aside}
        </div>
        {children}
        {hint && !error && (
          <p id={hintId} className="text-[11.5px] text-muted">
            {hint}
          </p>
        )}
        {error && (
          <p id={errorId} className="text-[11.5px] font-medium text-danger">
            {error}
          </p>
        )}
      </div>
    </FieldContext.Provider>
  );
}

/** Shared look of inputs, selects and textareas (GS HRMS .fg). */
export const controlClass =
  'w-full min-w-0 rounded-md border border-field bg-surface px-3 text-[13.5px] text-ink placeholder:text-faint transition ' +
  'hover:border-field-hover focus:border-primary focus:shadow-ring focus:outline-none ' +
  'disabled:cursor-not-allowed disabled:bg-subtle disabled:text-muted ' +
  'aria-invalid:border-danger aria-invalid:focus:shadow-[0_0_0_3px_rgba(239,68,68,.16)]';

export const Input = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement>>(function Input({ className, ...rest }, ref) {
  const a11y = useFieldControl(rest);
  return <input ref={ref} {...rest} {...a11y} className={cn(controlClass, 'min-h-10', className)} />;
});

export const Textarea = forwardRef<HTMLTextAreaElement, TextareaHTMLAttributes<HTMLTextAreaElement>>(function Textarea({ className, rows = 4, ...rest }, ref) {
  const a11y = useFieldControl(rest);
  return <textarea ref={ref} rows={rows} {...rest} {...a11y} className={cn(controlClass, 'resize-y py-2.5 leading-relaxed', className)} />;
});

/**
 * @deprecated Native select. Use `Dropdown` (or `Combobox` for server-side search) so every
 * dropdown in the app looks and behaves the same; see "Dropdowns" in the README.
 */
export const Select = forwardRef<HTMLSelectElement, SelectHTMLAttributes<HTMLSelectElement>>(function Select({ className, children, ...rest }, ref) {
  const a11y = useFieldControl(rest);
  return (
    <div className={cn('relative', className)}>
      <select ref={ref} {...rest} {...a11y} className={cn(controlClass, 'min-h-10 cursor-pointer appearance-none pr-9')}>
        {children}
      </select>
      <ChevronDown aria-hidden className="pointer-events-none absolute top-1/2 right-3 size-4 -translate-y-1/2 text-muted" />
    </div>
  );
});

export interface SearchInputProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'onChange' | 'value'> {
  value: string;
  onValueChange: (value: string) => void;
  /** Accessible name when there is no visible label */
  label: string;
}

/** Toolbar search box with a clear button (GS HRMS .tbar search). */
export function SearchInput({ value, onValueChange, label, className, placeholder, ...rest }: SearchInputProps) {
  return (
    <div className={cn('relative min-w-0', className)}>
      <Search aria-hidden className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-faint" />
      <input
        type="search"
        aria-label={label}
        value={value}
        placeholder={placeholder ?? label}
        onChange={(e) => onValueChange(e.target.value)}
        className={cn(controlClass, 'min-h-[38px] rounded-md pr-8 pl-9 [&::-webkit-search-cancel-button]:hidden')}
        {...rest}
      />
      {value && (
        <button
          type="button"
          onClick={() => onValueChange('')}
          aria-label="Clear search"
          className="absolute top-1/2 right-2 grid size-6 -translate-y-1/2 place-items-center rounded-md text-faint hover:bg-primary-50 hover:text-primary"
        >
          <X className="size-3.5" />
        </button>
      )}
    </div>
  );
}

export interface CheckboxProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'type'> {
  label?: ReactNode;
  description?: ReactNode;
  indeterminate?: boolean;
}

export const Checkbox = forwardRef<HTMLInputElement, CheckboxProps>(function Checkbox(
  { label, description, className, indeterminate = false, id, ...rest },
  ref,
) {
  const auto = useId();
  const inputId = id ?? `cb${auto}`;
  const box = (
    <span className="relative inline-grid size-[18px] shrink-0 place-items-center">
      <input
        ref={(el) => {
          if (el) el.indeterminate = indeterminate;
          if (typeof ref === 'function') ref(el);
          else if (ref) ref.current = el;
        }}
        id={inputId}
        type="checkbox"
        aria-checked={indeterminate ? 'mixed' : undefined}
        className="peer size-[18px] cursor-pointer appearance-none rounded border border-field bg-surface transition checked:border-primary checked:bg-primary indeterminate:border-primary indeterminate:bg-primary hover:border-field-hover focus-visible:shadow-ring disabled:cursor-not-allowed disabled:opacity-50"
        {...rest}
      />
      <Check aria-hidden strokeWidth={3} className="pointer-events-none absolute size-3 text-white opacity-0 peer-checked:opacity-100" />
      {indeterminate && <span aria-hidden className="pointer-events-none absolute h-0.5 w-2 rounded bg-white" />}
    </span>
  );
  if (!label) return <span className={className}>{box}</span>;
  return (
    <label htmlFor={inputId} className={cn('flex cursor-pointer items-start gap-2.5', rest.disabled && 'cursor-not-allowed opacity-60', className)}>
      <span className="pt-px">{box}</span>
      <span className="min-w-0">
        <span className="block text-[13px] font-medium text-ink">{label}</span>
        {description && <span className="block text-[12px] text-muted">{description}</span>}
      </span>
    </label>
  );
});

export interface ToggleProps {
  checked: boolean;
  onChange: (checked: boolean) => void;
  label: ReactNode;
  description?: ReactNode;
  disabled?: boolean;
  /** Hide the label visually (it stays the accessible name) */
  hideLabel?: boolean;
  className?: string;
}

/** On/off switch (GS HRMS .tgl): 38×22, primary when on. */
export function Toggle({ checked, onChange, label, description, disabled, hideLabel, className }: ToggleProps) {
  const id = useId();
  return (
    <div className={cn('flex items-start justify-between gap-4', className)}>
      <div className={cn('min-w-0', hideLabel && 'sr-only')}>
        <label htmlFor={id} className="block cursor-pointer text-[13px] font-medium text-ink">
          {label}
        </label>
        {description && <p className="text-[12px] text-muted">{description}</p>}
      </div>
      <button
        id={id}
        type="button"
        role="switch"
        aria-checked={checked}
        disabled={disabled}
        onClick={() => onChange(!checked)}
        className={cn(
          'relative h-[22px] w-[38px] shrink-0 rounded-full transition disabled:cursor-not-allowed disabled:opacity-50',
          checked ? 'bg-primary' : 'bg-[#d5dbe6]',
        )}
      >
        <span
          aria-hidden
          className={cn('absolute top-[3px] left-[3px] size-4 rounded-full bg-white shadow transition-transform', checked && 'translate-x-4')}
        />
      </button>
    </div>
  );
}
