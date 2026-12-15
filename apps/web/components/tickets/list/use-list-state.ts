'use client';

import type { SavedView, SortField, TicketFilters, TicketListQuery } from '@helpdesk/api';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useCallback, useMemo } from 'react';
import { useViews } from '@/lib/queries';
import { normaliseFilters, parseListState, sameFilters, toSearchString, type ListUrlState } from './url-state';

export const PAGE_SIZE = 25;
const DEFAULT_VIEW = 'view_all';

/** URL-backed state of the ticket list, resolved against the saved views. */
export function useListState() {
  const params = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const viewsQuery = useViews();
  const views = useMemo(() => viewsQuery.data ?? [], [viewsQuery.data]);

  const state = useMemo(() => parseListState(new URLSearchParams(params.toString())), [params]);

  const activeView: SavedView | null = useMemo(() => {
    if (!views.length) return null;
    return views.find((v) => v.id === state.viewId) ?? views.find((v) => v.id === DEFAULT_VIEW) ?? views[0] ?? null;
  }, [views, state.viewId]);

  const filters: TicketFilters = useMemo(() => state.filters ?? normaliseFilters(activeView?.filters ?? {}), [state.filters, activeView]);
  const sort: SortField = state.sort ?? activeView?.sort ?? 'lastActivityAt';
  const order = state.order ?? activeView?.order ?? 'desc';

  /** Filters or sort differ from the active saved view */
  const dirty = activeView ? !sameFilters(filters, activeView.filters) || sort !== activeView.sort || order !== activeView.order : false;

  const query: TicketListQuery = useMemo(
    () => ({ ...filters, q: state.q.trim() || undefined, sort, order, page: state.page, pageSize: PAGE_SIZE }),
    [filters, state.q, sort, order, state.page],
  );

  const write = useCallback(
    (next: ListUrlState) => {
      const qs = toSearchString(next);
      router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
    },
    [router, pathname],
  );

  const base: ListUrlState = useMemo(() => ({ ...state, viewId: activeView?.id ?? state.viewId }), [state, activeView]);

  return {
    views,
    viewsLoading: viewsQuery.isPending,
    activeView,
    filters,
    q: state.q,
    sort,
    order,
    page: state.page,
    query,
    dirty,
    selectView: (viewId: string) => write({ viewId, filters: null, q: state.q, sort: null, order: null, page: 1 }),
    setFilters: (next: TicketFilters) => write({ ...base, filters: normaliseFilters(next), page: 1 }),
    /** Applies a view, or explicit filters on top of a view (quick stats) */
    applyPreset: (viewId: string, presetFilters?: TicketFilters) =>
      write({ viewId, filters: presetFilters ? normaliseFilters(presetFilters) : null, q: state.q, sort: null, order: null, page: 1 }),
    clearAll: () => write({ ...base, filters: {}, q: '', page: 1 }),
    setQ: (q: string) => write({ ...base, q, page: 1 }),
    setSort: (nextSort: SortField, nextOrder: 'asc' | 'desc') => write({ ...base, filters: state.filters, sort: nextSort, order: nextOrder, page: 1 }),
    setPage: (page: number) => write({ ...base, page }),
    /** Back to the saved view's own filters and sort */
    resetToView: () => write({ ...base, filters: null, sort: null, order: null, page: 1 }),
  };
}

export type ListState = ReturnType<typeof useListState>;
