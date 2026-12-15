'use client';

import { cn } from '@helpdesk/ui';
import { useId, type ReactNode } from 'react';

export interface RadioCardOption<V extends string> {
  value: V;
  label: ReactNode;
  description?: ReactNode;
  icon?: ReactNode;
  disabled?: boolean;
}

/** Radio group drawn as selectable cards: native radios inside a fieldset, so arrows and screen readers work. */
export function RadioCards<V extends string>({
  legend,
  options,
  value,
  onChange,
  columns = 1,
  className,
  error,
}: {
  legend: ReactNode;
  options: RadioCardOption<V>[];
  value: V;
  onChange: (value: V) => void;
  columns?: 1 | 2 | 3;
  className?: string;
  error?: string;
}) {
  const name = useId();
  return (
    <fieldset className={cn('min-w-0', className)}>
      <legend className="mb-1.5 text-[12.5px] font-semibold text-ink-2">{legend}</legend>
      <div className={cn('grid gap-2', columns === 2 && 'sm:grid-cols-2', columns === 3 && 'sm:grid-cols-3')}>
        {options.map((o) => {
          const checked = o.value === value;
          return (
            <label
              key={o.value}
              className={cn(
                'flex min-w-0 cursor-pointer items-start gap-3 rounded-lg border px-3.5 py-3 transition has-[:focus-visible]:shadow-ring',
                checked ? 'border-primary bg-primary-50/60' : 'border-line hover:border-field-hover',
                o.disabled && 'cursor-not-allowed opacity-55',
              )}
            >
              <input
                type="radio"
                name={name}
                value={o.value}
                checked={checked}
                disabled={o.disabled}
                onChange={() => onChange(o.value)}
                className="mt-0.5 size-4 shrink-0 accent-primary"
              />
              {o.icon && <span className="mt-px text-primary [&_svg]:size-4">{o.icon}</span>}
              <span className="min-w-0 flex-1">
                <span className="block text-[13px] font-semibold text-ink">{o.label}</span>
                {o.description && <span className="block text-[12px] text-muted">{o.description}</span>}
              </span>
            </label>
          );
        })}
      </div>
      {error && <p className="mt-1.5 text-[11.5px] font-medium text-danger">{error}</p>}
    </fieldset>
  );
}
