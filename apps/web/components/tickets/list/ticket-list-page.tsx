'use client';

import { queryKeys, type SavedView, type SortField, type TicketSummary } from '@helpdesk/api';
import { Alert, Button, Card, CountPill, Drawer, EmptyState, IconButton, Pagination, SearchInput, Dropdown } from '@helpdesk/ui';
import { ArrowDownWideNarrow, ArrowUpNarrowWide, Bookmark, Download, Inbox, ListFilter, RotateCcw } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { api } from '@/lib/api';
import { useCan } from '@/lib/auth';
import { errorMessage } from '@/lib/errors';
import { useApiMutation, useTicketList } from '@/lib/queries';
import { ActiveFilterChips } from './active-filter-chips';
import { BulkBar } from './bulk-bar';
import { BulkUpdateDialog } from './bulk-update-dialog';
import { ExportDialog, type ExportTarget } from './export-dialog';
import { FilterFields } from './filter-panel';
import { MergeDialog } from './merge-dialog';
import { SaveViewDialog, type SaveViewTarget } from './save-view-dialog';
import { TicketTable } from './ticket-table';
import { countFilters } from './url-state';
import { PAGE_SIZE, useListState } from './use-list-state';
import { useMedia } from './use-media';
import { ViewsMenu } from './views-panel';

const SORT_LABELS: Record<SortField, string> = {
  lastActivityAt: 'Last activity',
  createdAt: 'Created',
  dueAt: 'Due by',
  priority: 'Priority',
  number: 'Ticket number',
};

/** Search box that reports changes after a short pause, and follows outside changes. */
function DebouncedSearch({ value, onChange }: { value: string; onChange: (q: string) => void }) {
  const [text, setText] = useState(value);
  const [synced, setSynced] = useState(value);
  // Adopt a new value from the URL (e.g. after choosing a view) without an effect
  if (value !== synced) {
    setSynced(value);
    setText(value);
  }
  useEffect(() => {
    if (text === value) return;
    const id = window.setTimeout(() => onChange(text), 300);
    return () => window.clearTimeout(id);
  }, [text, value, onChange]);
  return <SearchInput label="Search tickets" placeholder="Search tickets" value={text} onValueChange={setText} className="w-full sm:w-64 xl:w-72" />;
}

export function TicketListPage() {
  const can = useCan();
  const list = useListState();
  const wide = useMedia('(min-width: 1280px)');
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [selection, setSelection] = useState<{ key: string; ids: Set<string> }>({ key: '', ids: new Set() });
  const [saveTarget, setSaveTarget] = useState<SaveViewTarget | null>(null);
  const [exportTarget, setExportTarget] = useState<ExportTarget | null>(null);
  const [mergeTickets, setMergeTickets] = useState<TicketSummary[] | null>(null);
  const [bulkIds, setBulkIds] = useState<string[] | null>(null);

  const ready = !list.viewsLoading;
  const tickets = useTicketList(list.query, ready);
  const items = useMemo(() => tickets.data?.items ?? [], [tickets.data]);

  // Selection belongs to one page of one query; a new query starts empty
  const queryKey = JSON.stringify(list.query);
  const selected = selection.key === queryKey ? selection.ids : new Set<string>();
  const setSelected = (ids: Set<string>) => setSelection({ key: queryKey, ids });
  const selectedIds = items.filter((t) => selected.has(t.id)).map((t) => t.id);
  const clearSelection = () => setSelected(new Set());

  const bulkAllowed = can('tickets.bulk_update') || can('tickets.merge') || can('tickets.export');
  const filterCount = countFilters(list.filters);

  const updateView = useApiMutation(
    (v: SavedView) =>
      api.views.update(v.id, { name: v.name, filters: list.filters, sort: list.sort, order: list.order, visibility: v.visibility, groupIds: v.groupIds }),
    { invalidate: [queryKeys.views], success: (v) => `View “${v.name}” updated`, onSuccess: () => list.resetToView() },
  );

  const openExport = () => setExportTarget({ selectedIds, query: list.query, total: tickets.data?.total });
  const filterPanel = <FilterFields filters={list.filters} onChange={list.setFilters} />;
  const showInlineFilters = wide && filtersOpen;

  return (
    <>
      {/* Short page bar, pinned under the top bar: view switcher, search, sort, filters, export */}
      <div className="-mx-4 -mt-7 mb-4 border-b border-line bg-surface px-4 sm:-mx-6 sm:px-6 lg:sticky lg:top-14 lg:z-20 2xl:-mx-8 2xl:px-8">
        <div className="flex min-h-14 flex-wrap items-center gap-x-3 gap-y-2 py-2.5">
          <ViewsMenu
            views={list.views}
            loading={list.viewsLoading}
            activeView={list.activeView}
            total={tickets.data?.total}
            onSelect={list.selectView}
            onEdit={(v) => setSaveTarget({ view: v, filters: v.filters, sort: v.sort, order: v.order })}
            onUpdateFilters={(v) => updateView.mutate(v)}
            onSaveNew={() => setSaveTarget({ view: null, filters: list.filters, sort: list.sort, order: list.order })}
            onDeleted={(v) => v.id === list.activeView?.id && list.selectView('view_all')}
          />
          {list.dirty && (
            <div className="flex items-center gap-1 border-l border-line-soft pl-3">
              <span className="mr-1 hidden text-[12px] font-medium text-muted md:inline">Unsaved changes</span>
              <Button size="sm" variant="ghost" icon={<RotateCcw />} onClick={list.resetToView}>
                Reset
              </Button>
              {list.activeView?.editable && (
                <Button size="sm" variant="ghost" loading={updateView.isPending} onClick={() => list.activeView && updateView.mutate(list.activeView)}>
                  Update view
                </Button>
              )}
              <Button
                size="sm"
                variant="ghost"
                icon={<Bookmark />}
                onClick={() => setSaveTarget({ view: null, filters: list.filters, sort: list.sort, order: list.order })}
              >
                Save as view
              </Button>
            </div>
          )}

          <div className="flex w-full flex-wrap items-center gap-2 sm:ml-auto sm:w-auto">
            <DebouncedSearch value={list.q} onChange={list.setQ} />
            <div className="flex items-center gap-1">
              <Dropdown<SortField>
                aria-label="Sort by"
                options={(Object.keys(SORT_LABELS) as SortField[]).map((s) => ({ value: s, label: SORT_LABELS[s] }))}
                value={list.sort}
                onChange={(s) => s && list.setSort(s, list.order)}
                className="w-40"
              />
              <IconButton
                variant="secondary"
                label={list.order === 'desc' ? 'Sorted descending, switch to ascending' : 'Sorted ascending, switch to descending'}
                onClick={() => list.setSort(list.sort, list.order === 'desc' ? 'asc' : 'desc')}
              >
                {list.order === 'desc' ? <ArrowDownWideNarrow /> : <ArrowUpNarrowWide />}
              </IconButton>
            </div>
            <Button variant={filtersOpen ? 'primary' : 'secondary'} icon={<ListFilter />} aria-expanded={filtersOpen} onClick={() => setFiltersOpen((o) => !o)}>
              Filters
              {filterCount > 0 && <CountPill active={!filtersOpen}>{filterCount}</CountPill>}
            </Button>
            {can('tickets.export') && (
              <IconButton variant="secondary" label="Export tickets" onClick={openExport} disabled={!tickets.data?.total}>
                <Download />
              </IconButton>
            )}
          </div>
        </div>
      </div>

      <div className={showInlineFilters ? 'grid gap-4 xl:grid-cols-[minmax(0,1fr)_290px] 2xl:grid-cols-[minmax(0,1fr)_310px]' : undefined}>
        <Card className="min-w-0 overflow-clip">
          {filterCount > 0 && (
            <div className="border-b border-line-soft px-3 py-2.5 sm:px-[18px]">
              <ActiveFilterChips filters={list.filters} onChange={list.setFilters} />
            </div>
          )}

          {selectedIds.length > 0 && (
            <BulkBar
              ids={selectedIds}
              onClear={clearSelection}
              onBulkUpdate={() => setBulkIds(selectedIds)}
              onMerge={() => setMergeTickets(items.filter((t) => selected.has(t.id)))}
              onExport={openExport}
            />
          )}

          {tickets.isError ? (
            <div className="p-5">
              <Alert
                tone="danger"
                title="Tickets could not be loaded"
                action={
                  <Button size="sm" onClick={() => tickets.refetch()}>
                    Try again
                  </Button>
                }
              >
                {errorMessage(tickets.error)}
              </Alert>
            </div>
          ) : !tickets.isPending && !items.length ? (
            <EmptyState
              icon={Inbox}
              title={list.q || filterCount ? 'No tickets match' : 'All clear'}
              description={list.q || filterCount ? 'Try removing a filter or changing the search.' : 'There are no tickets in this view right now.'}
              action={filterCount > 0 || list.q ? <Button onClick={list.clearAll}>Clear filters and search</Button> : undefined}
            />
          ) : (
            <>
              <TicketTable
                tickets={items}
                loading={tickets.isPending || tickets.isPlaceholderData}
                selected={selected}
                selectable={bulkAllowed}
                onToggle={(id) => {
                  const next = new Set(selected);
                  if (next.has(id)) next.delete(id);
                  else next.add(id);
                  setSelected(next);
                }}
                onToggleAll={(checked) => setSelected(checked ? new Set(items.map((t) => t.id)) : new Set())}
              />
              {tickets.data && tickets.data.total > PAGE_SIZE && (
                <Pagination
                  page={list.page}
                  pageSize={PAGE_SIZE}
                  total={tickets.data.total}
                  onPageChange={list.setPage}
                  className="border-t border-line-soft"
                />
              )}
            </>
          )}
        </Card>

        {showInlineFilters && (
          <aside aria-label="Filters" className="hidden xl:block">
            <Card className="sticky top-[136px] max-h-[calc(100dvh-152px)] overflow-y-auto">
              <div className="flex items-center justify-between border-b border-line-soft px-5 py-4">
                <h2 className="text-[15.5px] font-extrabold text-heading">Filters</h2>
                <Button size="sm" variant="ghost" onClick={() => setFiltersOpen(false)}>
                  Hide
                </Button>
              </div>
              <div className="px-5 py-4">{filterPanel}</div>
            </Card>
          </aside>
        )}
      </div>

      <Drawer open={filtersOpen && !wide} onClose={() => setFiltersOpen(false)} title="Filters" description="Changes apply to the list straight away.">
        {filterPanel}
      </Drawer>

      <SaveViewDialog
        target={saveTarget}
        onClose={() => setSaveTarget(null)}
        onSaved={(v) => {
          setSaveTarget(null);
          // A newly saved view becomes the active one
          if (v.id !== list.activeView?.id) list.selectView(v.id);
        }}
      />
      <ExportDialog target={exportTarget} onClose={() => setExportTarget(null)} />
      <MergeDialog tickets={mergeTickets} onClose={() => setMergeTickets(null)} onMerged={() => setMergeTickets(null)} />
      <BulkUpdateDialog
        ids={bulkIds}
        onClose={() => setBulkIds(null)}
        onDone={() => {
          setBulkIds(null);
          clearSelection();
        }}
      />
    </>
  );
}
