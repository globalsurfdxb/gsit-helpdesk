'use client';

import { DURATION_UNITS, splitMinutes, toMinutes, type DurationRange, type DurationUnit } from '@helpdesk/api';
import { Dropdown, Field, Input } from '@helpdesk/ui';
import { useId, useState, type ComponentProps } from 'react';

// Short labels keep a range (two boxes and a unit) on one line in a half-width column
const UNIT_OPTIONS = DURATION_UNITS.map((u) => ({ value: u.key, label: u.key === 'day' ? 'days' : u.key }));
const unitMinutes = (unit: DurationUnit) => DURATION_UNITS.find((u) => u.key === unit)!.minutes;

/** The largest unit both ends convert to cleanly */
function unitFor(values: number[]): DurationUnit {
  const units: DurationUnit[] = ['day', 'hr', 'min'];
  return units.find((u) => values.every((v) => !Number.isFinite(v) || v % unitMinutes(u) === 0 || (u === 'hr' && v % 30 === 0))) ?? 'min';
}

/** Shows minutes in the chosen unit; an empty box gives NaN, which the schema reports as required */
const shown = (m: number, unit: DurationUnit) => (Number.isFinite(m) ? String(+(m / unitMinutes(unit)).toFixed(2)) : '');
const parsed = (text: string, unit: DurationUnit) => (text.trim() === '' ? Number.NaN : toMinutes(Number(text), unit));

/**
 * Number box that keeps what is typed (so "1." or "0.5" can be entered) and reports minutes.
 * Remount it with a new key when the unit changes.
 */
function AmountInput({
  minutes,
  unit,
  onChange,
  ...rest
}: {
  minutes: number;
  unit: DurationUnit;
  onChange: (minutes: number) => void;
} & Omit<ComponentProps<typeof Input>, 'value' | 'onChange'>) {
  const [text, setText] = useState(() => shown(minutes, unit));
  return (
    <Input
      {...rest}
      type="number"
      inputMode="decimal"
      min={0}
      step="any"
      value={text}
      onChange={(e) => {
        setText(e.target.value);
        onChange(parsed(e.target.value, unit));
      }}
    />
  );
}

/** One duration, e.g. a resolution target of 8 hours. Stored in minutes. */
export function DurationField({
  label,
  value,
  onChange,
  error,
  hint,
  required,
}: {
  label: string;
  value: number;
  onChange: (minutes: number) => void;
  error?: string;
  hint?: string;
  required?: boolean;
}) {
  const [unit, setUnit] = useState<DurationUnit>(() => (Number.isFinite(value) ? splitMinutes(value).unit : 'hr'));
  const unitId = useId();
  return (
    <Field label={label} error={error} hint={hint} required={required}>
      <div className="flex gap-2">
        <div className="w-24">
          <AmountInput key={unit} minutes={value} unit={unit} onChange={onChange} />
        </div>
        {/* Its own id: the field's id belongs to the number box */}
        <Dropdown id={unitId} aria-label={`${label} unit`} options={UNIT_OPTIONS} value={unit} onChange={(u) => u && setUnit(u)} className="w-24" />
      </div>
    </Field>
  );
}

/** A response window, e.g. 0–10 minutes or 1–4 hours: two numbers sharing one unit. */
export function DurationRangeField({
  label,
  value,
  onChange,
  errors = {},
  hint,
}: {
  label: string;
  value: DurationRange;
  onChange: (range: DurationRange) => void;
  /** Keyed by minMinutes / maxMinutes */
  errors?: Record<string, string | undefined>;
  hint?: string;
}) {
  const [unit, setUnit] = useState<DurationUnit>(() => unitFor([value.minMinutes, value.maxMinutes]));
  const error = errors.minMinutes ?? errors.maxMinutes;
  return (
    <fieldset>
      <legend className="mb-1.5 text-[12.5px] font-semibold text-ink-2">{label}</legend>
      <div className="flex items-center gap-2">
        <div className="w-16">
          <AmountInput
            key={unit}
            aria-label={`${label} from`}
            aria-invalid={Boolean(errors.minMinutes) || undefined}
            minutes={value.minMinutes}
            unit={unit}
            onChange={(minMinutes) => onChange({ ...value, minMinutes })}
          />
        </div>
        <span aria-hidden className="text-muted">
          –
        </span>
        <div className="w-16">
          <AmountInput
            key={unit}
            aria-label={`${label} to`}
            aria-invalid={Boolean(errors.maxMinutes) || undefined}
            minutes={value.maxMinutes}
            unit={unit}
            onChange={(maxMinutes) => onChange({ ...value, maxMinutes })}
          />
        </div>
        <Dropdown aria-label={`${label} unit`} options={UNIT_OPTIONS} value={unit} onChange={(u) => u && setUnit(u)} className="w-24" />
      </div>
      {error ? <p className="mt-1.5 text-[11.5px] font-medium text-danger">{error}</p> : hint && <p className="mt-1.5 text-[11.5px] text-muted">{hint}</p>}
    </fieldset>
  );
}
