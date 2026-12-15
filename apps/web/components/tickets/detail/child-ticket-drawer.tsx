'use client';

import { MAX_CHILDREN_PER_REQUEST, queryKeys, type Agent, type Priority, type Ticket, type TicketSummary } from '@helpdesk/api';
import {
  Alert,
  Avatar,
  Button,
  Chip,
  cn,
  Combobox,
  controlClass,
  Drawer,
  Field,
  Input,
  MultiCombobox,
  Picker,
  Dropdown,
  TabPanel,
  Tabs,
  Textarea,
  type PickerOption,
} from '@helpdesk/ui';
import { ChevronDown, Link2, ListPlus, Plus } from 'lucide-react';
import { useQueryClient } from '@tanstack/react-query';
import { useMemo, useState, type FormEvent } from 'react';
import { agentOptions, categoryOptions, groupOptions, PRIORITY_OPTIONS } from '@/components/tickets/list/options';
import { api } from '@/lib/api';
import { useCan, useMe } from '@/lib/auth';
import { apiFieldErrors, errorMessage } from '@/lib/errors';
import { useAgents, useApiMutation, useCategories, useGroups, useTicketList } from '@/lib/queries';

export type ChildMode = 'single' | 'multiple' | 'link';

const MODES: { key: ChildMode; label: string }[] = [
  { key: 'single', label: 'One ticket' },
  { key: 'multiple', label: 'Several at once' },
  { key: 'link', label: 'Link existing' },
];

const fill = (text: string, name: string, n: string) => text.replaceAll('{name}', name).replaceAll('{n}', n);

/** "Sara ×10, Priya ×10" style summary of how children are shared out. */
function shareSummary(plan: { agent: Agent | null }[]) {
  const counts = new Map<string, number>();
  for (const p of plan) counts.set(p.agent?.name ?? 'Unassigned', (counts.get(p.agent?.name ?? 'Unassigned') ?? 0) + 1);
  return [...counts].map(([name, n]) => `${name} ${n}`).join(' · ');
}

/**
 * Add child tickets to a parent: one at a time, several from a template (e.g. one per laptop, shared
 * between agents round-robin), or by linking an existing ticket. Contact, company and source always
 * come from the parent; priority, group and category start from it and can be changed.
 */
export function ChildTicketDrawer({
  ticket,
  mode,
  onModeChange,
  onClose,
}: {
  ticket: Ticket;
  mode: ChildMode;
  onModeChange: (m: ChildMode) => void;
  onClose: () => void;
}) {
  const can = useCan();
  const me = useMe();
  const canAssign = can('tickets.assign');
  const agents = useAgents();
  const groups = useGroups();
  const categories = useCategories();
  const idBase = `child-${ticket.id}`;

  // Shared properties (start from the parent)
  const [priority, setPriority] = useState<Priority>(ticket.priority);
  const [groupId, setGroupId] = useState<string | null>(ticket.group?.id ?? null);
  const [categoryId, setCategoryId] = useState<string | null>(ticket.category?.id ?? null);
  // One ticket
  const [subject, setSubject] = useState('');
  const [description, setDescription] = useState('');
  const [assigneeId, setAssigneeId] = useState<string | null>(null);
  // Several at once
  const [template, setTemplate] = useState(ticket.subject.length <= 60 ? `${ticket.subject} – {name}` : '{name}');
  const [itemsFrom, setItemsFrom] = useState<'list' | 'count'>('list');
  const [lines, setLines] = useState('');
  const [count, setCount] = useState('10');
  const [bulkDescription, setBulkDescription] = useState(`Part of ${ticket.displayId}: ${ticket.subject}`);
  const [assignees, setAssignees] = useState<string[]>([]);
  // Link existing
  const [linkId, setLinkId] = useState<string | null>(null);

  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);

  const activeAgents = useMemo(() => (agents.data ?? []).filter((a) => a.active), [agents.data]);
  const assignable = canAssign ? activeAgents : activeAgents.filter((a) => a.id === me.id);
  const byId = useMemo(() => new Map(activeAgents.map((a) => [a.id, a])), [activeAgents]);

  // The children a bulk request would create, for the preview and the request itself
  const names = useMemo(() => {
    if (itemsFrom === 'list')
      return lines
        .split('\n')
        .map((l) => l.trim())
        .filter(Boolean);
    const n = Number.parseInt(count, 10);
    return Number.isFinite(n) && n > 0 ? Array.from({ length: Math.min(n, MAX_CHILDREN_PER_REQUEST + 1) }, (_, i) => String(i + 1)) : [];
  }, [itemsFrom, lines, count]);
  const pad = String(names.length).length;
  const plan = useMemo(
    () =>
      names.map((name, i) => {
        const n = String(i + 1).padStart(pad, '0');
        const label = itemsFrom === 'count' ? n : name;
        return {
          subject: fill(template, label, n).trim(),
          description: fill(bulkDescription, label, n).trim(),
          agent: assignees.length ? (byId.get(assignees[i % assignees.length]!) ?? null) : null,
        };
      }),
    [names, pad, itemsFrom, template, bulkDescription, assignees, byId],
  );

  // Link: open or recently resolved tickets that are neither parents nor children
  const candidates = useTicketList(
    { hierarchy: 'standalone', statusCategories: ['open', 'pending', 'resolved'], pageSize: 100, sort: 'lastActivityAt', order: 'desc' },
    mode === 'link',
  );
  const linkOptions = useMemo<PickerOption[]>(() => {
    const list = (candidates.data?.items ?? []).filter((t) => t.id !== ticket.id);
    const sameCompany = (t: TicketSummary) => !!ticket.company && t.company?.id === ticket.company.id;
    const option = (t: TicketSummary, group: string): PickerOption => ({
      value: t.id,
      label: `${t.displayId} · ${t.subject}`,
      description: `${t.requester.name}${t.company ? ` · ${t.company.name}` : ''} · ${t.status.name}`,
      group,
    });
    return [
      ...list.filter(sameCompany).map((t) => option(t, ticket.company ? `${ticket.company.name}` : 'Tickets')),
      ...list.filter((t) => !sameCompany(t)).map((t) => option(t, ticket.company ? 'Other tickets' : 'Tickets')),
    ];
  }, [candidates.data, ticket.id, ticket.company]);
  const linked = linkOptions.find((o) => o.value === linkId);

  const queryClient = useQueryClient();
  /*
   * Close as soon as the API confirms, and refresh in the background: creating many children fires
   * a burst of realtime events that keep restarting the list refetches, so waiting for them is slow.
   */
  const done = () => {
    for (const queryKey of [queryKeys.tickets.detail(ticket.id), queryKeys.tickets.lists(), queryKeys.agents]) void queryClient.invalidateQueries({ queryKey });
    onClose();
  };
  const onError = (error: unknown) => {
    setErrors(apiFieldErrors(error));
    setFormError(errorMessage(error));
  };
  const create = useApiMutation((items: Parameters<typeof api.tickets.createChildren>[1]) => api.tickets.createChildren(ticket.id, items), {
    toastErrors: false,
    success: (created) =>
      created.length === 1 ? `${created[0]!.displayId} created under ${ticket.displayId}` : `${created.length} child tickets created under ${ticket.displayId}`,
    onSuccess: done,
  });
  const link = useApiMutation((ticketId: string) => api.tickets.linkChild(ticket.id, { ticketId }), {
    toastErrors: false,
    success: (child) => `${child.displayId} linked to ${ticket.displayId}`,
    onSuccess: done,
  });
  const busy = create.isPending || link.isPending;

  const submit = (e?: FormEvent) => {
    e?.preventDefault();
    setFormError(null);
    const next: Record<string, string> = {};
    if (mode === 'single') {
      if (!subject.trim()) next.subject = 'Subject is required';
      if (!description.trim()) next.description = 'Description is required';
      setErrors(next);
      if (Object.keys(next).length) return;
      create.mutate({ items: [{ subject: subject.trim(), description: description.trim(), priority, groupId, categoryId, assigneeId }] }, { onError });
    } else if (mode === 'multiple') {
      if (!/\{(n|name)\}/.test(template)) next.template = 'Add {name} or {n} so each child gets its own subject';
      if (!names.length) next.items = itemsFrom === 'list' ? 'Add at least one line' : 'Enter how many child tickets to create';
      else if (names.length > MAX_CHILDREN_PER_REQUEST) next.items = `Create at most ${MAX_CHILDREN_PER_REQUEST} at a time`;
      else if (plan.some((p) => p.subject.length > 200)) next.template = 'Some subjects are longer than 200 characters';
      if (!bulkDescription.trim()) next.bulkDescription = 'Description is required';
      setErrors(next);
      if (Object.keys(next).length) return;
      create.mutate({ items: plan.map((p) => ({ subject: p.subject, description: p.description, priority, groupId, categoryId })), assignees }, { onError });
    } else {
      if (!linkId) {
        setErrors({ ticketId: 'Choose a ticket to link' });
        return;
      }
      setErrors({});
      link.mutate(linkId, { onError });
    }
  };

  const shared = (
    <div className="grid gap-4 sm:grid-cols-3">
      <Field label="Priority">
        <Dropdown<Priority> options={PRIORITY_OPTIONS} value={priority} onChange={(v) => v && setPriority(v)} />
      </Field>
      <Field label="Group" error={errors.groupId}>
        <Combobox options={groupOptions(groups.data ?? [])} value={groupId} onChange={setGroupId} clearable noneLabel="No group" />
      </Field>
      <Field label="Category" error={errors.categoryId}>
        <Combobox options={categoryOptions(categories.data ?? [])} value={categoryId} onChange={setCategoryId} clearable noneLabel="No category" />
      </Field>
    </div>
  );

  const submitLabel =
    mode === 'single'
      ? 'Create child ticket'
      : mode === 'multiple'
        ? `Create ${names.length || ''} child ticket${names.length === 1 ? '' : 's'}`.replace('  ', ' ')
        : 'Link ticket';

  return (
    <Drawer
      open
      onClose={onClose}
      size="lg"
      busy={busy}
      onSubmit={submit}
      title={`Add child tickets to ${ticket.displayId}`}
      description={`Contact ${ticket.requester.name}${ticket.company ? ` (${ticket.company.name})` : ''} and source are copied from the parent.`}
      footer={
        <>
          <Button onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button type="submit" variant="primary" loading={busy} icon={mode === 'link' ? <Link2 /> : mode === 'multiple' ? <ListPlus /> : <Plus />}>
            {submitLabel}
          </Button>
        </>
      }
    >
      <Tabs<ChildMode>
        label="How to add child tickets"
        idBase={idBase}
        value={mode}
        onChange={(m) => {
          setErrors({});
          setFormError(null);
          onModeChange(m);
        }}
        items={MODES}
      />
      {formError && (
        <Alert tone="danger" className="mt-4">
          {formError}
        </Alert>
      )}

      {mode === 'single' && (
        <TabPanel idBase={idBase} tabKey="single" className="mt-5 space-y-4">
          <Field label="Subject" required error={errors.subject}>
            <Input value={subject} onChange={(e) => setSubject(e.target.value)} maxLength={200} placeholder="e.g. Configure Azure – ATL-LT-09" autoFocus />
          </Field>
          <Field label="Description" required error={errors.description}>
            <Textarea
              rows={4}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="What needs to be done for this part of the work"
            />
          </Field>
          {shared}
          <Field label="Agent" error={errors.assigneeId} hint={canAssign ? undefined : 'You can take it yourself; a lead assigns it to others.'}>
            <Combobox options={agentOptions(assignable)} value={assigneeId} onChange={setAssigneeId} clearable noneLabel="Unassigned" />
          </Field>
        </TabPanel>
      )}

      {mode === 'multiple' && (
        <TabPanel idBase={idBase} tabKey="multiple" className="mt-5 space-y-4">
          <div>
            <p className="mb-1.5 text-[12.5px] font-semibold text-ink-2">Create one child for each</p>
            <div className="flex flex-wrap gap-2">
              <Chip active={itemsFrom === 'list'} onClick={() => setItemsFrom('list')}>
                Item in a list
              </Chip>
              <Chip active={itemsFrom === 'count'} onClick={() => setItemsFrom('count')}>
                Number
              </Chip>
            </div>
          </div>
          {itemsFrom === 'list' ? (
            <Field label="Items" required error={errors.items} hint="One per line, e.g. a laptop asset tag or a user's name. Up to 100.">
              <Textarea
                rows={5}
                value={lines}
                onChange={(e) => setLines(e.target.value)}
                placeholder={'ATL-LT-09\nATL-LT-10\nATL-LT-11'}
                className="font-mono text-[12.5px]"
              />
            </Field>
          ) : (
            <Field label="How many" required error={errors.items} hint="Up to 100.">
              <Input type="number" min={1} max={MAX_CHILDREN_PER_REQUEST} value={count} onChange={(e) => setCount(e.target.value)} className="w-32" />
            </Field>
          )}
          <Field
            label="Subject"
            required
            error={errors.template}
            hint={
              <>
                <code className="rounded bg-subtle px-1">{'{name}'}</code> is the item, <code className="rounded bg-subtle px-1">{'{n}'}</code> its number.
              </>
            }
          >
            <Input value={template} onChange={(e) => setTemplate(e.target.value)} maxLength={200} placeholder="Configure Azure – {name}" />
          </Field>
          <Field label="Description" required error={errors.bulkDescription} hint="The same placeholders work here.">
            <Textarea rows={3} value={bulkDescription} onChange={(e) => setBulkDescription(e.target.value)} />
          </Field>
          {shared}
          {canAssign ? (
            <Field label="Share between agents" hint="Children go to these agents in turn. Leave empty to keep them unassigned in the group.">
              <MultiCombobox options={agentOptions(activeAgents)} values={assignees} onChange={setAssignees} placeholder="Choose agents" />
            </Field>
          ) : (
            <p className="text-[12.5px] text-muted">The children are created unassigned in the group; a lead can share them out.</p>
          )}

          <section aria-label="Preview" className="rounded-lg border border-line">
            <header className="flex flex-wrap items-center justify-between gap-2 border-b border-line-soft px-3.5 py-2.5">
              <p className="text-[12.5px] font-bold text-heading">
                Preview{' '}
                <span className="font-medium text-muted">
                  · {names.length} child ticket{names.length === 1 ? '' : 's'}
                </span>
              </p>
              {plan.length > 0 && <p className="text-[11.5px] text-muted">{shareSummary(plan)}</p>}
            </header>
            {plan.length === 0 ? (
              <p className="px-3.5 py-4 text-[12.5px] text-muted">Add items to see the child tickets that will be created.</p>
            ) : (
              <ol className="max-h-64 divide-y divide-line-soft overflow-y-auto">
                {plan.slice(0, MAX_CHILDREN_PER_REQUEST).map((p, i) => (
                  <li key={i} className="flex items-center gap-3 px-3.5 py-2 text-[12.5px]">
                    <span className="w-6 shrink-0 text-right text-faint tabular-nums">{i + 1}</span>
                    <span className="min-w-0 flex-1 truncate text-ink-2">{p.subject || <em className="text-faint">No subject</em>}</span>
                    <span className="flex shrink-0 items-center gap-1.5 text-muted">
                      {p.agent ? <Avatar name={p.agent.name} size={18} /> : null}
                      <span className={cn('max-w-[110px] truncate', !p.agent && 'italic text-faint')}>{p.agent?.name ?? 'Unassigned'}</span>
                    </span>
                  </li>
                ))}
              </ol>
            )}
          </section>
        </TabPanel>
      )}

      {mode === 'link' && (
        <TabPanel idBase={idBase} tabKey="link" className="mt-5 space-y-4">
          <Field label="Ticket" required error={errors.ticketId} hint="Open or resolved tickets that are not already a parent or a child.">
            <Picker
              label="Ticket to link as a child"
              className="flex w-full"
              options={linkOptions}
              value={linkId}
              onChange={setLinkId}
              width={520}
              searchPlaceholder="Search by ID, subject or contact"
              emptyText={candidates.isPending ? 'Loading tickets…' : 'No tickets can be linked'}
              trigger={(props, { open }) => (
                <button
                  type="button"
                  {...props}
                  className={cn(
                    controlClass,
                    'flex h-10 w-full items-center gap-2 text-left',
                    open && 'border-primary shadow-ring',
                    errors.ticketId && 'border-danger',
                  )}
                >
                  <span className={cn('min-w-0 flex-1 truncate', !linked && 'text-faint')}>{linked?.label ?? 'Choose a ticket'}</span>
                  <ChevronDown aria-hidden className="size-4 shrink-0 text-muted" />
                </button>
              )}
            />
          </Field>
          {linked && <p className="text-[12.5px] text-muted">{linked.description}</p>}
          <p className="text-[12.5px] text-muted">The ticket keeps its own contact, agent and conversation. You can unlink it again later.</p>
        </TabPanel>
      )}
    </Drawer>
  );
}
