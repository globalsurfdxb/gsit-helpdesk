'use client';

import type { Ticket } from '@helpdesk/api';
import { cn } from '@helpdesk/ui';
import { CornerLeftUp, PanelRightClose, PanelRightOpen } from 'lucide-react';
import Link from 'next/link';
import { useRef, useState, type ComponentType, type CSSProperties, type KeyboardEvent, type PointerEvent, type ReactNode } from 'react';
import { useFitToViewport } from '@/lib/use-fit-to-viewport';
import { usePersistentState } from '@/lib/use-persistent-state';
import { ArrangeSections, DEFAULT_ORDER, isOrder, SECTIONS, useSectionDrag, type SectionKey } from './aside-sections';
import { PropertiesCard } from './properties-card';
import { ContactCard, SlaCard } from './side-cards';
import { TimeCard } from './time-card';

const MIN_WIDTH = 300;
const MAX_WIDTH = 560;
const DEFAULT_WIDTH = 380;
const clamp = (w: number) => Math.min(MAX_WIDTH, Math.max(MIN_WIDTH, Math.round(w)));
const isWidth = (v: unknown): v is number => typeof v === 'number' && v >= MIN_WIDTH && v <= MAX_WIDTH;
const isBool = (v: unknown): v is boolean => typeof v === 'boolean';

const sectionId = (key: string) => `ticket-aside-${key}`;

const CARDS: Record<SectionKey, (ticket: Ticket) => ReactNode> = {
  time: (t) => <TimeCard ticket={t} />,
  properties: (t) => <PropertiesCard ticket={t} />,
  contact: (t) => <ContactCard ticket={t} />,
  sla: (t) => <SlaCard ticket={t} />,
};

/**
 * Ticket details column. From xl it is a fixed, independently scrolling panel that the agent can resize
 * (drag or arrow keys on the handle) or collapse to an icon strip; both choices are remembered.
 * Below xl the cards simply stack under the conversation.
 */
/** Matches Tailwind's xl breakpoint, where the panel sits beside the conversation */
const XL = '(min-width: 1280px)';
/** Same as the wrapper's xl:top-[72px] */
const STICKY_TOP = 72;
/** Where the section list starts once the panel is pinned: sticky top plus the title row above it */
const pinnedTop = (el: HTMLElement) => STICKY_TOP + el.offsetTop;
const asideLayout = (el: HTMLElement) => el.closest<HTMLElement>('[data-aside-layout]');

export function TicketAside({ ticket, children }: { ticket: Ticket; children: ReactNode }) {
  const [savedWidth, setSavedWidth] = usePersistentState('helpdesk.ticketAside.width', DEFAULT_WIDTH, isWidth);
  const [collapsed, setCollapsed] = usePersistentState('helpdesk.ticketAside.collapsed', false, isBool);
  const [order, setOrder] = usePersistentState<SectionKey[]>('helpdesk.ticketAside.order', DEFAULT_ORDER, isOrder);
  const railDrag = useSectionDrag(order, setOrder);
  const [dragWidth, setDragWidth] = useState<number | null>(null);
  const drag = useRef<{ x: number; width: number } | null>(null);
  const scroller = useRef<HTMLDivElement>(null);
  // The section list always ends 16px above the screen bottom, pinned or not, so its last
  // section is reachable without scrolling the conversation side
  useFitToViewport(scroller, { minTop: pinnedTop, layout: asideLayout, media: XL });
  const width = dragWidth ?? savedWidth;

  const openAt = (key: string) => {
    setCollapsed(false);
    // Wait for the cards to render, then scroll only the panel (not the page) to the chosen card
    requestAnimationFrame(() => {
      const card = document.getElementById(sectionId(key));
      const panel = scroller.current;
      if (card && panel)
        panel.scrollTo({
          top: card.offsetTop - panel.offsetTop,
          behavior: 'smooth',
        });
    });
  };

  const onPointerDown = (e: PointerEvent<HTMLDivElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = { x: e.clientX, width };
  };
  const onPointerMove = (e: PointerEvent<HTMLDivElement>) => {
    if (drag.current) setDragWidth(clamp(drag.current.width + drag.current.x - e.clientX));
  };
  const onPointerUp = () => {
    if (dragWidth !== null) setSavedWidth(dragWidth);
    drag.current = null;
    setDragWidth(null);
  };
  const onHandleKey = (e: KeyboardEvent<HTMLDivElement>) => {
    const step = e.shiftKey ? 64 : 16;
    if (e.key === 'ArrowLeft') setSavedWidth(clamp(width + step));
    else if (e.key === 'ArrowRight') setSavedWidth(clamp(width - step));
    else if (e.key === 'Home') setSavedWidth(MAX_WIDTH);
    else if (e.key === 'End') setSavedWidth(MIN_WIDTH);
    else return;
    e.preventDefault();
  };

  return (
    <div
      data-aside-layout
      className="mt-6 grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_var(--aside-w)]"
      style={{ '--aside-w': collapsed ? '56px' : `${width}px` } as CSSProperties}
    >
      <div className="min-w-0">{children}</div>

      <div className="relative min-w-0 xl:sticky xl:top-[72px]">
        {!collapsed && (
          <div
            role="separator"
            aria-orientation="vertical"
            aria-label="Resize ticket details"
            aria-valuemin={MIN_WIDTH}
            aria-valuemax={MAX_WIDTH}
            aria-valuenow={width}
            tabIndex={0}
            title="Drag to resize. Double-click to reset."
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={onPointerUp}
            onPointerCancel={onPointerUp}
            onDoubleClick={() => setSavedWidth(DEFAULT_WIDTH)}
            onKeyDown={onHandleKey}
            className={cn(
              'group absolute inset-y-0 -left-[17px] z-10 hidden w-2.5 cursor-col-resize touch-none justify-center outline-none xl:flex',
              dragWidth !== null && 'select-none',
            )}
          >
            <span
              className={cn(
                'h-full w-0.5 rounded bg-transparent transition-colors group-hover:bg-primary-100 group-focus-visible:bg-primary',
                dragWidth !== null && 'bg-primary',
              )}
            />
          </div>
        )}

        {/* Collapsed (xl only): a slim strip of section shortcuts */}
        {collapsed && (
          <nav aria-label="Ticket details" className="hidden flex-col items-center gap-1 rounded-lg border border-line bg-surface py-2 shadow-card xl:flex">
            <RailButton label="Expand ticket details" icon={PanelRightOpen} onClick={() => setCollapsed(false)} />
            <span aria-hidden className="my-1 h-px w-6 bg-line" />
            {/* Drag the icons to reorder the sections */}
            {order.map((key) => (
              <div key={key} {...railDrag.itemProps(key)} className={cn('rounded-md', railDrag.dragging === key && 'bg-primary-50 opacity-70')}>
                <RailButton label={SECTIONS[key].label} icon={SECTIONS[key].icon} onClick={() => openAt(key)} />
              </div>
            ))}
            <span aria-hidden className="my-1 h-px w-6 bg-line" />
            <ArrangeSections order={order} onChange={setOrder} side="left" />
          </nav>
        )}

        <aside aria-label="Ticket details" className={cn(collapsed && 'xl:hidden')}>
          <div className="mb-2 hidden items-center justify-between xl:flex">
            <p className="text-[11.5px] font-bold tracking-[0.06em] text-label uppercase">Details</p>
            <div className="flex items-center gap-0.5">
              <ArrangeSections order={order} onChange={setOrder} />
              <button
                type="button"
                onClick={() => setCollapsed(true)}
                aria-label="Collapse ticket details"
                title="Collapse"
                className="grid size-7 place-items-center rounded-md text-muted transition hover:bg-primary-50 hover:text-primary"
              >
                <PanelRightClose className="size-4" />
              </button>
            </div>
          </div>
          <div
            ref={scroller}
            className="grid grid-cols-1 items-start gap-4 md:grid-cols-2 xl:-mr-2 xl:max-h-[calc(100dvh-var(--fit-offset,156px))] xl:grid-cols-1 xl:overflow-y-auto xl:overscroll-contain xl:pr-2 xl:pb-2"
          >
            {ticket.parent && (
              <Link
                href={`/tickets/${ticket.parent.id}`}
                className="group flex items-center gap-3 rounded-lg border border-line bg-surface px-4 py-3 shadow-card transition hover:border-primary-100 hover:bg-primary-50"
              >
                <span className="grid size-8 shrink-0 place-items-center rounded-md bg-primary-50 text-primary group-hover:bg-white">
                  <CornerLeftUp aria-hidden className="size-4" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-[11px] font-bold tracking-[0.06em] text-label uppercase">Parent ticket</span>
                  <span className="block truncate text-[13px] font-semibold text-heading group-hover:text-primary">
                    <span className="mr-1.5 text-primary tabular-nums">{ticket.parent.displayId}</span>
                    {ticket.parent.subject}
                  </span>
                </span>
              </Link>
            )}
            {order.map((key) => (
              <div key={key} id={sectionId(key)} className="scroll-mt-1">
                {CARDS[key](ticket)}
              </div>
            ))}
          </div>
        </aside>
      </div>
    </div>
  );
}

function RailButton({ label, icon: Icon, onClick }: { label: string; icon: ComponentType<{ className?: string }>; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      title={label}
      className="grid size-9 place-items-center rounded-md text-muted transition hover:bg-primary-50 hover:text-primary"
    >
      <Icon className="size-[18px]" />
    </button>
  );
}
