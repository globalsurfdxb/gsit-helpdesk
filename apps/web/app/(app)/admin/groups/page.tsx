'use client';

import { queryKeys, type Group, type ID, type RoutingRuleInput } from '@helpdesk/api';
import { AvatarStack, Button, Card, EmptyState, IconButton, PageHeader, Table, TableSkeleton, TD, TH, THead, Toggle, TR } from '@helpdesk/ui';
import { Pencil, Plus, Users } from 'lucide-react';
import { useState } from 'react';
import { GroupDrawer } from '@/components/admin/group-drawer';
import { LoadError, PermissionGate } from '@/components/common/bits';
import { api } from '@/lib/api';
import { useAgents, useApiMutation, useGroups, useRouting } from '@/lib/queries';

function GroupsTable() {
  const groups = useGroups();
  const agents = useAgents();
  const routing = useRouting();
  const [editing, setEditing] = useState<Group | 'new' | null>(null);
  const updateRule = useApiMutation(({ groupId, input }: { groupId: ID; input: RoutingRuleInput }) => api.routing.update(groupId, input), {
    invalidate: [queryKeys.routing],
    success: (r) => `${r.groupName} routing updated`,
  });
  const nameOf = (id: ID) => agents.data?.find((a) => a.id === id)?.name ?? '';

  return (
    <>
      <PageHeader
        title="Groups & routing"
        description="New tickets go to a group, then round-robin assigns them to the next online member who has capacity."
        actions={
          <Button variant="primary" icon={<Plus />} onClick={() => setEditing('new')}>
            New group
          </Button>
        }
      />
      <Card>
        {groups.isPending ? (
          <TableSkeleton label="Loading groups" columns={6} rows={4} />
        ) : groups.isError ? (
          <div className="p-5">
            <LoadError error={groups.error} onRetry={() => groups.refetch()} />
          </div>
        ) : groups.data.length === 0 ? (
          <EmptyState icon={Users} title="No groups yet" description="Create a group to start routing tickets." />
        ) : (
          <Table>
            <THead>
              <tr>
                <TH>Group</TH>
                <TH className="hidden md:table-cell">Members</TH>
                <TH>Round-robin</TH>
                <TH className="hidden sm:table-cell">Respect capacity</TH>
                <TH className="hidden lg:table-cell">Eligible now</TH>
                <TH className="hidden xl:table-cell">Last assigned</TH>
                <TH className="w-12">
                  <span className="sr-only">Actions</span>
                </TH>
              </tr>
            </THead>
            <tbody>
              {groups.data.map((g) => {
                const rule = routing.data?.find((r) => r.groupId === g.id);
                const names = g.agentIds.map(nameOf).filter(Boolean);
                return (
                  <TR key={g.id}>
                    <TD>
                      <p className="font-semibold text-heading">{g.name}</p>
                      {g.description && <p className="max-w-[280px] text-[12px] text-muted">{g.description}</p>}
                      <p className="text-[12px] text-muted md:hidden">
                        {names.length} {names.length === 1 ? 'member' : 'members'}
                        {rule && ` · ${rule.eligibleAgentCount} eligible now`}
                      </p>
                    </TD>
                    <TD className="hidden md:table-cell">
                      {names.length ? (
                        <span className="flex items-center gap-2" title={names.join(', ')}>
                          <AvatarStack names={names} max={4} />
                          <span className="text-[12px] text-muted">{names.length}</span>
                        </span>
                      ) : (
                        <span className="text-faint">No members</span>
                      )}
                    </TD>
                    <TD>
                      {rule && (
                        <Toggle
                          hideLabel
                          label={`Round-robin for ${g.name}`}
                          checked={rule.enabled}
                          disabled={updateRule.isPending}
                          onChange={(enabled) => updateRule.mutate({ groupId: g.id, input: { enabled } })}
                        />
                      )}
                    </TD>
                    <TD className="hidden sm:table-cell">
                      {rule && (
                        <Toggle
                          hideLabel
                          label={`Respect agent capacity for ${g.name}`}
                          checked={rule.respectCapacity}
                          disabled={updateRule.isPending || !rule.enabled}
                          onChange={(respectCapacity) => updateRule.mutate({ groupId: g.id, input: { respectCapacity } })}
                        />
                      )}
                    </TD>
                    <TD className="hidden tabular-nums lg:table-cell">{rule ? `${rule.eligibleAgentCount} agents` : '—'}</TD>
                    <TD className="hidden text-ink-2 xl:table-cell">{rule?.lastAssignedAgent?.name ?? <span className="text-faint">—</span>}</TD>
                    <TD>
                      <IconButton label={`Edit ${g.name}`} size="sm" onClick={() => setEditing(g)}>
                        <Pencil />
                      </IconButton>
                    </TD>
                  </TR>
                );
              })}
            </tbody>
          </Table>
        )}
      </Card>
      <p className="mt-3 text-[12px] text-muted">Eligible agents are active, online members below their open-ticket limit (when capacity is respected).</p>
      {editing && <GroupDrawer group={editing === 'new' ? null : editing} onClose={() => setEditing(null)} />}
    </>
  );
}

export default function GroupsPage() {
  return (
    <PermissionGate permission="admin.groups" what="groups">
      <GroupsTable />
    </PermissionGate>
  );
}
