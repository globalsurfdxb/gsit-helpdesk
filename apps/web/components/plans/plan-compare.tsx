'use client';

import { COVERAGE_AREAS, COVERAGE_LABELS, formatDate, formatRange, PRIORITY_LABELS, SLA_PRIORITY_ORDER, type ServicePlan, type SlaPolicy } from '@helpdesk/api';
import { Badge, Card, CardHeader, cn, Skeleton, Toggle } from '@helpdesk/ui';
import { Check, Minus } from 'lucide-react';
import Link from 'next/link';
import { useState, type ReactNode } from 'react';
import { PriorityBadge } from '@/components/tickets/ticket-badges';
import { PlanSummary } from './plan-display';

interface Row {
  key: string;
  label: ReactNode;
  /** Plain text per plan, compared for "Show differences only" */
  values: string[];
  render: (plan: ServicePlan, i: number) => ReactNode;
}

interface Group {
  key: string;
  title: string;
  /** Per-plan summary in the group heading, e.g. "6/6" */
  summary?: (plan: ServicePlan) => ReactNode;
  rows: Row[];
}

const distinct = (lists: string[][]) => [...new Set(lists.flat())];

function Mark({ on, label }: { on: boolean; label: string }) {
  return (
    <span className={cn('inline-grid size-6 place-items-center rounded-md', on ? 'bg-success-50 text-success-700' : 'text-faint')}>
      {on ? <Check aria-hidden className="size-3.5" /> : <Minus aria-hidden className="size-3.5" />}
      <span className="sr-only">{on ? `${label}: included` : `${label}: not included`}</span>
    </span>
  );
}

const Empty = () => (
  <span className="text-faint" aria-label="Not set">
    –
  </span>
);

function buildGroups(plans: ServicePlan[], policies: SlaPolicy[] | undefined): Group[] {
  const policyOf = (p: ServicePlan) => policies?.find((x) => x.id === p.slaPolicyId);
  const featureLabels = distinct(plans.map((p) => p.features.map((f) => f.label)));
  const factors = distinct(plans.map((p) => p.costFactors));
  const valueOf = (p: ServicePlan, label: string) => p.features.find((f) => f.label === label)?.value ?? '';
  const levels = (p: ServicePlan, priority: (typeof SLA_PRIORITY_ORDER)[number]) => {
    const t = policyOf(p)?.terms[priority];
    return t ? `Remote ${formatRange(t.remote)} · ${t.onsite ? `Onsite ${formatRange(t.onsite)}` : 'No onsite'}` : '';
  };

  return [
    {
      key: 'features',
      title: 'Features',
      summary: (p) => `${p.features.length} set`,
      rows: featureLabels.map((label) => ({
        key: `f:${label}`,
        label,
        values: plans.map((p) => valueOf(p, label)),
        render: (p) => (valueOf(p, label) ? <span className="text-ink-2">{valueOf(p, label)}</span> : <Empty />),
      })),
    },
    {
      key: 'coverage',
      title: 'Coverage',
      summary: (p) => `${p.coverage.length}/${COVERAGE_AREAS.length}`,
      rows: COVERAGE_AREAS.map((c) => ({
        key: `c:${c}`,
        label: COVERAGE_LABELS[c],
        values: plans.map((p) => String(p.coverage.includes(c))),
        render: (p) => <Mark on={p.coverage.includes(c)} label={COVERAGE_LABELS[c]} />,
      })),
    },
    {
      key: 'sla',
      title: 'Service levels',
      summary: (p) => policyOf(p)?.businessHours ?? '',
      rows: [
        {
          key: 'policy',
          label: 'SLA policy',
          values: plans.map((p) => p.slaPolicyId),
          render: (p) => (
            <Link href="/admin/sla-policies" className="font-semibold text-heading hover:text-primary hover:underline">
              {p.slaPolicyName}
            </Link>
          ),
        },
        ...SLA_PRIORITY_ORDER.map((priority) => ({
          key: `p:${priority}`,
          label: (
            <>
              <PriorityBadge priority={priority} size="sm" />
              <span className="sr-only"> {PRIORITY_LABELS[priority]} response</span>
            </>
          ),
          values: plans.map((p) => levels(p, priority)),
          render: (p: ServicePlan) =>
            policies ? (
              levels(p, priority) ? (
                <span className="whitespace-nowrap text-ink-2 tabular-nums">{levels(p, priority)}</span>
              ) : (
                <Empty />
              )
            ) : (
              <Skeleton className="mx-auto h-3 w-32" />
            ),
        })),
      ],
    },
    {
      key: 'factors',
      title: 'Scoping factors',
      summary: (p) => `${p.costFactors.length}/${factors.length}`,
      rows: factors.map((f) => ({
        key: `s:${f}`,
        label: f,
        values: plans.map((p) => String(p.costFactors.includes(f))),
        render: (p) => <Mark on={p.costFactors.includes(f)} label={f} />,
      })),
    },
  ];
}

/**
 * Every plan side by side, grouped like the privilege comparison: features, coverage, service levels
 * and scoping factors. Below md it becomes one summary card per plan.
 */
export function PlanCompare({
  plans,
  policies,
  onEdit,
  actions,
}: {
  plans: ServicePlan[];
  policies: SlaPolicy[] | undefined;
  onEdit: (plan: ServicePlan) => void;
  actions: (plan: ServicePlan) => ReactNode;
}) {
  const [diffOnly, setDiffOnly] = useState(false);
  const [showArchived, setShowArchived] = useState(false);
  const shown = plans.filter((p) => showArchived || !p.archived);
  const archivedCount = plans.filter((p) => p.archived).length;
  const groups = buildGroups(shown, policies)
    .map((g) => ({ ...g, rows: diffOnly ? g.rows.filter((r) => r.values.some((v) => v !== r.values[0])) : g.rows }))
    .filter((g) => g.rows.length);

  const stickyCell = 'sticky left-0 z-[1] bg-surface';
  return (
    <Card>
      <CardHeader
        title="Compare plans"
        description="In display order. Use a plan's menu to edit, reorder or archive it."
        actions={
          <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
            <Toggle checked={diffOnly} onChange={setDiffOnly} label="Show differences only" className="max-lg:hidden" />
            {archivedCount > 0 && <Toggle checked={showArchived} onChange={setShowArchived} label={`Show archived (${archivedCount})`} />}
          </div>
        }
      />

      {/* Phones and small tablets: one summary per plan */}
      <div className="grid gap-3 p-3 md:grid-cols-2 lg:hidden">
        {shown.map((p) => (
          <PlanSummary
            key={p.id}
            plan={p}
            framed
            actions={actions(p)}
            footer={
              <p className="flex items-center justify-between text-[12px] text-muted">
                <span>
                  {p.companyCount > 0 ? (
                    <Link href={`/companies?planId=${p.id}`} className="font-semibold text-primary hover:underline">
                      {p.companyCount === 1 ? '1 company' : `${p.companyCount} companies`}
                    </Link>
                  ) : (
                    'No companies'
                  )}
                </span>
                <span>Updated {formatDate(p.updatedAt)}</span>
              </p>
            }
          />
        ))}
      </div>

      <div className="hidden overflow-x-auto lg:block">
        <table className="w-full table-fixed border-collapse text-left text-[13px]" style={{ minWidth: 220 + shown.length * 220 }}>
          <caption className="sr-only">Plans compared by features, coverage, service levels and scoping factors</caption>
          <thead>
            <tr className="border-b border-line-soft bg-subtle align-top">
              <th scope="col" className={cn(stickyCell, 'w-[220px] bg-subtle px-[22px] py-3 text-[11.5px] font-bold tracking-wide text-muted uppercase')}>
                Plan
              </th>
              {shown.map((p) => (
                <th key={p.id} scope="col" className="border-l border-line-soft px-4 py-3 font-normal">
                  <div className="flex items-start gap-2">
                    <div className="min-w-0 flex-1">
                      <button
                        type="button"
                        onClick={() => onEdit(p)}
                        className="text-left text-[13.5px] font-bold text-heading hover:text-primary hover:underline"
                      >
                        {p.name}
                      </button>
                      {p.tagline && <p className="text-[12px] text-muted">{p.tagline}</p>}
                    </div>
                    {actions(p)}
                  </div>
                  <div className="mt-2 flex flex-wrap items-center gap-2 text-[12px] text-muted">
                    {p.archived ? (
                      <Badge size="sm">Archived</Badge>
                    ) : (
                      <Badge size="sm" tone="green" dot>
                        Active
                      </Badge>
                    )}
                    {p.companyCount > 0 ? (
                      <Link href={`/companies?planId=${p.id}`} className="font-semibold text-primary tabular-nums hover:underline">
                        {p.companyCount === 1 ? '1 company' : `${p.companyCount} companies`}
                      </Link>
                    ) : (
                      <span>No companies</span>
                    )}
                  </div>
                </th>
              ))}
            </tr>
          </thead>
          {groups.map((g) => (
            <tbody key={g.key}>
              <tr className="border-b border-line-soft">
                <th scope="colgroup" className={cn(stickyCell, 'bg-canvas px-[22px] pt-4 pb-2 text-[11.5px] font-bold tracking-[0.06em] text-label uppercase')}>
                  {g.title}
                </th>
                {shown.map((p) => (
                  <td key={p.id} className="border-l border-line-soft bg-canvas px-4 pt-4 pb-2 text-[11.5px] font-semibold text-muted tabular-nums">
                    {g.summary?.(p)}
                  </td>
                ))}
              </tr>
              {g.rows.map((r) => (
                <tr key={r.key} className="group border-b border-line-soft">
                  <th scope="row" className={cn(stickyCell, 'px-[22px] py-2.5 font-medium text-ink group-hover:bg-hover')}>
                    {r.label}
                  </th>
                  {shown.map((p, i) => (
                    <td key={p.id} className="border-l border-line-soft px-4 py-2.5 group-hover:bg-hover">
                      {r.render(p, i)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          ))}
          <tfoot>
            <tr>
              <th scope="row" className={cn(stickyCell, 'px-[22px] py-3 text-[12px] font-medium text-muted')}>
                Last updated
              </th>
              {shown.map((p) => (
                <td key={p.id} className="border-l border-line-soft px-4 py-3 text-[12px] text-muted">
                  {formatDate(p.updatedAt)}
                </td>
              ))}
            </tr>
          </tfoot>
        </table>
        {groups.length === 0 && (
          <p className="border-t border-line-soft px-[22px] py-8 text-center text-[13px] text-muted">
            {diffOnly ? 'These plans are configured the same way.' : 'No plans to compare.'}
          </p>
        )}
      </div>
    </Card>
  );
}
