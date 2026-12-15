'use client';

import { ChevronDown } from 'lucide-react';
import { cn } from './cn';
import { controlClass, useFieldControl } from './form';
import { Picker, type PickerOption } from './picker';

/** Lists longer than this get a search box. */
const SEARCH_THRESHOLD = 8;

export interface DropdownProps<V extends string> {
  options: (PickerOption & { value: V })[];
  value: V | null;
  onChange: (value: V | null) => void;
  /** Shown when nothing is chosen */
  placeholder?: string;
  /** Adds a first option that clears the value, e.g. "Any" or "No group" */
  noneLabel?: string;
  /** Search box; by default only for lists longer than 8 */
  searchable?: boolean;
  disabled?: boolean;
  /** Field height: md (40px, forms) or sm (36px, toolbars) */
  size?: 'md' | 'sm';
  className?: string;
  id?: string;
  /** Needed when the dropdown is not inside a labelled Field */
  'aria-label'?: string;
}

/**
 * The single-choice dropdown used everywhere instead of a native <select>: a field-style trigger
 * that opens the shared option panel (same look as the agent picker), with keyboard support,
 * typeahead, group headings, descriptions and leading icons. Works inside `Field` (label, hint, error).
 */
export function Dropdown<V extends string>({
  options,
  value,
  onChange,
  placeholder = 'Select…',
  noneLabel,
  searchable,
  disabled,
  size = 'md',
  className,
  ...rest
}: DropdownProps<V>) {
  // `required` isn't valid on a button; it becomes aria-required on the combobox role instead
  const { required, ...a11y } = useFieldControl(rest);
  const selected = options.find((o) => o.value === value) ?? null;
  const label = rest['aria-label'] ?? 'Options';
  const text = selected?.label ?? (value === null && noneLabel ? noneLabel : placeholder);
  const empty = !selected && !(value === null && noneLabel);

  return (
    <Picker
      label={label}
      options={options}
      value={value}
      onChange={(v) => onChange(v as V | null)}
      noneLabel={noneLabel}
      searchable={searchable ?? options.length > SEARCH_THRESHOLD}
      disabled={disabled}
      width="trigger"
      // Full width unless a width is given (cn doesn't merge, so w-full and w-36 would conflict)
      className={cn('flex', className ?? 'w-full')}
      trigger={(props, { open }) => (
        <button
          type="button"
          {...props}
          {...a11y}
          // Select-only combobox (WAI-ARIA APG): supports aria-invalid and aria-required
          role="combobox"
          aria-required={required || undefined}
          aria-label={rest['aria-label']}
          className={cn(
            controlClass,
            'flex items-center gap-2 text-left',
            size === 'sm' ? 'h-9 text-[13px]' : 'min-h-10',
            open && 'border-primary shadow-ring',
            disabled && 'cursor-not-allowed bg-subtle text-muted',
          )}
        >
          {selected?.leading && <span className="flex shrink-0 items-center">{selected.leading}</span>}
          <span className={cn('min-w-0 flex-1 truncate', empty && 'text-faint')}>{text}</span>
          <ChevronDown aria-hidden className={cn('size-4 shrink-0 text-muted transition', open && 'rotate-180')} />
        </button>
      )}
    />
  );
}
