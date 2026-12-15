'use client';

import { PRIORITY_LABELS, SOURCE_LABELS, type TicketFilters } from '@helpdesk/api';
import { X } from 'lucide-react';
import { useAgents, useCategories, useCompanies, useGroups, useStatuses } from '@/lib/queries';
import { CATEGORY_LABELS, CREATED_LABELS, HIERARCHY_LABELS, SLA_FILTER_LABELS } from './filter-panel';
import { normaliseFilters } from './url-state';

type ListKey = 'statusIds' | 'statusCategories' | 'priorities' | 'sources' | 'assignees' | 'groupIds' | 'companyIds' | 'categoryIds' | 'tags';

interface ChipDef {
  key: string;
  label: string;
  remove: () => TicketFilters;
}

/** Removable chips summarising the active filters, above the table. */
export function ActiveFilterChips({ filters, onChange }: { filters: TicketFilters; onChange: (next: TicketFilters) => void }) {
  const statuses = useStatuses().data ?? [];
  const agents = useAgents().data ?? [];
  const groups = useGroups().data ?? [];
  const companies = useCompanies().data ?? [];
  const categories = useCategories().data ?? [];

  const f = normaliseFilters(filters);
  const names: Record<ListKey, (v: string) => string> = {
    statusIds: (v) => statuses.find((s) => s.id === v)?.name ?? v,
    statusCategories: (v) => CATEGORY_LABELS[v as keyof typeof CATEGORY_LABELS] ?? v,
    priorities: (v) => PRIORITY_LABELS[v as keyof typeof PRIORITY_LABELS] ?? v,
    sources: (v) => SOURCE_LABELS[v as keyof typeof SOURCE_LABELS] ?? v,
    assignees: (v) => (v === 'me' ? 'Me' : v === 'unassigned' ? 'Unassigned' : (agents.find((a) => a.id === v)?.name ?? v)),
    groupIds: (v) => groups.find((g) => g.id === v)?.name ?? v,
    companyIds: (v) => companies.find((c) => c.id === v)?.name ?? v,
    categoryIds: (v) => categories.find((c) => c.id === v)?.name ?? v,
    tags: (v) => `#${v}`,
  };
  const prefix: Record<ListKey, string> = {
    statusIds: 'Status',
    statusCategories: 'Category',
    priorities: 'Priority',
    sources: 'Source',
    assignees: 'Agent',
    groupIds: 'Group',
    companyIds: 'Company',
    categoryIds: 'Type',
    tags: 'Tag',
  };

  const chips: ChipDef[] = [];
  for (const key of Object.keys(names) as ListKey[]) {
    for (const v of (f[key] as string[] | undefined) ?? []) {
      chips.push({
        key: `${key}:${v}`,
        label: `${prefix[key]}: ${names[key](v)}`,
        remove: () => ({ ...f, [key]: (f[key] as string[]).filter((x) => x !== v) }),
      });
    }
  }
  if (f.hierarchy) chips.push({ key: 'hierarchy', label: `Type: ${HIERARCHY_LABELS[f.hierarchy]}`, remove: () => ({ ...f, hierarchy: undefined }) });
  if (f.parentId) chips.push({ key: 'parent', label: 'Children of one ticket', remove: () => ({ ...f, parentId: undefined }) });
  if (f.vipOnly) chips.push({ key: 'vip', label: 'VIP only', remove: () => ({ ...f, vipOnly: undefined }) });
  if (f.sla) chips.push({ key: 'sla', label: `SLA: ${SLA_FILTER_LABELS[f.sla]}`, remove: () => ({ ...f, sla: undefined }) });
  if (f.createdWithin) chips.push({ key: 'created', label: `Created: ${CREATED_LABELS[f.createdWithin]}`, remove: () => ({ ...f, createdWithin: undefined }) });

  if (!chips.length) return null;
  return (
    <ul aria-label="Active filters" className="flex flex-wrap gap-1.5">
      {chips.map((c) => (
        <li key={c.key}>
          <span className="inline-flex items-center gap-1 rounded-md bg-primary-50 py-0.5 pr-1 pl-2 text-[12px] font-semibold text-primary">
            {c.label}
            <button
              type="button"
              aria-label={`Remove filter ${c.label}`}
              onClick={() => onChange(c.remove())}
              className="grid size-5 place-items-center rounded hover:bg-primary-100"
            >
              <X className="size-3" />
            </button>
          </span>
        </li>
      ))}
    </ul>
  );
}
