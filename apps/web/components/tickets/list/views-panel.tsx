'use client';

import { queryKeys, type SavedView } from '@helpdesk/api';
import { cn, ConfirmDialog, Menu, Skeleton, useDismiss } from '@helpdesk/ui';
import { Bookmark, Check, ChevronDown, Globe, Lock, MoreHorizontal, Pencil, RefreshCw, Search, Trash2, Users } from 'lucide-react';
import { useCallback, useEffect, useId, useRef, useState, type CSSProperties, type KeyboardEvent } from 'react';
import { api } from '@/lib/api';
import { useMe } from '@/lib/auth';
import { useApiMutation, useTicketList } from '@/lib/queries';

const VISIBILITY_ICON = { private: Lock, groups: Users, everyone: Globe } as const;
const VISIBILITY_LABEL = { private: 'Only you', groups: 'Shared with groups', everyone: 'Shared with everyone' } as const;
const PANEL_WIDTH = 340;

/** Live number of tickets in a view (one lightweight request per view). */
function ViewCount({ view, active }: { view: SavedView; active: boolean }) {
  const { data } = useTicketList({ ...view.filters, page: 1, pageSize: 1 });
  if (data === undefined) return <span className="w-6" />;
  const alert = view.filters.sla === 'breached' && data.total > 0;
  return (
    <span
      aria-label={`${data.total} tickets`}
      className={cn(
        'min-w-6 rounded px-1.5 text-center text-[11px] leading-5 font-bold tabular-nums',
        alert ? 'bg-danger-50 text-danger' : active ? 'bg-primary text-white' : 'bg-[#eef2fb] text-muted',
      )}
    >
      {data.total}
    </span>
  );
}

function groupViews(views: SavedView[], meId: string) {
  return [
    { key: 'system', title: 'Default views', items: views.filter((v) => v.system) },
    { key: 'mine', title: 'My views', items: views.filter((v) => !v.system && v.owner?.id === meId) },
    { key: 'shared', title: 'Shared with me', items: views.filter((v) => !v.system && v.owner?.id !== meId) },
  ].filter((g) => g.items.length);
}

interface ViewsMenuProps {
  views: SavedView[];
  loading: boolean;
  activeView: SavedView | null;
  /** Shown next to the title: total tickets for the current filters */
  total?: number;
  onSelect: (id: string) => void;
  onEdit: (view: SavedView) => void;
  /** Saves the current filters and sort into the view */
  onUpdateFilters: (view: SavedView) => void;
  /** Saves the current filters and sort as a new view */
  onSaveNew: () => void;
  /** Called after the active view was deleted */
  onDeleted: (view: SavedView) => void;
}

/**
 * The page title doubles as the view switcher (Freshservice ticket views): click the title to see
 * every saved view with live counts, search them, and rename, share or delete your own.
 */
export function ViewsMenu({ views, loading, activeView, total, onSelect, onEdit, onUpdateFilters, onSaveNew, onDeleted }: ViewsMenuProps) {
  const me = useMe();
  const listId = useId();
  const [open, setOpen] = useState(false);
  const [text, setText] = useState('');
  const [position, setPosition] = useState<CSSProperties>({});
  const [deleting, setDeleting] = useState<SavedView | null>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);

  const remove = useApiMutation((v: SavedView) => api.views.remove(v.id), {
    invalidate: [queryKeys.views],
    success: 'View deleted',
    onSuccess: (_r, v) => {
      setDeleting(null);
      onDeleted(v);
    },
  });

  const close = useCallback((focusTrigger = true) => {
    setOpen(false);
    setText('');
    if (focusTrigger) triggerRef.current?.focus();
  }, []);
  useDismiss(open, [wrapRef], () => close(false));

  const place = useCallback(() => {
    const rect = triggerRef.current?.getBoundingClientRect();
    if (!rect) return;
    const left = Math.min(Math.max(8, rect.left - 6), window.innerWidth - PANEL_WIDTH - 8);
    setPosition({ left, top: rect.bottom + 8, maxHeight: window.innerHeight - rect.bottom - 24 });
  }, []);

  useEffect(() => {
    if (!open) return;
    window.addEventListener('scroll', place, true);
    window.addEventListener('resize', place);
    return () => {
      window.removeEventListener('scroll', place, true);
      window.removeEventListener('resize', place);
    };
  }, [open, place]);

  const openPanel = () => {
    place();
    setOpen(true);
    requestAnimationFrame(() => searchRef.current?.focus());
  };

  const pick = (id: string) => {
    close();
    if (id !== activeView?.id) onSelect(id);
  };

  /** Arrow keys move between view rows; the search box hands off to the first row */
  const rows = () => Array.from(listRef.current?.querySelectorAll<HTMLButtonElement>('[data-view-row]') ?? []);
  const onListKey = (e: KeyboardEvent<HTMLElement>) => {
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
    e.preventDefault();
    const all = rows();
    if (!all.length) return;
    const i = all.indexOf(document.activeElement as HTMLButtonElement);
    const next = e.key === 'ArrowDown' ? (i + 1) % all.length : i <= 0 ? all.length - 1 : i - 1;
    all[next]?.focus();
  };

  const q = text.trim().toLowerCase();
  const groups = groupViews(
    views.filter((v) => !q || v.name.toLowerCase().includes(q)),
    me.id,
  );

  return (
    <div ref={wrapRef} className="flex max-w-full min-w-0 shrink-0 items-center gap-2">
      <h1 className="-ml-1.5 min-w-0">
        <button
          ref={triggerRef}
          type="button"
          onClick={() => (open ? close() : openPanel())}
          onKeyDown={(e) => {
            if (e.key === 'ArrowDown') {
              e.preventDefault();
              openPanel();
            }
          }}
          aria-haspopup="dialog"
          aria-expanded={open}
          aria-controls={open ? listId : undefined}
          title="Switch view"
          className={cn(
            'flex max-w-full min-w-0 items-center gap-1.5 rounded-md px-1.5 py-1 text-[17px] leading-tight font-extrabold tracking-[-0.01em] text-heading transition hover:bg-[#eef2fb]',
            open && 'bg-[#eef2fb]',
          )}
        >
          {loading || !activeView ? <Skeleton className="h-5 w-32" /> : <span className="truncate">{activeView.name}</span>}
          <ChevronDown aria-hidden className={cn('size-4 shrink-0 text-muted transition', open && 'rotate-180')} />
        </button>
      </h1>
      {total !== undefined && (
        <span aria-label={`${total} tickets`} className="shrink-0 rounded bg-[#eef2fb] px-1.5 text-[12px] leading-5 font-bold text-muted tabular-nums">
          {total}
        </span>
      )}

      {open && (
        <div
          id={listId}
          role="dialog"
          aria-label="Ticket views"
          style={{ ...position, width: PANEL_WIDTH }}
          className="fixed z-[70] flex animate-pop-in flex-col overflow-hidden rounded-lg border border-line bg-surface shadow-pop"
        >
          <div className="flex shrink-0 items-center gap-2 border-b border-line-soft px-3">
            <Search aria-hidden className="size-4 shrink-0 text-faint" />
            <input
              ref={searchRef}
              value={text}
              onChange={(e) => setText(e.target.value)}
              onKeyDown={onListKey}
              placeholder="Find a view"
              aria-label="Find a view"
              className="h-10 min-w-0 flex-1 bg-transparent text-[13px] outline-none placeholder:text-faint focus:shadow-none"
            />
          </div>
          <div ref={listRef} onKeyDown={onListKey} className="min-h-0 flex-1 overflow-y-auto p-1.5">
            {groups.length === 0 && <p className="px-2.5 py-3 text-[12.5px] text-muted">No views match “{text}”</p>}
            {groups.map((group) => (
              <div key={group.key} className="mb-1 last:mb-0">
                <p className="px-2.5 pt-2 pb-1 text-[10.5px] font-bold tracking-[0.06em] text-label uppercase">{group.title}</p>
                <ul>
                  {group.items.map((v) => {
                    const Icon = VISIBILITY_ICON[v.visibility];
                    const active = v.id === activeView?.id;
                    return (
                      <li key={v.id} className="group/row flex items-center gap-0.5">
                        <button
                          type="button"
                          data-view-row
                          onClick={() => pick(v.id)}
                          aria-current={active ? 'true' : undefined}
                          className={cn(
                            'flex min-h-9 min-w-0 flex-1 items-center gap-2 rounded-md px-2.5 text-left text-[13px] transition outline-none focus-visible:bg-[#eef2fb]',
                            active ? 'bg-primary-soft font-semibold text-primary' : 'text-ink-2 hover:bg-[#eef2fb] hover:text-primary',
                          )}
                        >
                          <Check aria-hidden className={cn('size-3.5 shrink-0', active ? 'text-primary' : 'invisible')} />
                          <span className="min-w-0 flex-1 truncate">{v.name}</span>
                          {!v.system && <Icon aria-label={VISIBILITY_LABEL[v.visibility]} className="size-3.5 shrink-0 text-faint" />}
                          <ViewCount view={v} active={active} />
                        </button>
                        {v.editable ? (
                          <Menu
                            className="shrink-0"
                            width={230}
                            items={[
                              { key: 'edit', label: 'Rename or share', icon: <Pencil />, onSelect: () => (close(false), onEdit(v)) },
                              {
                                key: 'update',
                                label: 'Save current filters here',
                                icon: <RefreshCw />,
                                disabled: !active,
                                description: active ? undefined : 'Open the view first',
                                onSelect: () => (close(false), onUpdateFilters(v)),
                              },
                              'separator',
                              { key: 'delete', label: 'Delete view', icon: <Trash2 />, danger: true, onSelect: () => (close(false), setDeleting(v)) },
                            ]}
                            trigger={(props) => (
                              <button
                                type="button"
                                {...props}
                                aria-label={`Actions for view ${v.name}`}
                                className="grid size-8 place-items-center rounded-md text-faint hover:bg-[#eef2fb] hover:text-primary"
                              >
                                <MoreHorizontal className="size-4" />
                              </button>
                            )}
                          />
                        ) : (
                          <span aria-hidden className="w-8 shrink-0" />
                        )}
                      </li>
                    );
                  })}
                </ul>
              </div>
            ))}
          </div>
          <div className="shrink-0 border-t border-line-soft p-1.5">
            <button
              type="button"
              onClick={() => {
                close(false);
                onSaveNew();
              }}
              className="flex min-h-9 w-full items-center gap-2 rounded-md px-2.5 text-left text-[13px] font-semibold text-primary hover:bg-primary-soft"
            >
              <Bookmark aria-hidden className="size-3.5" />
              Save current filters as a new view
            </button>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={!!deleting}
        title={`Delete “${deleting?.name}”?`}
        description={deleting && deleting.visibility !== 'private' ? 'Other agents using this shared view will lose it too.' : 'The tickets are not affected.'}
        confirmLabel="Delete view"
        busy={remove.isPending}
        onCancel={() => setDeleting(null)}
        onConfirm={() => deleting && remove.mutate(deleting)}
      />
    </div>
  );
}
