'use client';

import { availabilityText, queryKeys, type Agent, type AvailabilityInput } from '@helpdesk/api';
import {
  Avatar,
  Badge,
  Button,
  Card,
  Dropdown,
  EmptyState,
  IconButton,
  Menu,
  PageHeader,
  SearchInput,
  Table,
  TableSkeleton,
  TD,
  TH,
  THead,
  TR,
} from '@helpdesk/ui';
import { CalendarOff, CalendarCheck, MoreHorizontal, Pencil, Plus, UserCog } from 'lucide-react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useState } from 'react';
import { AgentDrawer } from '@/components/admin/agent-drawer';
import { AVAILABILITY_TONE, LeaveDialog } from '@/components/common/availability';
import { api } from '@/lib/api';
import { LoadError, PermissionGate } from '@/components/common/bits';
import { useApiMutation, useAgents, useGroups, useRoles } from '@/lib/queries';

function AgentsTable() {
  const agents = useAgents();
  const groups = useGroups();
  const roles = useRoles();
  const router = useRouter();
  const pathname = usePathname();
  // ?roleId= comes from the agent counts on Roles & privileges
  const roleId = useSearchParams().get('roleId') || null;
  const setRole = (id: string | null) => router.replace(id ? `${pathname}?roleId=${encodeURIComponent(id)}` : pathname, { scroll: false });
  const [search, setSearch] = useState('');
  const [editing, setEditing] = useState<Agent | 'new' | null>(null);
  const [leaveFor, setLeaveFor] = useState<Agent | null>(null);
  const setAvailability = useApiMutation(({ id, input }: { id: string; input: AvailabilityInput }) => api.agents.setAvailability(id, input), {
    invalidate: [queryKeys.agents, queryKeys.me],
    success: (a) => `${a.name} is now ${availabilityText(a).charAt(0).toLowerCase()}${availabilityText(a).slice(1)}`,
    toastErrors: !leaveFor,
    onSuccess: () => setLeaveFor(null),
  });
  const groupName = (id: string) => groups.data?.find((g) => g.id === id)?.name ?? id;
  const q = search.trim().toLowerCase();
  const list = (agents.data ?? []).filter((a) => (!roleId || a.roleId === roleId) && (!q || `${a.name} ${a.email} ${a.roleName}`.toLowerCase().includes(q)));

  return (
    <>
      <PageHeader
        title="Agents"
        description="Everyone who works tickets. Set their role, groups, capacity and individual privileges."
        actions={
          <Button variant="primary" icon={<Plus />} onClick={() => setEditing('new')}>
            Add agent
          </Button>
        }
      />
      <Card>
        <div className="flex flex-wrap items-center gap-2.5 border-b border-line-soft px-[18px] py-3.5">
          <SearchInput label="Search agents" placeholder="Search name, email or role" value={search} onValueChange={setSearch} className="w-full sm:w-80" />
          <Dropdown
            aria-label="Filter by role"
            size="sm"
            className="w-48"
            noneLabel="All roles"
            value={roleId}
            onChange={setRole}
            options={(roles.data ?? []).map((r) => ({
              value: r.id,
              label: r.name,
            }))}
          />
        </div>
        {agents.isPending ? (
          <TableSkeleton label="Loading agents" columns={6} avatar />
        ) : agents.isError ? (
          <div className="p-5">
            <LoadError error={agents.error} onRetry={() => agents.refetch()} />
          </div>
        ) : list.length === 0 ? (
          <EmptyState icon={UserCog} title="No agents match" />
        ) : (
          <Table>
            <THead>
              <tr>
                <TH>Agent</TH>
                <TH className="hidden sm:table-cell">Role</TH>
                <TH className="hidden lg:table-cell">Groups</TH>
                <TH className="hidden xl:table-cell">Availability</TH>
                <TH className="hidden text-right md:table-cell">Open / max</TH>
                <TH className="hidden md:table-cell">Status</TH>
                <TH className="hidden lg:table-cell">Overrides</TH>
                <TH className="w-12">
                  <span className="sr-only">Actions</span>
                </TH>
              </tr>
            </THead>
            <tbody>
              {list.map((a) => {
                const overrides = a.permissionOverrides.grant.length + a.permissionOverrides.deny.length;
                return (
                  <TR key={a.id} className={a.active ? undefined : 'opacity-60'}>
                    <TD>
                      <div className="flex items-center gap-2.5">
                        <Avatar name={a.name} size={34} status={a.availability} />
                        <div className="min-w-0">
                          <p className="font-semibold text-heading">{a.name}</p>
                          <p className="truncate text-[12px] text-muted">{a.email}</p>
                          {/* Smaller screens: role and status columns are hidden */}
                          <div className="mt-1 flex flex-wrap gap-1.5 md:hidden">
                            <Badge
                              size="sm"
                              tone={a.roleId === 'role_super_admin' ? 'purple' : a.roleId === 'role_lead' ? 'blue' : 'gray'}
                              className="sm:hidden"
                            >
                              {a.roleName}
                            </Badge>
                            {!a.active && <Badge size="sm">Inactive</Badge>}
                          </div>
                        </div>
                      </div>
                    </TD>
                    <TD className="hidden sm:table-cell">
                      <Badge tone={a.roleId === 'role_super_admin' ? 'purple' : a.roleId === 'role_lead' ? 'blue' : 'gray'}>{a.roleName}</Badge>
                    </TD>
                    <TD className="hidden max-w-[240px] text-[12.5px] text-ink-2 lg:table-cell">
                      {a.groupIds.map(groupName).join(', ') || <span className="text-faint">None</span>}
                    </TD>
                    <TD className="hidden xl:table-cell">
                      <Badge tone={AVAILABILITY_TONE[a.availability]} dot size="sm">
                        {availabilityText(a)}
                      </Badge>
                    </TD>
                    <TD className="hidden text-right tabular-nums md:table-cell">
                      {a.openTicketCount} / {a.maxOpenTickets}
                    </TD>
                    <TD className="hidden md:table-cell">
                      <Badge tone={a.active ? 'green' : 'gray'} size="sm">
                        {a.active ? 'Active' : 'Inactive'}
                      </Badge>
                    </TD>
                    <TD className="hidden text-[12.5px] lg:table-cell">
                      {overrides ? (
                        <span
                          className="text-ink-2"
                          title={`Granted: ${a.permissionOverrides.grant.join(', ') || 'none'}. Denied: ${a.permissionOverrides.deny.join(', ') || 'none'}.`}
                        >
                          {a.permissionOverrides.grant.length > 0 && <span className="text-success-700">+{a.permissionOverrides.grant.length}</span>}
                          {a.permissionOverrides.grant.length > 0 && a.permissionOverrides.deny.length > 0 && ' '}
                          {a.permissionOverrides.deny.length > 0 && <span className="text-danger">−{a.permissionOverrides.deny.length}</span>}
                        </span>
                      ) : (
                        <span className="text-faint">Role only</span>
                      )}
                    </TD>
                    <TD>
                      <Menu
                        align="end"
                        width={240}
                        items={[
                          {
                            key: 'edit',
                            label: 'Edit agent',
                            icon: <Pencil />,
                            onSelect: () => setEditing(a),
                          },
                          a.availability === 'on_leave'
                            ? {
                                key: 'end-leave',
                                label: 'End leave',
                                description: 'Sets the agent offline until they sign in',
                                icon: <CalendarCheck />,
                                onSelect: () =>
                                  setAvailability.mutate({
                                    id: a.id,
                                    input: { availability: 'offline' },
                                  }),
                              }
                            : {
                                key: 'leave',
                                label: 'Set on leave…',
                                description: 'Round-robin skips them while away',
                                icon: <CalendarOff />,
                                disabled: !a.active,
                                onSelect: () => {
                                  setAvailability.reset();
                                  setLeaveFor(a);
                                },
                              },
                        ]}
                        trigger={(props) => (
                          <IconButton {...props} label={`Actions for ${a.name}`} size="sm">
                            <MoreHorizontal />
                          </IconButton>
                        )}
                      />
                    </TD>
                  </TR>
                );
              })}
            </tbody>
          </Table>
        )}
      </Card>
      {editing && <AgentDrawer agent={editing === 'new' ? null : editing} onClose={() => setEditing(null)} />}
      {leaveFor && (
        <LeaveDialog
          title={`Set ${leaveFor.name} on leave`}
          description="Round-robin skips them while they are on leave, and their running timer stops. Tickets already assigned stay with them."
          busy={setAvailability.isPending}
          error={setAvailability.error}
          onClose={() => setLeaveFor(null)}
          onConfirm={(leaveUntil) =>
            setAvailability.mutate({
              id: leaveFor.id,
              input: { availability: 'on_leave', leaveUntil },
            })
          }
        />
      )}
    </>
  );
}

export default function AgentsPage() {
  return (
    <PermissionGate permission="admin.agents" what="agents">
      {/* The role filter lives in the URL (useSearchParams), which needs a Suspense boundary */}
      <Suspense>
        <AgentsTable />
      </Suspense>
    </PermissionGate>
  );
}
