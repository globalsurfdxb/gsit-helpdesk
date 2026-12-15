'use client';

import { Check, Search } from 'lucide-react';
import { useCallback, useEffect, useId, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent, type ReactNode } from 'react';
import { cn } from './cn';
import type { ComboOption } from './combobox';
import { useDismiss } from './use-dismiss';

export interface PickerOption extends ComboOption {
  /** Section heading the option is listed under, e.g. "In Network" */
  group?: string;
}

export interface PickerTriggerProps {
  ref: (el: HTMLButtonElement | null) => void;
  onClick: () => void;
  onKeyDown: (e: KeyboardEvent<HTMLButtonElement>) => void;
  'aria-haspopup': 'listbox';
  'aria-expanded': boolean;
  'aria-controls': string;
  disabled?: boolean;
}

export interface PickerProps {
  /** Renders the trigger; spread the props onto a <button> */
  trigger: (props: PickerTriggerProps, state: { open: boolean }) => ReactNode;
  options: PickerOption[];
  value: string | null;
  onChange: (value: string | null) => void;
  /** Accessible name of the list, e.g. "Assign TKT-10416" */
  label: string;
  /** Adds a first option that clears the value */
  noneLabel?: string;
  searchPlaceholder?: string;
  emptyText?: string;
  align?: 'start' | 'end';
  /** Panel width in px, or "trigger" to match the trigger (at least 200px) */
  width?: number | 'trigger';
  disabled?: boolean;
  /** Wrapper classes, replacing the default inline-flex, e.g. "flex w-full" for a full-width trigger */
  className?: string;
  /** Show the search box (default true). Without it, the list itself takes the keyboard and typing a letter jumps to it. */
  searchable?: boolean;
  /**
   * Live preview of the highlighted option, shown beside the list (below it when there is no room),
   * e.g. a signature at real size. Receives the option's value; null for the noneLabel option.
   */
  preview?: (value: string | null) => ReactNode;
  /** Width of the preview beside the list, in px. With width "trigger", taken out of the trigger's width when it fits. */
  previewWidth?: number;
}

const NONE = '__none__';

const matches = (o: PickerOption, q: string) => !q || `${o.label} ${o.description ?? ''} ${o.keywords ?? ''} ${o.group ?? ''}`.toLowerCase().includes(q);

/**
 * Searchable single-choice popover with a custom trigger (for table cells and toolbars, where a full
 * combobox field is too heavy). Fixed to the viewport next to the trigger, so scrolling or clipped
 * containers never cut it off; flips above the trigger when there is no room below.
 */
export function Picker({
  trigger,
  options,
  value,
  onChange,
  label,
  noneLabel,
  searchPlaceholder = 'Search…',
  emptyText = 'No matches',
  align = 'start',
  width = 288,
  disabled,
  className,
  searchable = true,
  preview,
  previewWidth = 360,
}: PickerProps) {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState('');
  const [active, setActive] = useState(0);
  const [position, setPosition] = useState<CSSProperties>({});
  const [listWidth, setListWidth] = useState(0);
  const [beside, setBeside] = useState(true);
  const listId = useId();
  const previewId = `${listId}-preview`;
  const wrapRef = useRef<HTMLDivElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLUListElement>(null);

  const all = useMemo<PickerOption[]>(() => (noneLabel ? [{ value: NONE, label: noneLabel }, ...options] : options), [noneLabel, options]);
  const filtered = useMemo(() => {
    const q = text.trim().toLowerCase();
    return all.filter((o) => matches(o, q));
  }, [all, text]);

  const close = useCallback((focusTrigger = true) => {
    setOpen(false);
    setText('');
    if (focusTrigger) triggerRef.current?.focus();
  }, []);
  useDismiss(open, [wrapRef], () => close(false));

  const place = useCallback(() => {
    const rect = triggerRef.current?.getBoundingClientRect();
    if (!rect) return;
    const height = panelRef.current?.offsetHeight ?? 0;
    const below = window.innerHeight - rect.bottom;
    const up = below < height + 8 && rect.top > below;
    // "trigger" with a preview: list and preview share the trigger's width when both fit, so the panel stays
    // inside the trigger's container (e.g. a drawer) instead of spilling over the page
    const shared = width === 'trigger' && !!preview && rect.width >= 200 + previewWidth;
    const list = shared ? rect.width - previewWidth : width === 'trigger' ? Math.max(200, rect.width) : width;
    // The preview sits beside the list when it fits, otherwise below it
    const side = !!preview && window.innerWidth - 16 >= list + previewWidth;
    const w = side ? list + previewWidth : list;
    setListWidth(list);
    setBeside(side);
    const left = align === 'end' ? rect.right - w : rect.left;
    const x = Math.min(Math.max(8, left), window.innerWidth - w - 8);
    // Never taller than the room on the chosen side: the panel scrolls instead of running off screen
    const maxHeight = Math.max(160, (up ? rect.top : window.innerHeight - rect.bottom) - 14);
    setPosition(up ? { left: x, bottom: window.innerHeight - rect.top + 6, width: w, maxHeight } : { left: x, top: rect.bottom + 6, width: w, maxHeight });
  }, [align, width, preview, previewWidth]);

  useEffect(() => {
    if (!open) return;
    place();
    const frame = requestAnimationFrame(place);
    window.addEventListener('scroll', place, true);
    window.addEventListener('resize', place);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('scroll', place, true);
      window.removeEventListener('resize', place);
    };
  }, [open, place]);

  const openPanel = () => {
    if (disabled) return;
    const current = all.findIndex((o) => (o.value === NONE ? value === null : o.value === value));
    setActive(Math.max(0, current));
    setOpen(true);
    requestAnimationFrame(() => (searchable ? searchRef.current : listRef.current)?.focus());
  };

  const pick = (o: PickerOption) => {
    if (o.disabled) return;
    close();
    const next = o.value === NONE ? null : o.value;
    if (next !== value) onChange(next);
  };

  const move = (delta: number) => {
    if (!filtered.length) return;
    setActive((i) => (i + delta + filtered.length) % filtered.length);
  };

  // Keep the highlighted option visible while moving with the keyboard
  useEffect(() => {
    if (open) document.getElementById(`${listId}-${active}`)?.scrollIntoView({ block: 'nearest' });
  }, [active, open, listId]);

  const onSearchKey = (e: KeyboardEvent<HTMLElement>) => {
    if (e.key === 'Home' && !searchable) {
      e.preventDefault();
      setActive(0);
    } else if (e.key === 'End' && !searchable) {
      e.preventDefault();
      setActive(Math.max(0, filtered.length - 1));
    } else if (!searchable && (e.key === ' ' || e.key === 'Enter')) {
      e.preventDefault();
      const o = filtered[active];
      if (o) pick(o);
    } else if (!searchable && e.key.length === 1 && /\S/.test(e.key)) {
      // Typeahead: jump to the next option starting with the typed letter
      const key = e.key.toLowerCase();
      const n = filtered.length;
      for (let step = 1; step <= n; step++) {
        const i = (active + step) % n;
        if (filtered[i]?.label.toLowerCase().startsWith(key)) {
          setActive(i);
          break;
        }
      }
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      move(1);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      move(-1);
    } else if (e.key === 'Enter') {
      e.preventDefault();
      const o = filtered[active];
      if (o) pick(o);
    } else if (e.key === 'Tab') {
      close(false);
    }
  };

  return (
    <div ref={wrapRef} className={cn('relative max-w-full min-w-0', className ?? 'inline-flex')}>
      {trigger(
        {
          ref: (el) => {
            triggerRef.current = el;
          },
          onClick: () => (open ? close() : openPanel()),
          onKeyDown: (e) => {
            if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
              e.preventDefault();
              openPanel();
            }
          },
          'aria-haspopup': 'listbox',
          'aria-expanded': open,
          'aria-controls': listId,
          disabled,
        },
        { open },
      )}
      {open && (
        <div
          ref={panelRef}
          style={position}
          className={cn(
            'fixed z-[80] animate-pop-in overflow-x-hidden overflow-y-auto overscroll-contain rounded-lg border border-line bg-surface shadow-pop',
            preview && beside && 'flex',
          )}
        >
          <div style={preview && beside ? { width: listWidth } : undefined} className="min-w-0 shrink-0">
            {searchable && (
              <div className="flex items-center gap-2 border-b border-line-soft px-3">
                <Search aria-hidden className="size-4 shrink-0 text-faint" />
                <input
                  ref={searchRef}
                  value={text}
                  onChange={(e) => {
                    setText(e.target.value);
                    setActive(0);
                  }}
                  onKeyDown={onSearchKey}
                  placeholder={searchPlaceholder}
                  role="combobox"
                  aria-label={label}
                  aria-expanded
                  aria-controls={listId}
                  aria-activedescendant={filtered[active] ? `${listId}-${active}` : undefined}
                  className="h-10 min-w-0 flex-1 bg-transparent text-[13px] outline-none placeholder:text-faint focus:shadow-none"
                />
              </div>
            )}
            <ul
              ref={listRef}
              id={listId}
              role="listbox"
              aria-label={label}
              aria-describedby={preview ? previewId : undefined}
              tabIndex={searchable ? undefined : -1}
              onKeyDown={searchable ? undefined : onSearchKey}
              aria-activedescendant={!searchable && filtered[active] ? `${listId}-${active}` : undefined}
              className="max-h-72 overflow-y-auto p-1.5 outline-none"
            >
              {filtered.length === 0 && <li className="px-2.5 py-3 text-[12.5px] text-muted">{emptyText}</li>}
              {filtered.map((o, i) => {
                const selected = o.value === NONE ? value === null : o.value === value;
                const heading = o.group && o.group !== filtered[i - 1]?.group ? o.group : null;
                return (
                  <li key={o.value} role="presentation">
                    {heading && (
                      <p role="presentation" className="px-2.5 pt-2 pb-1 text-[10.5px] font-bold tracking-[0.06em] text-label uppercase">
                        {heading}
                      </p>
                    )}
                    <div
                      id={`${listId}-${i}`}
                      role="option"
                      aria-selected={selected}
                      aria-disabled={o.disabled || undefined}
                      onPointerDown={(e) => e.preventDefault()}
                      onClick={() => pick(o)}
                      onPointerMove={() => setActive(i)}
                      className={cn(
                        'flex cursor-pointer items-center gap-2.5 rounded-md px-2.5 py-1.5 text-[13px]',
                        i === active && 'bg-primary-50',
                        o.disabled && 'cursor-not-allowed opacity-50',
                      )}
                    >
                      {o.leading}
                      <span className="min-w-0 flex-1">
                        <span className={cn('block truncate', selected ? 'font-semibold text-primary' : 'text-ink')}>{o.label}</span>
                        {o.description && <span className="block truncate text-[11.5px] text-muted">{o.description}</span>}
                      </span>
                      {selected && <Check aria-hidden className="size-4 shrink-0 text-primary" />}
                    </div>
                  </li>
                );
              })}
            </ul>
          </div>
          {preview && (
            <div
              id={previewId}
              aria-live="polite"
              className={cn(
                'min-w-0 flex-1 overflow-auto bg-canvas',
                beside ? 'max-h-[420px] border-l border-line-soft' : 'max-h-64 border-t border-line-soft',
              )}
            >
              {(() => {
                const o = filtered[active];
                return o ? preview(o.value === NONE ? null : o.value) : null;
              })()}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
