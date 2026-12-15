/**
 * Ticket list state in the URL, so a filtered list can be bookmarked, shared and survives reloads.
 *
 *   ?view=view_open            the saved view whose filters apply
 *   &f=1&statusIds=a,b&…       explicit filters (f=1 marks them explicit, even when empty)
 *   &q=printer&sort=dueAt&order=asc&page=2
 */
import { SORT_FIELDS, ticketFiltersSchema, type SortField, type TicketFilters } from '@helpdesk/api';

export interface ListUrlState {
  viewId: string | null;
  /** null = use the saved view's filters */
  filters: TicketFilters | null;
  q: string;
  sort: SortField | null;
  order: 'asc' | 'desc' | null;
  page: number;
}

const LIST_KEYS = ['statusIds', 'statusCategories', 'priorities', 'sources', 'assignees', 'groupIds', 'companyIds', 'categoryIds', 'tags'] as const;
type ListKey = (typeof LIST_KEYS)[number];
const FILTER_PARAMS: readonly string[] = [...LIST_KEYS, 'vipOnly', 'sla', 'createdWithin', 'hierarchy', 'parentId'];

/** Drops empty values and sorts lists, so two filter sets compare by meaning. */
export function normaliseFilters(filters: TicketFilters): TicketFilters {
  const out: TicketFilters = {};
  for (const key of LIST_KEYS) {
    const list = filters[key];
    if (list?.length) (out as Record<ListKey, string[]>)[key] = [...new Set(list as string[])].sort();
  }
  if (filters.vipOnly) out.vipOnly = true;
  if (filters.sla) out.sla = filters.sla;
  if (filters.createdWithin) out.createdWithin = filters.createdWithin;
  if (filters.hierarchy) out.hierarchy = filters.hierarchy;
  if (filters.parentId) out.parentId = filters.parentId;
  return out;
}

/** Same filters, ignoring the search text. */
export function sameFilters(a: TicketFilters, b: TicketFilters) {
  return JSON.stringify(normaliseFilters(a)) === JSON.stringify(normaliseFilters(b));
}

/** Number of active filter fields (search excluded). */
export function countFilters(filters: TicketFilters) {
  return Object.keys(normaliseFilters(filters)).length;
}

/** Filters from the URL; invalid values are dropped rather than breaking the page. */
function parseFilters(params: URLSearchParams): TicketFilters {
  const raw: Record<string, unknown> = {};
  for (const key of LIST_KEYS) {
    const value = params.get(key);
    if (value)
      raw[key] = value
        .split(',')
        .map((v) => v.trim())
        .filter(Boolean);
  }
  if (params.get('vipOnly') === 'true') raw.vipOnly = true;
  const sla = params.get('sla');
  if (sla) raw.sla = sla;
  const created = params.get('createdWithin');
  if (created) raw.createdWithin = created;
  const hierarchy = params.get('hierarchy');
  if (hierarchy) raw.hierarchy = hierarchy;
  const parentId = params.get('parentId');
  if (parentId) raw.parentId = parentId;

  const first = ticketFiltersSchema.safeParse(raw);
  if (first.success) return normaliseFilters(first.data);
  for (const issue of first.error.issues) delete raw[String(issue.path[0])];
  const second = ticketFiltersSchema.safeParse(raw);
  return second.success ? normaliseFilters(second.data) : {};
}

export function parseListState(params: URLSearchParams): ListUrlState {
  const sort = params.get('sort');
  const order = params.get('order');
  const page = Number(params.get('page'));
  return {
    viewId: params.get('view'),
    // f=1 marks explicit filters; a plain link such as /tickets?companyIds=x counts as explicit too
    filters: params.get('f') === '1' || FILTER_PARAMS.some((k) => params.has(k)) ? parseFilters(params) : null,
    q: params.get('q') ?? '',
    sort: SORT_FIELDS.includes(sort as SortField) ? (sort as SortField) : null,
    order: order === 'asc' || order === 'desc' ? order : null,
    page: Number.isInteger(page) && page > 1 ? page : 1,
  };
}

export function toSearchString(state: ListUrlState): string {
  const params = new URLSearchParams();
  if (state.viewId) params.set('view', state.viewId);
  if (state.filters) {
    params.set('f', '1');
    const f = normaliseFilters(state.filters);
    for (const key of LIST_KEYS) {
      const list = f[key];
      if (list?.length) params.set(key, list.join(','));
    }
    if (f.vipOnly) params.set('vipOnly', 'true');
    if (f.sla) params.set('sla', f.sla);
    if (f.createdWithin) params.set('createdWithin', f.createdWithin);
    if (f.hierarchy) params.set('hierarchy', f.hierarchy);
    if (f.parentId) params.set('parentId', f.parentId);
  }
  if (state.q.trim()) params.set('q', state.q.trim());
  if (state.sort) params.set('sort', state.sort);
  if (state.order) params.set('order', state.order);
  if (state.page > 1) params.set('page', String(state.page));
  return params.toString();
}
