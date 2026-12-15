'use client';

import { cn, useDismiss } from '@helpdesk/ui';
import { AlarmClock, ArrowDown, ArrowUp, ArrowUpDown, GripVertical, RotateCcw, SlidersHorizontal, Timer, UserRound } from 'lucide-react';
import { useRef, useState, type ComponentType, type DragEvent } from 'react';

export const SECTION_KEYS = ['time', 'properties', 'contact', 'sla'] as const;
export type SectionKey = (typeof SECTION_KEYS)[number];

export const SECTIONS: Record<SectionKey, { label: string; icon: ComponentType<{ className?: string }> }> = {
  time: { label: 'Time tracking', icon: Timer },
  properties: { label: 'Properties', icon: SlidersHorizontal },
  contact: { label: 'Contact', icon: UserRound },
  sla: { label: 'SLA', icon: AlarmClock },
};

// Time tracking first by default: agents start and stop the timer most often while working a ticket
export const DEFAULT_ORDER: SectionKey[] = ['time', 'properties', 'contact', 'sla'];

/** A saved order is used only if it lists every section exactly once (sections added later fall back to the default). */
export const isOrder = (v: unknown): v is SectionKey[] => Array.isArray(v) && v.length === SECTION_KEYS.length && SECTION_KEYS.every((k) => v.includes(k));

export const sameOrder = (a: SectionKey[], b: SectionKey[]) => a.join() === b.join();

/** Moves `key` to the position of `target` (drag and drop) or by `delta` places (buttons). */
export function moveSection(order: SectionKey[], key: SectionKey, to: SectionKey | number): SectionKey[] {
  const from = order.indexOf(key);
  const index = typeof to === 'number' ? from + to : order.indexOf(to);
  if (from < 0 || index < 0 || index >= order.length || index === from) return order;
  const next = order.filter((k) => k !== key);
  next.splice(index, 0, key);
  return next;
}

/**
 * Drag-to-reorder for a list of sections: returns props for each draggable item. The list updates
 * live while dragging, so the drop position is always visible.
 */
export function useSectionDrag(order: SectionKey[], onChange: (next: SectionKey[]) => void) {
  const [dragging, setDragging] = useState<SectionKey | null>(null);
  return {
    dragging,
    itemProps: (key: SectionKey) => ({
      draggable: true,
      onDragStart: (e: DragEvent) => {
        e.dataTransfer.effectAllowed = 'move';
        e.dataTransfer.setData('text/plain', key);
        setDragging(key);
      },
      onDragOver: (e: DragEvent) => {
        if (!dragging) return;
        e.preventDefault();
        if (dragging !== key) onChange(moveSection(order, dragging, key));
      },
      onDrop: (e: DragEvent) => e.preventDefault(),
      onDragEnd: () => setDragging(null),
    }),
  };
}

/**
 * "Arrange sections" popover: drag the rows, or use the arrow buttons (keyboard and touch), to set
 * the order of the ticket details panel. The choice is remembered in this browser.
 */
export function ArrangeSections({
  order,
  onChange,
  side = 'below',
}: {
  order: SectionKey[];
  onChange: (next: SectionKey[]) => void;
  /** below: under the button (panel header); left: beside it (collapsed strip) */
  side?: 'below' | 'left';
}) {
  const [open, setOpen] = useState(false);
  const [announcement, setAnnouncement] = useState('');
  const wrapRef = useRef<HTMLDivElement>(null);
  const { dragging, itemProps } = useSectionDrag(order, onChange);
  useDismiss(open, [wrapRef], () => setOpen(false));

  const move = (key: SectionKey, delta: number) => {
    const next = moveSection(order, key, delta);
    onChange(next);
    setAnnouncement(`${SECTIONS[key].label} moved to position ${next.indexOf(key) + 1} of ${next.length}`);
  };

  return (
    <div ref={wrapRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        aria-haspopup="dialog"
        aria-label="Arrange sections"
        title="Arrange sections"
        className={cn(
          'grid size-7 place-items-center rounded-md text-muted transition hover:bg-primary-50 hover:text-primary',
          side === 'left' && 'size-9',
          open && 'bg-primary-50 text-primary',
        )}
      >
        <ArrowUpDown className={side === 'left' ? 'size-[18px]' : 'size-4'} />
      </button>
      {open && (
        <div
          role="dialog"
          aria-label="Arrange sections"
          className={cn(
            'absolute z-30 w-64 animate-pop-in rounded-lg border border-line bg-surface p-1.5 shadow-pop',
            side === 'below' ? 'top-full right-0 mt-1.5' : 'top-0 right-full mr-2',
          )}
        >
          <p className="px-2 pt-1.5 pb-1 text-[11px] font-bold tracking-[0.06em] text-label uppercase">Section order</p>
          <ol>
            {order.map((key, i) => {
              const { label, icon: Icon } = SECTIONS[key];
              return (
                <li
                  key={key}
                  {...itemProps(key)}
                  className={cn(
                    'flex cursor-grab items-center gap-2 rounded-md py-1 pr-1 pl-1.5 text-[13px] text-ink-2 transition hover:bg-hover active:cursor-grabbing',
                    dragging === key && 'bg-primary-50 text-primary opacity-80',
                  )}
                >
                  <GripVertical aria-hidden className="size-4 shrink-0 text-faint" />
                  <Icon aria-hidden className="size-4 shrink-0 text-muted" />
                  <span className="min-w-0 flex-1 truncate font-medium">{label}</span>
                  <button
                    type="button"
                    onClick={() => move(key, -1)}
                    disabled={i === 0}
                    aria-label={`Move ${label} up`}
                    className="grid size-7 place-items-center rounded-md text-muted hover:bg-primary-50 hover:text-primary disabled:pointer-events-none disabled:opacity-30"
                  >
                    <ArrowUp className="size-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => move(key, 1)}
                    disabled={i === order.length - 1}
                    aria-label={`Move ${label} down`}
                    className="grid size-7 place-items-center rounded-md text-muted hover:bg-primary-50 hover:text-primary disabled:pointer-events-none disabled:opacity-30"
                  >
                    <ArrowDown className="size-3.5" />
                  </button>
                </li>
              );
            })}
          </ol>
          <div className="mt-1 flex items-center justify-between gap-2 border-t border-line-soft px-2 pt-2 pb-1">
            <span className="text-[11.5px] text-muted">Drag or use the arrows</span>
            <button
              type="button"
              onClick={() => {
                onChange(DEFAULT_ORDER);
                setAnnouncement('Sections reset to the default order');
              }}
              disabled={sameOrder(order, DEFAULT_ORDER)}
              className="inline-flex items-center gap-1 rounded px-1.5 py-1 text-[12px] font-semibold text-primary hover:bg-primary-50 disabled:pointer-events-none disabled:text-faint"
            >
              <RotateCcw aria-hidden className="size-3" />
              Reset
            </button>
          </div>
        </div>
      )}
      <span aria-live="polite" className="sr-only">
        {announcement}
      </span>
    </div>
  );
}
