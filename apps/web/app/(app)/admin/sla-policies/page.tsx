'use client';

import { queryKeys, type SlaPolicy } from '@helpdesk/api';
import { Button, Card, CardHeader, ConfirmDialog, EmptyState, PageHeader, Skeleton, SkeletonRegion } from '@helpdesk/ui';
import { Clock, Pencil, Plus, ShieldCheck, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { LoadError, PermissionGate } from '@/components/common/bits';
import { SlaAgreement } from '@/components/plans/plan-display';
import { SlaPolicyDrawer } from '@/components/plans/sla-policy-drawer';
import { api } from '@/lib/api';
import { useApiMutation, useSlaPolicies } from '@/lib/queries';

const usage = (p: SlaPolicy) => {
  const parts = [
    p.planCount && `${p.planCount} ${p.planCount === 1 ? 'plan' : 'plans'}`,
    p.companyCount && `${p.companyCount} ${p.companyCount === 1 ? 'company' : 'companies'} directly`,
  ].filter(Boolean);
  return parts.length ? `Used by ${parts.join(' and ')}` : 'Not in use';
};

function SlaPoliciesPage() {
  const policies = useSlaPolicies();
  const [editing, setEditing] = useState<SlaPolicy | 'new' | null>(null);
  const [deleting, setDeleting] = useState<SlaPolicy | null>(null);
  const remove = useApiMutation((p: SlaPolicy) => api.slaPolicies.remove(p.id).then(() => p), {
    invalidate: [queryKeys.slaPolicies],
    success: (p) => `${p.name} deleted`,
    onSuccess: () => setDeleting(null),
  });

  return (
    <>
      <PageHeader
        title="SLA policies"
        description="Service levels promised to clients per priority. Plans link a policy; a company can also use one directly."
        actions={
          <Button variant="primary" icon={<Plus />} onClick={() => setEditing('new')}>
            New policy
          </Button>
        }
      />
      {policies.isPending ? (
        <SkeletonRegion label="Loading SLA policies" className="space-y-5">
          {[0, 1].map((i) => (
            <div key={i} className="rounded-lg border border-line bg-surface p-5 shadow-card">
              <Skeleton className="h-4 w-48" />
              <Skeleton className="mt-2 h-3 w-72" />
              <Skeleton className="mt-5 h-32 w-full" />
            </div>
          ))}
        </SkeletonRegion>
      ) : policies.isError ? (
        <Card className="p-5">
          <LoadError error={policies.error} onRetry={() => policies.refetch()} />
        </Card>
      ) : policies.data.length === 0 ? (
        <Card>
          <EmptyState icon={ShieldCheck} title="No SLA policies yet" description="Create a policy to set response and resolution targets." />
        </Card>
      ) : (
        <div className="space-y-5">
          {policies.data.map((p) => {
            const inUse = p.planCount + p.companyCount > 0;
            return (
              <Card key={p.id}>
                <CardHeader
                  title={p.name}
                  description={
                    <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
                      <span className="inline-flex items-center gap-1">
                        <Clock aria-hidden className="size-3.5" />
                        {p.businessHours}
                      </span>
                      <span>{usage(p)}</span>
                    </span>
                  }
                  actions={
                    <>
                      <Button size="sm" icon={<Pencil />} onClick={() => setEditing(p)}>
                        Edit
                      </Button>
                      {/* A policy in use can't be deleted: its plans and companies need another policy first */}
                      {!inUse && (
                        <Button size="sm" icon={<Trash2 />} onClick={() => setDeleting(p)}>
                          Delete
                        </Button>
                      )}
                    </>
                  }
                />
                {p.description && <p className="border-b border-line-soft px-[22px] py-3 text-[13px] text-ink-2">{p.description}</p>}
                <SlaAgreement policy={p} />
              </Card>
            );
          })}
        </div>
      )}

      {editing && <SlaPolicyDrawer policy={editing === 'new' ? null : editing} onClose={() => setEditing(null)} />}
      <ConfirmDialog
        open={deleting !== null}
        title={`Delete “${deleting?.name ?? ''}”?`}
        description="No plan or company uses this policy. This cannot be undone."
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
    <PermissionGate permission="admin.service_plans" what="SLA policies">
      <SlaPoliciesPage />
    </PermissionGate>
  );
}
