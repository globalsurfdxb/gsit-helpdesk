'use client';

import { formatDateTime, formatRelative, type Company } from '@helpdesk/api';
import { Badge, Button, Card, CardHeader, Skeleton } from '@helpdesk/ui';
import { History, Pencil, ShieldCheck } from 'lucide-react';
import { LoadError } from '@/components/common/bits';
import { usePlans, useSlaPolicies } from '@/lib/queries';
import { useNow } from '@/lib/use-now';
import { CoverageChips, PlanSpecList, SlaAgreement } from './plan-display';

const SOURCE: Record<Company['slaSource'], string> = {
  plan: 'From the plan',
  override: 'Overrides the plan',
  manual: 'Chosen directly',
};

/** The company's plan, what it includes, the service levels that apply, and plan changes. */
export function CompanyPlanCard({ company: c, onChange }: { company: Company; onChange?: () => void }) {
  const now = useNow();
  const plans = usePlans();
  const policies = useSlaPolicies();
  const plan = plans.data?.find((p) => p.id === c.planId);
  const policy = policies.data?.find((p) => p.id === c.effectiveSlaPolicyId);

  return (
    <Card>
      <CardHeader
        title="Plan & SLA"
        description="What this client is entitled to, and the targets their tickets run on."
        actions={
          onChange && (
            <Button size="sm" icon={<Pencil />} onClick={onChange}>
              Change plan
            </Button>
          )
        }
      />
      <div className="space-y-5 px-[22px] py-5">
        {plans.isError || policies.isError ? (
          <LoadError error={plans.error ?? policies.error} onRetry={() => (plans.isError ? plans.refetch() : policies.refetch())} />
        ) : plans.isPending || policies.isPending ? (
          <div className="space-y-3">
            <Skeleton className="h-4 w-48" />
            <Skeleton className="h-3 w-2/3" />
            <Skeleton className="h-24 w-full" />
          </div>
        ) : (
          <>
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="flex flex-wrap items-center gap-2 text-[15px] font-bold text-heading">
                  {c.planName ?? 'No plan'}
                  {c.planArchived && <Badge size="sm">Archived plan</Badge>}
                </p>
                <p className="text-[12.5px] text-muted">{plan?.tagline ?? (c.planId ? '' : 'Pay as you go: work is billed per job.')}</p>
                {c.planNotes && <p className="mt-1.5 text-[12.5px] text-ink-2">{c.planNotes}</p>}
              </div>
              {plan && <CoverageChips plan={plan} className="max-w-[320px]" />}
            </div>

            {plan && <PlanSpecList plan={plan} className="sm:grid-cols-2" />}

            <div>
              <p className="mb-2 flex flex-wrap items-center gap-2 text-[13px] text-ink-2">
                <ShieldCheck aria-hidden className="size-4 text-primary" />
                SLA policy: <span className="font-semibold text-heading">{c.slaPolicyName}</span>
                {policy && <span className="text-muted">· {policy.businessHours}</span>}
                <Badge size="sm" tone={c.slaSource === 'override' ? 'amber' : 'gray'}>
                  {SOURCE[c.slaSource]}
                </Badge>
              </p>
              {policy && (
                <div className="overflow-hidden rounded-md border border-line-soft">
                  <SlaAgreement policy={policy} />
                </div>
              )}
            </div>

            {c.planHistory.length > 0 && (
              <div>
                <p className="mb-2 flex items-center gap-1.5 text-[12px] font-bold tracking-wide text-muted uppercase">
                  <History aria-hidden className="size-3.5" />
                  Plan history
                </p>
                <ol className="space-y-1.5 text-[12.5px] text-ink-2">
                  {c.planHistory.slice(0, 5).map((h) => (
                    <li key={h.at} className="flex flex-wrap gap-x-1.5">
                      <span className="font-semibold text-heading">{h.byName}</span>
                      {h.fromName && h.toName
                        ? `moved the company from ${h.fromName} to ${h.toName}`
                        : h.toName
                          ? `put the company on ${h.toName}`
                          : `took the company off ${h.fromName}`}
                      <time dateTime={h.at} title={formatDateTime(h.at)} className="text-muted">
                        · {formatRelative(h.at, now)}
                      </time>
                    </li>
                  ))}
                </ol>
              </div>
            )}
          </>
        )}
      </div>
    </Card>
  );
}
