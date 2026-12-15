'use client';

import {
  HIERARCHIES,
  PRIORITY_LABELS,
  SOURCE_LABELS,
  type Hierarchy,
  type Priority,
  type Source,
  type StatusCategory,
  type TicketFilters,
} from '@helpdesk/api';
import { Button, Chip, Field, MultiCombobox, Dropdown, Toggle, type ComboOption } from '@helpdesk/ui';
import { useMemo, type ReactNode } from 'react';
import { useAgents, useCategories, useCompanies, useGroups, useStatuses, useTags } from '@/lib/queries';
import { agentOptions, categoryOptions, companyOptions, groupOptions, statusOptions, tagOptions } from './options';

export const CATEGORY_LABELS: Record<StatusCategory, string> = { open: 'Open', pending: 'Pending', resolved: 'Resolved', closed: 'Closed' };
export const SLA_FILTER_LABELS = { breached: 'Overdue', at_risk: 'At risk', due_today: 'Due today' } as const;
export const HIERARCHY_LABELS: Record<Hierarchy, string> = { parents: 'Parent tickets', children: 'Child tickets', standalone: 'Standalone' };
export const CREATED_LABELS = { today: 'Today', '7d': 'Last 7 days', '30d': 'Last 30 days', '90d': 'Last 90 days' } as const;

const toggle = <T,>(list: T[] | undefined, value: T) => (list?.includes(value) ? list.filter((v) => v !== value) : [...(list ?? []), value]);

function ChipGroup({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div role="group" aria-label={label}>
      <p className="mb-1.5 text-[12.5px] font-semibold text-ink-2">{label}</p>
      <div className="flex flex-wrap gap-1.5">{children}</div>
    </div>
  );
}

/** Freshservice-style filter fields. Changes apply immediately (the list is URL-driven). */
export function FilterFields({ filters, onChange }: { filters: TicketFilters; onChange: (next: TicketFilters) => void }) {
  const statuses = useStatuses();
  const agents = useAgents();
  const groups = useGroups();
  const companies = useCompanies();
  const categories = useCategories();
  const tags = useTags();

  const agentOpts = useMemo<ComboOption[]>(
    () => [{ value: 'me', label: 'Me' }, { value: 'unassigned', label: 'Unassigned' }, ...agentOptions(agents.data ?? [])],
    [agents.data],
  );
  const set = (patch: Partial<TicketFilters>) => onChange({ ...filters, ...patch });

  return (
    <div className="space-y-5">
      <ChipGroup label="Status category">
        {(Object.keys(CATEGORY_LABELS) as StatusCategory[]).map((c) => (
          <Chip key={c} active={!!filters.statusCategories?.includes(c)} onClick={() => set({ statusCategories: toggle(filters.statusCategories, c) })}>
            {CATEGORY_LABELS[c]}
          </Chip>
        ))}
      </ChipGroup>
      <ChipGroup label="Ticket type">
        <Chip active={!filters.hierarchy} onClick={() => set({ hierarchy: undefined })}>
          All
        </Chip>
        {HIERARCHIES.map((h) => (
          <Chip key={h} active={filters.hierarchy === h} onClick={() => set({ hierarchy: filters.hierarchy === h ? undefined : h })}>
            {HIERARCHY_LABELS[h]}
          </Chip>
        ))}
      </ChipGroup>
      <Field label="Status">
        <MultiCombobox
          options={statusOptions(statuses.data ?? [])}
          values={filters.statusIds ?? []}
          onChange={(v) => set({ statusIds: v })}
          placeholder="Any status"
        />
      </Field>
      <ChipGroup label="Priority">
        {(Object.keys(PRIORITY_LABELS) as Priority[]).map((p) => (
          <Chip key={p} active={!!filters.priorities?.includes(p)} onClick={() => set({ priorities: toggle(filters.priorities, p) })}>
            {PRIORITY_LABELS[p]}
          </Chip>
        ))}
      </ChipGroup>
      <ChipGroup label="Source">
        {(Object.keys(SOURCE_LABELS) as Source[]).map((s) => (
          <Chip key={s} active={!!filters.sources?.includes(s)} onClick={() => set({ sources: toggle(filters.sources, s) })}>
            {SOURCE_LABELS[s]}
          </Chip>
        ))}
      </ChipGroup>
      <Field label="Agent">
        <MultiCombobox options={agentOpts} values={filters.assignees ?? []} onChange={(v) => set({ assignees: v })} placeholder="Any agent" />
      </Field>
      <Field label="Group">
        <MultiCombobox
          options={groupOptions(groups.data ?? [])}
          values={filters.groupIds ?? []}
          onChange={(v) => set({ groupIds: v })}
          placeholder="Any group"
        />
      </Field>
      <Field label="Company">
        <MultiCombobox
          options={companyOptions(companies.data ?? [])}
          values={filters.companyIds ?? []}
          onChange={(v) => set({ companyIds: v })}
          placeholder="Any company"
        />
      </Field>
      <Field label="Category">
        <MultiCombobox
          options={categoryOptions(categories.data ?? [])}
          values={filters.categoryIds ?? []}
          onChange={(v) => set({ categoryIds: v })}
          placeholder="Any category"
        />
      </Field>
      <Field label="Tags">
        <MultiCombobox options={tagOptions(tags.data ?? [])} values={filters.tags ?? []} onChange={(v) => set({ tags: v })} placeholder="Any tag" />
      </Field>
      <Field label="SLA">
        <Dropdown<NonNullable<TicketFilters['sla']>>
          options={(Object.keys(SLA_FILTER_LABELS) as (keyof typeof SLA_FILTER_LABELS)[]).map((k) => ({ value: k, label: SLA_FILTER_LABELS[k] }))}
          value={filters.sla ?? null}
          onChange={(v) => set({ sla: v ?? undefined })}
          noneLabel="Any"
        />
      </Field>
      <Field label="Created">
        <Dropdown<NonNullable<TicketFilters['createdWithin']>>
          options={(Object.keys(CREATED_LABELS) as (keyof typeof CREATED_LABELS)[]).map((k) => ({ value: k, label: CREATED_LABELS[k] }))}
          value={filters.createdWithin ?? null}
          onChange={(v) => set({ createdWithin: v ?? undefined })}
          noneLabel="Any time"
        />
      </Field>
      <Toggle
        label="VIP clients only"
        description="Contacts or companies marked VIP"
        checked={!!filters.vipOnly}
        onChange={(v) => set({ vipOnly: v || undefined })}
      />
      <Button variant="ghost" size="sm" className="w-full" onClick={() => onChange({})}>
        Clear all filters
      </Button>
    </div>
  );
}
