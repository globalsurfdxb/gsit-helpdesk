'use client';

import { CANNED_ACTION_TYPES, MAX_CANNED_ACTIONS, PRIORITIES, PRIORITY_LABELS, type CannedAction, type CannedActionType, type Priority } from '@helpdesk/api';
import { Button, cn, Dropdown, Field, IconButton, Menu, MultiCombobox, Textarea } from '@helpdesk/ui';
import { ArrowDown, ArrowUp, Plus, Trash2, WandSparkles } from 'lucide-react';
import { useCallback } from 'react';
import { useAgents, useGroups, useStatuses, useTags } from '@/lib/queries';

export const ACTION_TYPE_LABELS: Record<CannedActionType, string> = {
  set_status: 'Set status',
  set_priority: 'Set priority',
  add_tags: 'Add tags',
  remove_tags: 'Remove tags',
  assign_agent: 'Assign agent',
  assign_group: 'Move to group',
  add_note: 'Add private note',
};

const BLANK: Record<CannedActionType, CannedAction> = {
  set_status: { type: 'set_status', statusId: '' },
  set_priority: { type: 'set_priority', priority: 'medium' },
  add_tags: { type: 'add_tags', tags: [] },
  remove_tags: { type: 'remove_tags', tags: [] },
  assign_agent: { type: 'assign_agent', agentId: null },
  assign_group: { type: 'assign_group', groupId: '' },
  add_note: { type: 'add_note', body: '' },
};

/** One-line summary of an action, e.g. "Status → Pending", "Tags + vpn". */
export function useDescribeAction() {
  const statuses = useStatuses();
  const agents = useAgents();
  const groups = useGroups();
  return useCallback(
    (a: CannedAction): string => {
      switch (a.type) {
        case 'set_status':
          return `Status → ${statuses.data?.find((s) => s.id === a.statusId)?.name ?? 'Unknown status'}`;
        case 'set_priority':
          return `Priority → ${PRIORITY_LABELS[a.priority]}`;
        case 'add_tags':
          return `Tags + ${a.tags.join(', ')}`;
        case 'remove_tags':
          return `Tags − ${a.tags.join(', ')}`;
        case 'assign_agent':
          return a.agentId ? `Assign → ${agents.data?.find((x) => x.id === a.agentId)?.name ?? 'Unknown agent'}` : 'Unassign';
        case 'assign_group':
          return `Group → ${groups.data?.find((g) => g.id === a.groupId)?.name ?? 'Unknown group'}`;
        case 'add_note':
          return 'Private note';
      }
    },
    [statuses.data, agents.data, groups.data],
  );
}

/** "Apply 3 actions: Status → Pending, Tags + vpn, Assign → Ajmal" */
export function useMacroSummary() {
  const describe = useDescribeAction();
  return useCallback((actions: CannedAction[]) => actions.map(describe).join(', '), [describe]);
}

/** Compact chip list of a macro's actions, for cards and pickers. */
export function MacroActionChips({ actions, className }: { actions: CannedAction[]; className?: string }) {
  const describe = useDescribeAction();
  return (
    <ul aria-label="Macro actions" className={cn('flex flex-wrap gap-1', className)}>
      {actions.map((a, i) => (
        <li key={i} className="inline-flex max-w-full items-center gap-1 rounded bg-primary-50 px-1.5 py-0.5 text-[11.5px] font-medium text-primary">
          <span className="truncate">{describe(a)}</span>
        </li>
      ))}
    </ul>
  );
}

export function MacroBadge({ count }: { count: number }) {
  return (
    <span className="inline-flex items-center gap-1 rounded-md bg-[#f0eafc] px-1.5 py-0.5 text-[11.5px] font-semibold text-[#6d3fc4]">
      <WandSparkles aria-hidden className="size-3" />
      Macro · {count} action{count === 1 ? '' : 's'}
    </span>
  );
}

/** Editable list of a macro's actions: add, change, reorder and remove. Errors are keyed "actions.<i>.<field>". */
export function ActionsEditor({
  actions,
  onChange,
  errors,
}: {
  actions: CannedAction[];
  onChange: (next: CannedAction[]) => void;
  errors: Record<string, string>;
}) {
  const statuses = useStatuses();
  const agents = useAgents();
  const groups = useGroups();
  const tags = useTags();
  const tagOptions = (tags.data ?? []).map((t) => ({
    value: t.name,
    label: t.name,
  }));
  const full = actions.length >= MAX_CANNED_ACTIONS;

  const replace = (i: number, next: CannedAction) => onChange(actions.map((a, j) => (j === i ? next : a)));
  const move = (i: number, by: -1 | 1) => {
    const next = [...actions];
    [next[i], next[i + by]] = [next[i + by]!, next[i]!];
    onChange(next);
  };
  const err = (i: number, field: string) => errors[`actions.${i}.${field}`] ?? (field === 'type' ? errors[`actions.${i}`] : undefined);

  const valueControl = (a: CannedAction, i: number) => {
    switch (a.type) {
      case 'set_status':
        return (
          <Field label="Status" hideLabel error={err(i, 'statusId')}>
            <Dropdown
              size="sm"
              placeholder="Choose a status"
              value={a.statusId || null}
              onChange={(v) => replace(i, { ...a, statusId: v ?? '' })}
              options={(statuses.data ?? []).map((s) => ({
                value: s.id,
                label: s.name,
              }))}
            />
          </Field>
        );
      case 'set_priority':
        return (
          <Field label="Priority" hideLabel error={err(i, 'priority')}>
            <Dropdown<Priority>
              size="sm"
              value={a.priority}
              onChange={(v) => v && replace(i, { ...a, priority: v })}
              options={PRIORITIES.map((p) => ({
                value: p,
                label: PRIORITY_LABELS[p],
              }))}
            />
          </Field>
        );
      case 'add_tags':
      case 'remove_tags':
        return (
          <Field label="Tags" hideLabel error={err(i, 'tags')}>
            <MultiCombobox
              options={tagOptions}
              values={a.tags}
              onChange={(v) => replace(i, { ...a, tags: v })}
              creatable={a.type === 'add_tags'}
              normaliseCreated={(t) => t.trim().toLowerCase() || null}
              placeholder={a.type === 'add_tags' ? 'Add or create tags' : 'Choose tags'}
            />
          </Field>
        );
      case 'assign_agent':
        return (
          <Field label="Agent" hideLabel error={err(i, 'agentId')}>
            <Dropdown
              size="sm"
              noneLabel="Unassign"
              value={a.agentId}
              onChange={(v) => replace(i, { ...a, agentId: v })}
              options={(agents.data ?? []).filter((x) => x.active).map((x) => ({ value: x.id, label: x.name }))}
            />
          </Field>
        );
      case 'assign_group':
        return (
          <Field label="Group" hideLabel error={err(i, 'groupId')}>
            <Dropdown
              size="sm"
              placeholder="Choose a group"
              value={a.groupId || null}
              onChange={(v) => replace(i, { ...a, groupId: v ?? '' })}
              options={(groups.data ?? []).map((g) => ({
                value: g.id,
                label: g.name,
              }))}
            />
          </Field>
        );
      case 'add_note':
        return (
          <Field label="Note" hideLabel error={err(i, 'body')}>
            <Textarea rows={2} value={a.body} onChange={(e) => replace(i, { ...a, body: e.target.value })} placeholder="Only agents see this note" />
          </Field>
        );
    }
  };

  return (
    <div className="grid gap-2.5">
      {actions.length > 0 && (
        <ol aria-label="Actions, run in this order" className="grid gap-2">
          {actions.map((a, i) => (
            <li key={i} className="grid gap-2 rounded-lg border border-line bg-subtle p-2.5 sm:grid-cols-[24px_170px_minmax(0,1fr)_auto] sm:items-start">
              <span
                aria-hidden
                className="mt-1.5 hidden size-6 place-items-center rounded-full bg-surface text-[11.5px] font-bold text-muted ring-1 ring-line sm:grid"
              >
                {i + 1}
              </span>
              <Field label={`Action ${i + 1}`} hideLabel>
                <Dropdown<CannedActionType>
                  size="sm"
                  value={a.type}
                  onChange={(t) => t && t !== a.type && replace(i, BLANK[t])}
                  options={CANNED_ACTION_TYPES.map((t) => ({
                    value: t,
                    label: ACTION_TYPE_LABELS[t],
                  }))}
                />
              </Field>
              <div className="min-w-0">{valueControl(a, i)}</div>
              <div className="flex justify-end gap-0.5">
                <IconButton label={`Move action ${i + 1} up`} size="sm" disabled={i === 0} onClick={() => move(i, -1)}>
                  <ArrowUp />
                </IconButton>
                <IconButton label={`Move action ${i + 1} down`} size="sm" disabled={i === actions.length - 1} onClick={() => move(i, 1)}>
                  <ArrowDown />
                </IconButton>
                <IconButton label={`Remove action ${i + 1}`} size="sm" variant="danger" onClick={() => onChange(actions.filter((_, j) => j !== i))}>
                  <Trash2 />
                </IconButton>
              </div>
            </li>
          ))}
        </ol>
      )}
      <div className="flex flex-wrap items-center gap-3">
        <Menu
          width={220}
          align="start"
          items={CANNED_ACTION_TYPES.map((t) => ({
            key: t,
            label: ACTION_TYPE_LABELS[t],
            onSelect: () => onChange([...actions, BLANK[t]]),
          }))}
          trigger={(props) => (
            <Button {...props} size="sm" icon={<Plus />} disabled={full}>
              Add action
            </Button>
          )}
        />
        <p className="text-[11.5px] text-muted">
          {full
            ? `Up to ${MAX_CANNED_ACTIONS} actions.`
            : actions.length
              ? 'Actions run in this order when an agent applies the macro.'
              : 'Optional. With actions, this response becomes a macro.'}
        </p>
      </div>
      {errors.actions && (
        <p role="alert" className="text-[12.5px] font-medium text-danger">
          {errors.actions}
        </p>
      )}
    </div>
  );
}
