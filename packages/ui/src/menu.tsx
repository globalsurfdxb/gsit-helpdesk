'use client';

import { useCallback, useEffect, useId, useRef, useState, type CSSProperties, type KeyboardEvent, type ReactNode } from 'react';
import { Check } from 'lucide-react';
import { cn } from './cn';
import { useDismiss } from './use-dismiss';

export interface MenuItem {
  key: string;
  label: ReactNode;
  icon?: ReactNode;
  description?: ReactNode;
  onSelect: () => void;
  danger?: boolean;
  disabled?: boolean;
  /** Set on single-choice items (e.g. availability): rendered as a radio item with a check mark */
  checked?: boolean;
}

export interface MenuProps {
  /** Renders the trigger; spread the props onto a <button> */
  trigger: (props: {
    ref: (el: HTMLButtonElement | null) => void;
    onClick: () => void;
    onKeyDown: (e: KeyboardEvent<HTMLButtonElement>) => void;
    'aria-haspopup': 'menu';
    'aria-expanded': boolean;
    'aria-controls': string;
  }) => ReactNode;
  items: (MenuItem | 'separator')[];
  /** Content above the items, e.g. the signed-in user */
  header?: ReactNode;
  align?: 'start' | 'end';
  placement?: 'bottom' | 'top';
  className?: string;
  width?: number;
}

/** Dropdown menu (WAI-ARIA menu button): arrow keys, Home/End, Escape returns focus to the trigger. */
export function Menu({ trigger, items, header, align = 'end', placement = 'bottom', className, width = 240 }: MenuProps) {
  const [open, setOpen] = useState(false);
  const [position, setPosition] = useState<CSSProperties>({});
  const id = useId();
  const menuRef = useRef<HTMLDivElement>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const itemRefs = useRef<(HTMLButtonElement | null)[]>([]);

  const close = useCallback(() => {
    setOpen(false);
    triggerRef.current?.focus();
  }, []);
  useDismiss(open, [wrapRef], close);

  const enabled = () => itemRefs.current.filter((el): el is HTMLButtonElement => !!el && !el.disabled);
  const focusItem = (which: 'first' | 'last' | number) => {
    const list = enabled();
    if (!list.length) return;
    const current = list.indexOf(document.activeElement as HTMLButtonElement);
    const index = which === 'first' ? 0 : which === 'last' ? list.length - 1 : (current + which + list.length) % list.length;
    list[index]?.focus();
  };

  /*
   * The menu is fixed to the viewport next to its trigger, so a scrolling or clipped parent
   * (e.g. a side panel) never cuts it off. It flips above the trigger when there is no room below.
   */
  const place = useCallback(() => {
    const rect = triggerRef.current?.getBoundingClientRect();
    if (!rect) return;
    const height = menuRef.current?.offsetHeight ?? 0;
    const below = window.innerHeight - rect.bottom;
    const up = placement === 'top' ? rect.top > height + 8 || rect.top > below : below < height + 8 && rect.top > below;
    const horizontal = align === 'end' ? { right: Math.max(8, window.innerWidth - rect.right) } : { left: Math.max(8, rect.left) };
    setPosition(up ? { ...horizontal, bottom: window.innerHeight - rect.top + 8 } : { ...horizontal, top: rect.bottom + 8 });
  }, [align, placement]);

  useEffect(() => {
    if (!open) return;
    place();
    // Re-measure once the menu has rendered, then follow scrolling and resizing
    const frame = requestAnimationFrame(place);
    window.addEventListener('scroll', place, true);
    window.addEventListener('resize', place);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('scroll', place, true);
      window.removeEventListener('resize', place);
    };
  }, [open, place]);

  const openAnd = (which: 'first' | 'last') => {
    setOpen(true);
    requestAnimationFrame(() => focusItem(which));
  };

  const onMenuKey = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      focusItem(1);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      focusItem(-1);
    } else if (e.key === 'Home') {
      e.preventDefault();
      focusItem('first');
    } else if (e.key === 'End') {
      e.preventDefault();
      focusItem('last');
    } else if (e.key === 'Tab') {
      setOpen(false);
    }
  };

  let index = 0;
  return (
    <div ref={wrapRef} className={cn('relative', className)}>
      {trigger({
        ref: (el) => {
          triggerRef.current = el;
        },
        onClick: () => (open ? setOpen(false) : openAnd('first')),
        onKeyDown: (e) => {
          if (e.key === 'ArrowDown') {
            e.preventDefault();
            openAnd('first');
          } else if (e.key === 'ArrowUp') {
            e.preventDefault();
            openAnd('last');
          }
        },
        'aria-haspopup': 'menu',
        'aria-expanded': open,
        'aria-controls': id,
      })}
      {open && (
        <div
          ref={menuRef}
          id={id}
          role="menu"
          onKeyDown={onMenuKey}
          style={{ width, maxWidth: 'calc(100vw - 16px)', ...position }}
          className="fixed z-[60] max-h-[calc(100dvh-16px)] animate-pop-in overflow-y-auto rounded-lg border border-line bg-surface p-1.5 text-ink shadow-pop"
        >
          {header}
          {items.map((item, i) => {
            if (item === 'separator') return <div key={`sep-${i}`} role="separator" className="my-1.5 h-px bg-line-soft" />;
            const at = index++;
            return (
              <button
                key={item.key}
                ref={(el) => {
                  itemRefs.current[at] = el;
                }}
                type="button"
                role={item.checked === undefined ? 'menuitem' : 'menuitemradio'}
                aria-checked={item.checked}
                tabIndex={-1}
                disabled={item.disabled}
                onClick={() => {
                  setOpen(false);
                  item.onSelect();
                }}
                className={cn(
                  'flex w-full items-center gap-2.5 rounded-md px-2.5 py-2 text-left text-[13px] font-medium transition focus:outline-none disabled:opacity-50 [&_svg]:size-4 [&_svg]:shrink-0',
                  item.danger
                    ? 'text-danger hover:bg-danger-50 focus:bg-danger-50'
                    : 'text-ink-2 hover:bg-primary-50 hover:text-primary focus:bg-primary-50 focus:text-primary',
                )}
              >
                {item.icon}
                <span className="min-w-0 flex-1">
                  <span className="block truncate">{item.label}</span>
                  {item.description && <span className="block truncate text-[11.5px] font-normal text-muted">{item.description}</span>}
                </span>
                {item.checked && <Check aria-hidden className="text-primary" />}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
