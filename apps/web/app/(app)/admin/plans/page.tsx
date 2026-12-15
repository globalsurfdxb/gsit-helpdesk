'use client';

import { queryKeys, type ID, type ServicePlan } from '@helpdesk/api';
import { Badge, Button, Card, ConfirmDialog, EmptyState, Menu, PageHeader, Table, TableSkeleton, TD, TH, THead, TR, type MenuItem } from '@helpdesk/ui';
import { Archive, ArchiveRestore, ArrowDown, ArrowLeft, ArrowRight, ArrowUp, Copy, LayoutGrid, MoreHorizontal, Pencil, Plus, Trash2 } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { LoadError, PermissionGate, SegmentedRadio } from '@/components/common/bits';
import { PlanCompare } from '@/components/plans/plan-compare';
import { CoverageChips } from '@/components/plans/plan-display';
import { PlanDrawer } from '@/components/plans/plan-drawer';
import { api } from '@/lib/api';
import { useApiMutation, usePlans, useSlaPolicies } from '@/lib/queries';
import { usePersistentState } from '@/lib/use-persistent-state';

type View = 'table' | 'compare';

const toInput = (p: ServicePlan) => ({
  name: p.name,
  tagline: p.tagline,
  slaPolicyId: p.slaPolicyId,
  archived: p.archived,
  features: p.features,
  coverage: p.coverage,
  costFactors: p.costFactors,
});

function PlansPage() {
  const plans = usePlans();
  const policies = useSlaPolicies();
  // 'cards' was the old preview view; it now opens Compare
  const [stored, setView] = usePersistentState<View | 'cards'>(
    'plans.view',
    'table',
    (x): x is View | 'cards' => x === 'table' || x === 'compare' || x === 'cards',
  );
  const view: View = stored === 'cards' ? 'compare' : stored;
  const [editing, setEditing] = useState<ServicePlan | 'new' | null>(null);
  const [deleting, setDeleting] = useState<ServicePlan | null>(null);
  const invalidate = [queryKeys.plans, queryKeys.slaPolicies, queryKeys.companies.all];

  const duplicate = useApiMutation((p: ServicePlan) => api.plans.duplicate(p.id), { invalidate, success: (p) => `${p.name} created` });
  const archive = useApiMutation((p: ServicePlan) => api.plans.update(p.id, { ...toInput(p), archived: !p.archived }), {
    invalidate,
    success: (p) => (p.archived ? `${p.name} archived` : `${p.name} restored`),
  });
  const reorder = useApiMutation((ids: ID[]) => api.plans.reorder(ids), {
    invalidate: [queryKeys.plans],
  });
  const remove = useApiMutation((p: ServicePlan) => api.plans.remove(p.id).then(() => p), {
    invalidate,
    success: (p) => `${p.name} deleted`,
    onSuccess: () => setDeleting(null),
  });

  const list = plans.data ?? [];
  const moveTo = (i: number, j: number) => {
    const ids = list.map((p) => p.id);
    const [id] = ids.splice(i, 1);
    ids.splice(j, 0, id!);
    reorder.mutate(ids);
  };

  /** The same actions in both views; Compare columns move left and right instead of up and down. */
  const menuItems = (p: ServicePlan, axis: 'rows' | 'columns'): MenuItem[] => {
    const i = list.indexOf(p);
    return [
      { key: 'edit', label: 'Edit', icon: <Pencil />, onSelect: () => setEditing(p) },
      { key: 'duplicate', label: 'Duplicate', icon: <Copy />, onSelect: () => duplicate.mutate(p) },
      {
        key: 'up',
        label: axis === 'rows' ? 'Move up' : 'Move left',
        icon: axis === 'rows' ? <ArrowUp /> : <ArrowLeft />,
        disabled: i === 0 || reorder.isPending,
        onSelect: () => moveTo(i, i - 1),
      },
      {
        key: 'down',
        label: axis === 'rows' ? 'Move down' : 'Move right',
        icon: axis === 'rows' ? <ArrowDown /> : <ArrowRight />,
        disabled: i === list.length - 1 || reorder.isPending,
        onSelect: () => moveTo(i, i + 1),
      },
      p.archived
        ? { key: 'restore', label: 'Restore', icon: <ArchiveRestore />, onSelect: () => archive.mutate(p) }
        : { key: 'archive', label: 'Archive', icon: <Archive />, description: 'Keep it for current companies only', onSelect: () => archive.mutate(p) },
      {
        key: 'delete',
        label: 'Delete',
        icon: <Trash2 />,
        danger: true,
        disabled: p.companyCount > 0,
        description: p.companyCount > 0 ? 'In use: archive it instead' : undefined,
        onSelect: () => setDeleting(p),
      },
    ];
  };
  const actionsMenu = (p: ServicePlan, axis: 'rows' | 'columns') => (
    <Menu
      width={250}
      trigger={(props) => (
        <button
          type="button"
          {...props}
          aria-label={`Actions for ${p.name}`}
          className="grid size-8 shrink-0 place-items-center rounded-md text-muted hover:bg-primary-50 hover:text-primary"
        >
          <MoreHorizontal aria-hidden className="size-4" />
        </button>
      )}
      items={menuItems(p, axis)}
    />
  );

  return (
    <>
      <PageHeader
        title="Plans"
        description="Service plans given to client companies. Each plan links an SLA policy that sets ticket timers."
        actions={
          <>
            <SegmentedRadio
              legend="View"
              hideLegend
              name="plans-view"
              size="sm"
              value={view}
              onChange={setView}
              options={[
                { value: 'table', label: 'Table' },
                { value: 'compare', label: 'Compare' },
              ]}
            />
            <Button variant="primary" icon={<Plus />} onClick={() => setEditing('new')}>
              New plan
            </Button>
          </>
        }
      />

      {plans.isPending ? (
        <Card>
          <TableSkeleton label="Loading plans" columns={view === 'compare' ? 4 : 6} rows={view === 'compare' ? 8 : 3} />
        </Card>
      ) : plans.isError ? (
        <Card className="p-5">
          <LoadError error={plans.error} onRetry={() => plans.refetch()} />
        </Card>
      ) : list.length === 0 ? (
        <Card>
          <EmptyState icon={LayoutGrid} title="No plans yet" description="Create a plan such as Essential, Business or Enterprise 360 AMC." />
        </Card>
      ) : view === 'compare' ? (
        <PlanCompare plans={list} policies={policies.data} onEdit={setEditing} actions={(p) => actionsMenu(p, 'columns')} />
      ) : (
        <Card>
          <Table>
            <THead>
              <tr>
                <TH>Plan</TH>
                <TH className="hidden md:table-cell">SLA policy</TH>
                <TH className="hidden xl:table-cell">Features</TH>
                <TH className="hidden lg:table-cell">Coverage</TH>
                <TH className="text-right">Companies</TH>
                <TH className="w-12">
                  <span className="sr-only">Actions</span>
                </TH>
              </tr>
            </THead>
            <tbody>
              {list.map((p) => (
                <TR key={p.id}>
                  <TD>
                    <div className="flex flex-wrap items-center gap-2">
                      <button type="button" onClick={() => setEditing(p)} className="font-semibold text-heading hover:text-primary hover:underline">
                        {p.name}
                      </button>
                      {p.archived && <Badge size="sm">Archived</Badge>}
                    </div>
                    {p.tagline && <p className="text-[12px] text-muted">{p.tagline}</p>}
                    <p className="text-[12px] text-muted md:hidden">SLA: {p.slaPolicyName}</p>
                  </TD>
                  <TD className="hidden md:table-cell">
                    <Link href="/admin/sla-policies" className="text-ink-2 hover:text-primary hover:underline">
                      {p.slaPolicyName}
                    </Link>
                  </TD>
                  <TD className="hidden max-w-[280px] text-[12.5px] text-ink-2 xl:table-cell">
                    <span className="line-clamp-2">{p.features.map((f) => `${f.label}: ${f.value}`).join(' · ')}</span>
                  </TD>
                  <TD className="hidden lg:table-cell">
                    <CoverageChips plan={p} />
                  </TD>
                  <TD className="text-right tabular-nums">
                    {p.companyCount > 0 ? (
                      <Link href={`/companies?planId=${p.id}`} className="font-semibold text-primary hover:underline">
                        {p.companyCount}
                      </Link>
                    ) : (
                      <span className="text-faint">0</span>
                    )}
                  </TD>
                  <TD>{actionsMenu(p, 'rows')} </TD>
                </TR>
              ))}
            </tbody>
          </Table>
        </Card>
      )}

      {editing && <PlanDrawer plan={editing === 'new' ? null : editing} onClose={() => setEditing(null)} />}
      <ConfirmDialog
        open={deleting !== null}
        title={`Delete “${deleting?.name ?? ''}”?`}
        description="No company is on this plan. This cannot be undone."
        confirmLabel="Delete"
        busy={remove.isPending}
        onConfirm={() => deleting && remove.mutate(deleting)}
        onCancel={() => setDeleting(null)}
      />
    </>
  );
}

export default function Page() {
  return (
    <PermissionGate permission="admin.service_plans" what="plans">
      <PlansPage />
    </PermissionGate>
  );
}
