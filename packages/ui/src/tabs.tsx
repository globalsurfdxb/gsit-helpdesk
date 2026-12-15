'use client';

import { useId, useRef, type KeyboardEvent, type ReactNode } from 'react';
import { CountPill } from './badge';
import { cn } from './cn';

export interface TabItem<K extends string = string> {
  key: K;
  label: ReactNode;
  count?: number;
  icon?: ReactNode;
}

export interface TabsProps<K extends string> {
  items: TabItem<K>[];
  value: K;
  onChange: (key: K) => void;
  /** Accessible name of the tab list */
  label: string;
  /** Prefix for tab/panel ids; panels use `${idBase}-panel-${key}` */
  idBase?: string;
  className?: string;
}

export const tabPanelId = (idBase: string, key: string) => `${idBase}-panel-${key}`;
export const tabId = (idBase: string, key: string) => `${idBase}-tab-${key}`;

/** Segmented tabs (GS HRMS .tabs): soft track, white active tab. Roving tabindex and arrow keys. */
export function Tabs<K extends string>({ items, value, onChange, label, idBase, className }: TabsProps<K>) {
  const auto = useId();
  const base = idBase ?? `t${auto}`;
  const refs = useRef<(HTMLButtonElement | null)[]>([]);

  const onKeyDown = (e: KeyboardEvent, index: number) => {
    const last = items.length - 1;
    const next =
      e.key === 'ArrowRight'
        ? index === last
          ? 0
          : index + 1
        : e.key === 'ArrowLeft'
          ? index === 0
            ? last
            : index - 1
          : e.key === 'Home'
            ? 0
            : e.key === 'End'
              ? last
              : null;
    if (next === null) return;
    e.preventDefault();
    const item = items[next];
    if (!item) return;
    onChange(item.key);
    refs.current[next]?.focus();
  };

  return (
    <div role="tablist" aria-label={label} className={cn('scrollbar-none inline-flex max-w-full gap-1 overflow-x-auto rounded-lg bg-[#eef2fb] p-1', className)}>
      {items.map((item, i) => {
        const selected = item.key === value;
        return (
          <button
            key={item.key}
            ref={(el) => {
              refs.current[i] = el;
            }}
            id={tabId(base, item.key)}
            type="button"
            role="tab"
            aria-selected={selected}
            aria-controls={tabPanelId(base, item.key)}
            tabIndex={selected ? 0 : -1}
            onClick={() => onChange(item.key)}
            onKeyDown={(e) => onKeyDown(e, i)}
            className={cn(
              'inline-flex min-h-8 items-center gap-2 rounded-md px-3.5 text-[13px] font-semibold whitespace-nowrap transition [&_svg]:size-4',
              selected ? 'bg-surface text-heading shadow-[0_1px_3px_rgba(16,24,40,.1)]' : 'text-muted hover:text-heading',
            )}
          >
            {item.icon}
            {item.label}
            {item.count !== undefined && <CountPill active={selected}>{item.count}</CountPill>}
          </button>
        );
      })}
    </div>
  );
}

export function TabPanel({ idBase, tabKey, children, className }: { idBase: string; tabKey: string; children: ReactNode; className?: string }) {
  return (
    <div
      role="tabpanel"
      id={tabPanelId(idBase, tabKey)}
      aria-labelledby={tabId(idBase, tabKey)}
      tabIndex={0}
      className={cn('focus-visible:shadow-none', className)}
    >
      {children}
    </div>
  );
}

/** Toggle chip for quick filters (GS HRMS .chip / .ss-on). */
export function Chip({
  active,
  onClick,
  children,
  count,
  icon,
  className,
}: {
  active: boolean;
  onClick: () => void;
  children: ReactNode;
  count?: number;
  icon?: ReactNode;
  className?: string;
}) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className={cn(
        'inline-flex min-h-8 items-center gap-1.5 rounded-md border px-3 text-[12.5px] font-semibold whitespace-nowrap transition [&_svg]:size-3.5',
        active ? 'border-primary/30 bg-primary-50 text-primary' : 'border-[#dfe5f5] bg-surface text-ink-2 hover:border-field-hover hover:text-heading',
        className,
      )}
    >
      {icon}
      {children}
      {count !== undefined && <CountPill active={active}>{count}</CountPill>}
    </button>
  );
}
