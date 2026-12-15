'use client';

import { COVERAGE_LABELS, formatMinutes, formatRange, PRIORITY_LABELS, SLA_PRIORITY_ORDER, type ServicePlan, type SlaPolicy } from '@helpdesk/api';
import { Badge, cn } from '@helpdesk/ui';
import { ShieldCheck } from 'lucide-react';
import type { ReactNode } from 'react';
import { PriorityBadge } from '@/components/tickets/ticket-badges';

/** Coverage areas as small chips, e.g. IT · Cloud · Cybersecurity */
export function CoverageChips({ plan, className }: { plan: Pick<ServicePlan, 'coverage'>; className?: string }) {
  if (!plan.coverage.length) return <span className="text-faint">No coverage areas</span>;
  return (
    <ul className={cn('flex flex-wrap gap-1.5', className)} aria-label="Coverage">
      {plan.coverage.map((c) => (
        <li key={c} className="rounded-md border border-line-soft bg-subtle px-2 py-0.5 text-[11.5px] font-semibold text-ink-2">
          {COVERAGE_LABELS[c]}
        </li>
      ))}
    </ul>
  );
}

/** Features as a label/value list, like a settings summary. */
export function PlanSpecList({ plan, className }: { plan: Pick<ServicePlan, 'features'>; className?: string }) {
  return (
    <dl className={cn('grid gap-x-6 gap-y-2.5', className)}>
      {plan.features.map((f, i) => (
        <div key={`${f.label}-${i}`} className="grid min-w-0 grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)] items-baseline gap-3 text-[12.5px]">
          <dt className="min-w-0 break-words text-muted">{f.label}</dt>
          <dd className="min-w-0 font-semibold break-words text-heading">{f.value}</dd>
        </div>
      ))}
    </dl>
  );
}

/**
 * A plan's configuration at a glance: name, status, features, coverage and SLA policy.
 * Used in the plan picker preview, and per plan in the Compare view on small screens.
 */
export function PlanSummary({
  plan,
  actions,
  footer,
  framed = false,
  className,
}: {
  plan: ServicePlan;
  /** Controls beside the name, e.g. an actions menu */
  actions?: ReactNode;
  footer?: ReactNode;
  /** Draw its own card frame (otherwise it sits inside another panel) */
  framed?: boolean;
  className?: string;
}) {
  return (
    <article aria-label={plan.name} className={cn('flex flex-col', framed ? 'rounded-lg border border-line bg-surface shadow-card' : '', className)}>
      <header className={cn('flex items-start gap-3', framed ? 'border-b border-line-soft px-4 py-3.5' : 'pb-3')}>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-[14.5px] font-bold text-heading">{plan.name}</h3>
            {plan.archived && <Badge size="sm">Archived</Badge>}
          </div>
          {plan.tagline && <p className="mt-0.5 text-[12px] text-muted">{plan.tagline}</p>}
        </div>
        {actions}
      </header>
      <div className={cn('space-y-3.5', framed ? 'px-4 py-3.5' : '')}>
        <PlanSpecList plan={plan} />
        <div className="border-t border-line-soft pt-3">
          <p className="mb-1.5 text-[10.5px] font-bold tracking-[0.06em] text-label uppercase">Coverage</p>
          <CoverageChips plan={plan} />
        </div>
        <p className="flex items-center gap-1.5 border-t border-line-soft pt-3 text-[12.5px] text-ink-2">
          <ShieldCheck aria-hidden className="size-4 shrink-0 text-primary" />
          SLA policy <span className="font-semibold text-heading">{plan.slaPolicyName}</span>
        </p>
      </div>
      {footer && <div className={cn('mt-auto', framed ? 'border-t border-line-soft px-4 py-3' : 'pt-3')}>{footer}</div>}
    </article>
  );
}

/**
 * The service levels of a policy, laid out like the client agreement: impact, remote and onsite
 * response, and how it is resolved, per priority. `compact` is for previews in narrow panels.
 */
export function SlaAgreement({ policy, compact = false }: { policy: SlaPolicy; compact?: boolean }) {
  if (compact) {
    return (
      <ul className="divide-y divide-line-soft text-[12px]">
        {SLA_PRIORITY_ORDER.map((p) => {
          const t = policy.terms[p];
          return (
            <li key={p} className="py-2 first:pt-0 last:pb-0">
              <div className="flex items-center justify-between gap-2">
                <PriorityBadge priority={p} size="sm" />
                <span className="truncate text-muted">{t.impact}</span>
              </div>
              <p className="mt-1 text-ink-2">
                Remote {formatRange(t.remote)} · {t.onsite ? `Onsite ${formatRange(t.onsite)}` : 'No onsite'} · {t.approach}
              </p>
            </li>
          );
        })}
      </ul>
    );
  }
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[640px] table-fixed border-collapse text-left text-[13px]">
        <colgroup>
          <col className="w-[120px]" />
          <col className="w-[28%]" />
          <col className="w-[17%]" />
          <col className="w-[17%]" />
          <col />
        </colgroup>
        <caption className="sr-only">{policy.name} service levels</caption>
        <thead>
          <tr className="border-b border-line-soft bg-subtle text-[11.5px] font-bold tracking-wide text-muted uppercase">
            <th scope="col" className="px-4 py-2.5 font-bold">
              Priority
            </th>
            <th scope="col" className="border-l border-line-soft px-4 py-2.5 font-bold">
              Impact
            </th>
            <th scope="col" className="border-l border-line-soft px-4 py-2.5 font-bold">
              Remote response
            </th>
            <th scope="col" className="border-l border-line-soft px-4 py-2.5 font-bold">
              Onsite response
            </th>
            <th scope="col" className="border-l border-line-soft px-4 py-2.5 font-bold">
              Resolution
            </th>
          </tr>
        </thead>
        <tbody>
          {SLA_PRIORITY_ORDER.map((p) => {
            const t = policy.terms[p];
            return (
              <tr key={p} className="border-b border-line-soft last:border-b-0">
                <th scope="row" className="px-4 py-3 font-normal">
                  <PriorityBadge priority={p} size="sm" />
                  <span className="sr-only"> {PRIORITY_LABELS[p]}</span>
                </th>
                <td className="border-l border-line-soft px-4 py-3 text-ink-2">{t.impact}</td>
                <td className="border-l border-line-soft px-4 py-3 font-semibold whitespace-nowrap text-heading">{formatRange(t.remote)}</td>
                <td className="border-l border-line-soft px-4 py-3 whitespace-nowrap">
                  {t.onsite ? <span className="font-semibold text-heading">{formatRange(t.onsite)}</span> : <span className="text-faint">Not included</span>}
                </td>
                <td className="border-l border-line-soft px-4 py-3">
                  <span className="block font-semibold text-heading">{t.approach}</span>
                  <span className="text-[12px] text-muted">Target {formatMinutes(t.resolutionMinutes)}</span>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
