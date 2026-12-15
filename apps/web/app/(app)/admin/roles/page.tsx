'use client';

import { ALL_PERMISSIONS, queryKeys, type Role } from '@helpdesk/api';
import { AvatarStack, Badge, Button, Card, CardGridSkeleton, cn, ConfirmDialog, IconButton, PageHeader, TONE_TILE } from '@helpdesk/ui';
import { Copy, Eye, KeyRound, Pencil, Plus, Trash2 } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { PersonalChanges } from '@/components/admin/personal-changes';
import { RoleDrawer, SUPER_ADMIN_ROLE } from '@/components/admin/role-drawer';
import { RoleMatrix } from '@/components/admin/role-matrix';
import { LoadError, PermissionGate } from '@/components/common/bits';
import { api } from '@/lib/api';
import { useAgents, useApiMutation, useRoles } from '@/lib/queries';

/** "Lead (copy)", then "Lead (copy 2)"… within the 40-character limit */
function copyName(name: string, roles: Role[]) {
  const taken = (n: string) => roles.some((r) => r.name.toLowerCase() === n.toLowerCase());
  let n = `${name} (copy)`;
  for (let i = 2; taken(n); i++) n = `${name} (copy ${i})`;
  return n.slice(0, 40);
}

function RolesList() {
  const roles = useRoles();
  const agents = useAgents();
  const [editing, setEditing] = useState<Role | 'new' | null>(null);
  const [deleting, setDeleting] = useState<Role | null>(null);
  const remove = useApiMutation((id: string) => api.roles.remove(id), {
    invalidate: [queryKeys.roles],
    success: 'Role deleted',
    onSuccess: () => setDeleting(null),
  });
  const duplicate = useApiMutation(
    (r: Role) => api.roles.create({ name: copyName(r.name, roles.data ?? []), description: r.description, permissions: r.permissions }),
    { invalidate: [queryKeys.roles], success: (r) => `${r.name} created` },
  );

  return (
    <>
      <PageHeader
        title="Roles & privileges"
        description="Super Admin, Lead and Agent come built in. Compare what each role can do, change privileges, or create roles for other teams."
        actions={
          <Button variant="primary" icon={<Plus />} onClick={() => setEditing('new')}>
            New role
          </Button>
        }
      />
      {roles.isPending ? (
        <CardGridSkeleton label="Loading roles" count={3} />
      ) : roles.isError ? (
        <LoadError error={roles.error} onRetry={() => roles.refetch()} />
      ) : (
        <div className="space-y-5">
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3 min-[1800px]:grid-cols-4">
            {roles.data.map((r) => {
              const superAdmin = r.id === SUPER_ADMIN_ROLE;
              const deletable = !r.system && r.agentCount === 0;
              const pct = Math.round((r.permissions.length / ALL_PERMISSIONS.length) * 100);
              const members = (agents.data ?? []).filter((a) => a.roleId === r.id).map((a) => a.name);
              return (
                <Card key={r.id} className="flex flex-col p-5">
                  <div className="flex items-start gap-3">
                    <span className={cn('grid size-10 shrink-0 place-items-center rounded-lg', TONE_TILE[superAdmin ? 'purple' : r.system ? 'blue' : 'teal'])}>
                      <KeyRound className="size-[18px]" aria-hidden />
                    </span>
                    <div className="min-w-0 flex-1">
                      <h3 className="flex flex-wrap items-center gap-2 text-[15px] font-extrabold text-heading">
                        {r.name}
                        {r.system && (
                          <Badge size="sm" tone="gray">
                            Built in
                          </Badge>
                        )}
                      </h3>
                      <p className="mt-0.5 text-[12.5px] text-muted">{r.description || 'No description'}</p>
                    </div>
                    <div className="-mt-1 -mr-1 flex">
                      <IconButton label={superAdmin ? `View ${r.name}` : `Edit ${r.name}`} size="sm" onClick={() => setEditing(r)}>
                        {superAdmin ? <Eye /> : <Pencil />}
                      </IconButton>
                      <IconButton label={`Duplicate ${r.name}`} size="sm" onClick={() => duplicate.mutate(r)} disabled={duplicate.isPending}>
                        <Copy />
                      </IconButton>
                      {deletable && (
                        <IconButton label={`Delete ${r.name}`} size="sm" variant="danger" onClick={() => setDeleting(r)}>
                          <Trash2 />
                        </IconButton>
                      )}
                    </div>
                  </div>
                  <div className="mt-4 flex items-center justify-between gap-3">
                    {members.length ? <AvatarStack names={members} max={5} size={26} /> : <span className="text-[12px] text-faint">No agents yet</span>}
                    <Link href={`/admin/agents?roleId=${r.id}`} className="text-[12px] font-semibold text-primary hover:underline">
                      {r.agentCount} {r.agentCount === 1 ? 'agent' : 'agents'}
                    </Link>
                  </div>
                  <div className="mt-3">
                    <div className="flex justify-between text-[12px] text-muted">
                      <span>
                        {r.permissions.length} of {ALL_PERMISSIONS.length} privileges
                      </span>
                      <span className="tabular-nums">{pct}%</span>
                    </div>
                    <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-[#eef2fb]" role="presentation">
                      <div className="h-full rounded-full bg-primary" style={{ width: `${pct}%` }} />
                    </div>
                  </div>
                </Card>
              );
            })}
          </div>
          <div className="grid items-start gap-5 2xl:grid-cols-[minmax(0,1fr)_380px]">
            <RoleMatrix roles={roles.data} editable />
            <PersonalChanges />
          </div>
        </div>
      )}
      {editing && <RoleDrawer role={editing === 'new' ? null : editing} onClose={() => setEditing(null)} />}
      <ConfirmDialog
        open={deleting !== null}
        title={`Delete the ${deleting?.name ?? ''} role?`}
        description="No agents use this role. This cannot be undone."
        confirmLabel="Delete role"
        busy={remove.isPending}
        onConfirm={() => deleting && remove.mutate(deleting.id)}
        onCancel={() => setDeleting(null)}
      />
    </>
  );
}

export default function RolesPage() {
  return (
    <PermissionGate permission="admin.roles" what="roles">
      <RolesList />
    </PermissionGate>
  );
}
