'use client';

import type { Permission } from '@helpdesk/api';
import { Alert, Button, cn, TONE_BADGE, type Tone } from '@helpdesk/ui';
import { RefreshCw } from 'lucide-react';
import type { ReactNode } from 'react';
import { useCan } from '@/lib/auth';
import { errorMessage } from '@/lib/errors';
import { NoAccessPage } from './states';

/** Page-level no-access state (kept as the shared name used across pages). */
export function NoAccess({ what = 'this page' }: { what?: string }) {
  return <NoAccessPage what={what} />;
}

/** Renders children only when the agent holds the privilege; otherwise a no-access card. */
export function PermissionGate({ permission, what, children }: { permission: Permission; what?: string; children: ReactNode }) {
  const can = useCan();
  return can(permission) ? <>{children}</> : <NoAccess what={what} />;
}

export function LoadError({ error, onRetry }: { error: unknown; onRetry?: () => void }) {
  return (
    <Alert
      tone="danger"
      title="Could not load this data"
      action={
        onRetry && (
          <Button size="sm" onClick={onRetry} icon={<RefreshCw />}>
            Retry
          </Button>
        )
      }
    >
      {errorMessage(error)}
    </Alert>
  );
}

/** Form-level message for a failed save (field messages are shown next to fields). */
export function SaveError({ error }: { error: unknown }) {
  if (!error) return null;
  return (
    <Alert tone="danger" className="mb-4">
      {errorMessage(error)}
    </Alert>
  );
}

/** Two-column grid for drawer forms; collapses on small screens. */
export function FormGrid({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cn('grid gap-4 sm:grid-cols-2', className)}>{children}</div>;
}

export function FormSection({ title, description, children }: { title: string; description?: string; children: ReactNode }) {
  return (
    <fieldset className="mt-6 border-t border-line-soft pt-5 first:mt-0 first:border-t-0 first:pt-0">
      <legend className="sr-only">{title}</legend>
      <p aria-hidden className="text-[13px] font-bold text-heading">
        {title}
      </p>
      {description && <p className="mt-0.5 text-[12px] text-muted">{description}</p>}
      <div className="mt-3.5 space-y-4">{children}</div>
    </fieldset>
  );
}

export const TONE_OPTIONS: Tone[] = ['blue', 'green', 'amber', 'orange', 'red', 'purple', 'teal', 'gray'];

/** Colour picker as a radio group of swatches. */
export function TonePicker({ value, onChange, legend = 'Colour' }: { value: Tone; onChange: (t: Tone) => void; legend?: string }) {
  return (
    <fieldset>
      <legend className="mb-1.5 text-[12.5px] font-semibold text-ink-2">{legend}</legend>
      <div className="flex flex-wrap gap-2">
        {TONE_OPTIONS.map((t) => (
          // `relative` keeps the visually hidden input inside its option; otherwise focusing it scrolls a distant ancestor (e.g. a drawer)
          <label key={t} className="relative cursor-pointer">
            <input type="radio" name="tone" value={t} checked={value === t} onChange={() => onChange(t)} className="peer sr-only" />
            <span
              className={cn(
                'flex items-center gap-1.5 rounded-full border border-transparent px-2.5 py-1 text-[12px] font-semibold capitalize transition peer-checked:border-current peer-checked:ring-2 peer-checked:ring-current/20 peer-focus-visible:shadow-ring',
                TONE_BADGE[t].pill,
              )}
            >
              <span aria-hidden className={cn('size-2 rounded-full', TONE_BADGE[t].dot)} />
              {t}
            </span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

export interface SegmentOption<V extends string> {
  value: V;
  label: ReactNode;
  disabled?: boolean;
}

/** Segmented radio group (same look as Tabs) for mutually exclusive choices. */
export function SegmentedRadio<V extends string>({
  legend,
  hideLegend,
  name,
  value,
  options,
  onChange,
  size = 'md',
}: {
  legend: string;
  hideLegend?: boolean;
  name: string;
  value: V;
  options: SegmentOption<V>[];
  onChange: (v: V) => void;
  size?: 'sm' | 'md';
}) {
  return (
    <fieldset>
      <legend className={cn('mb-1.5 text-[12.5px] font-semibold text-ink-2', hideLegend && 'sr-only')}>{legend}</legend>
      <div className="inline-flex max-w-full gap-1 rounded-md bg-[#eef2fb] p-1">
        {options.map((o) => (
          <label key={o.value} className={cn('relative cursor-pointer', o.disabled && 'cursor-not-allowed opacity-50')}>
            <input
              type="radio"
              name={name}
              value={o.value}
              checked={value === o.value}
              disabled={o.disabled}
              onChange={() => onChange(o.value)}
              className="peer sr-only"
            />
            <span
              className={cn(
                'flex items-center gap-1.5 rounded-md font-semibold whitespace-nowrap text-muted transition peer-checked:bg-surface peer-checked:text-heading peer-checked:shadow-[0_1px_3px_rgba(16,24,40,.1)] peer-focus-visible:shadow-ring hover:text-heading',
                size === 'sm' ? 'px-2.5 py-1 text-[11.5px]' : 'px-3.5 py-1.5 text-[13px]',
              )}
            >
              {o.label}
            </span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

/** One part of a drawer form: a card with an icon, a title and what it covers. */
export function FormPanel({
  icon,
  title,
  description,
  children,
  className,
}: {
  icon: ReactNode;
  title: string;
  description?: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <fieldset className={cn('min-w-0 rounded-lg border border-line bg-surface', className)}>
      <legend className="sr-only">{title}</legend>
      <div aria-hidden className="flex items-start gap-3 border-b border-line-soft px-4 py-3">
        <span className="grid size-8 shrink-0 place-items-center rounded-md bg-primary-50 text-primary [&_svg]:size-4">{icon}</span>
        <span className="min-w-0">
          <span className="block text-[13.5px] font-bold text-heading">{title}</span>
          {description && <span className="mt-0.5 block text-[12px] text-muted">{description}</span>}
        </span>
      </div>
      <div className="space-y-4 px-4 py-4">{children}</div>
    </fieldset>
  );
}
