'use client';

import type { ID, ServicePlan } from '@helpdesk/api';
import { cn, controlClass, Picker, useFieldControl } from '@helpdesk/ui';
import { ChevronDown } from 'lucide-react';
import { PlanSummary } from './plan-display';

export const NO_PLAN_LABEL = 'No plan (pay as you go)';

/**
 * Field-style plan chooser with a live preview of the highlighted plan's card.
 * Archived plans are offered only when they are the current value.
 */
export function PlanPicker({
  plans,
  value,
  onChange,
  disabled,
}: {
  plans: ServicePlan[];
  value: ID | null;
  onChange: (id: ID | null) => void;
  disabled?: boolean;
}) {
  // `required` isn't valid on a button; it becomes aria-required on the combobox role
  const { required, ...control } = useFieldControl({});
  const selected = plans.find((p) => p.id === value) ?? null;
  const options = plans
    .filter((p) => !p.archived || p.id === value)
    .map((p) => ({
      value: p.id,
      label: p.name,
      description: [p.archived && 'Archived', `SLA: ${p.slaPolicyName}`].filter(Boolean).join(' · '),
    }));

  return (
    <Picker
      label="Plans"
      options={options}
      value={value}
      onChange={onChange}
      noneLabel={NO_PLAN_LABEL}
      searchable={false}
      disabled={disabled}
      width="trigger"
      className="flex w-full"
      previewWidth={300}
      preview={(id) => {
        const plan = plans.find((p) => p.id === id);
        return (
          <div className="p-4">
            {plan ? (
              <PlanSummary plan={plan} />
            ) : (
              <div className="text-[12.5px] text-ink-2">
                <p className="font-semibold text-heading">{NO_PLAN_LABEL}</p>
                <p className="mt-1 text-muted">The company is billed per job. Choose its SLA policy directly.</p>
              </div>
            )}
          </div>
        );
      }}
      trigger={(props, { open }) => (
        <button
          type="button"
          {...props}
          {...control}
          role="combobox"
          aria-expanded={props['aria-expanded']}
          aria-controls={props['aria-controls']}
          aria-required={required || undefined}
          className={cn(
            controlClass,
            'flex min-h-10 items-center gap-2 text-left',
            open && 'border-primary shadow-ring',
            disabled && 'cursor-not-allowed bg-subtle text-muted',
          )}
        >
          <span className="min-w-0 flex-1 truncate">{selected?.name ?? NO_PLAN_LABEL}</span>
          <ChevronDown aria-hidden className={cn('size-4 shrink-0 text-muted transition', open && 'rotate-180')} />
        </button>
      )}
    />
  );
}
