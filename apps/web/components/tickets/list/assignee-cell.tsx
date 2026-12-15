'use client';

import { availabilityText, queryKeys, type Agent, type TicketSummary } from '@helpdesk/api';
import { Avatar, cn, Picker, type PickerOption } from '@helpdesk/ui';
import { ChevronDown, UserRound } from 'lucide-react';
import { useMemo } from 'react';
import { api } from '@/lib/api';
import { useCan, useMe } from '@/lib/auth';
import { useAgents, useApiMutation } from '@/lib/queries';

function UnassignedMark({ size = 24 }: { size?: number }) {
  return (
    <span
      aria-hidden
      style={{ width: size, height: size }}
      className="grid shrink-0 place-items-center rounded-md border border-dashed border-field text-faint"
    >
      <UserRound className="size-3.5" />
    </span>
  );
}

/** Agents for an assign picker: the ticket's group first (they are the usual owners), then everyone else. */
export function useAgentOptions(group: TicketSummary['group'], meId: string): PickerOption[] {
  const agents = useAgents();
  return useMemo(() => {
    const active = (agents.data ?? []).filter((a) => a.active);
    const inGroup = (a: Agent) => !!group && a.groupIds.includes(group.id);
    const option = (a: Agent, label: string): PickerOption => ({
      value: a.id,
      label: a.id === meId ? `${a.name} (me)` : a.name,
      description: `${availabilityText(a)} · ${a.openTicketCount}/${a.maxOpenTickets} open`,
      leading: <Avatar name={a.name} size={24} status={a.availability} />,
      keywords: a.roleName,
      group: label,
    });
    const byName = (x: Agent, y: Agent) => x.name.localeCompare(y.name);
    const groupLabel = group ? `In ${group.name}` : 'Agents';
    return [
      ...active
        .filter(inGroup)
        .sort(byName)
        .map((a) => option(a, groupLabel)),
      ...active
        .filter((a) => !inGroup(a))
        .sort(byName)
        .map((a) => option(a, group ? 'Other agents' : 'Agents')),
    ];
  }, [agents.data, group, meId]);
}

/**
 * Agent column of the ticket list. Agents with "Assign and reassign" pick any agent from a searchable
 * dropdown; everyone else sees the agent, and can take an unassigned ticket themselves.
 */
export function AssigneeCell({ ticket }: { ticket: TicketSummary }) {
  const can = useCan();
  const me = useMe();
  const options = useAgentOptions(ticket.group, me.id);
  const assign = useApiMutation((assigneeId: string | null) => api.tickets.update(ticket.id, { assigneeId }), {
    // A child's parent shows it in its child list, so that refreshes too
    invalidate: [
      queryKeys.tickets.lists(),
      queryKeys.tickets.detail(ticket.id),
      ...(ticket.parent ? [queryKeys.tickets.detail(ticket.parent.id)] : []),
      queryKeys.agents,
    ],
    success: (t) => (t.assignee ? `${t.displayId} assigned to ${t.assignee.name}` : `${t.displayId} unassigned`),
  });

  const canAssign = can('tickets.assign');
  const current = ticket.assignee;

  const display = (
    <>
      {current ? <Avatar name={current.name} size={24} /> : <UnassignedMark />}
      <span className={cn('min-w-0 truncate text-[12.5px]', current ? 'text-ink-2' : 'text-faint italic')}>{current?.name ?? 'Unassigned'}</span>
    </>
  );

  if (!canAssign) {
    // Anyone may take an unassigned ticket (the API allows picking it up for yourself)
    if (!current)
      return (
        <button
          type="button"
          disabled={assign.isPending}
          onClick={() => assign.mutate(me.id)}
          className="group/take inline-flex items-center gap-2 rounded-md px-1.5 py-1 -mx-1.5 text-left transition hover:bg-primary-50"
          title={`Assign ${ticket.displayId} to me`}
        >
          <UnassignedMark />
          <span className="text-[12.5px] text-faint italic group-hover/take:hidden">Unassigned</span>
          <span className="hidden text-[12.5px] font-semibold text-primary group-hover/take:inline">Assign to me</span>
        </button>
      );
    return <span className="flex min-w-0 items-center gap-2 whitespace-nowrap">{display}</span>;
  }

  return (
    <Picker
      label={`Assign ${ticket.displayId}`}
      options={options}
      value={current?.id ?? null}
      onChange={(id) => assign.mutate(id)}
      noneLabel="Unassigned"
      searchPlaceholder="Search agents"
      emptyText="No agents match"
      disabled={assign.isPending}
      trigger={(props, { open }) => (
        <button
          {...props}
          type="button"
          title={current ? `Assigned to ${current.name}. Click to change.` : 'Assign an agent'}
          className={cn(
            'group/assign -mx-1.5 inline-flex max-w-[176px] min-w-0 items-center gap-2 rounded-md border px-1.5 py-1 text-left transition disabled:opacity-60',
            open ? 'border-primary bg-surface shadow-ring' : 'border-transparent hover:border-field hover:bg-surface',
          )}
        >
          {display}
          <ChevronDown
            aria-hidden
            className={cn(
              'size-3.5 shrink-0 text-faint transition',
              open ? 'rotate-180 opacity-100' : 'opacity-0 group-hover/assign:opacity-100 group-focus-visible/assign:opacity-100',
            )}
          />
        </button>
      )}
    />
  );
}
