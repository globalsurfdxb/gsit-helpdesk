'use client';

import type { CannedResponse } from '@helpdesk/api';
import { SearchInput, useDismiss } from '@helpdesk/ui';
import { MessageSquareText } from 'lucide-react';
import { useCallback, useId, useRef, useState, type KeyboardEvent } from 'react';
import { CannedList, cannedOptionId, filterCanned } from './canned';

/** "Insert canned response" button with a searchable list (the mouse-friendly twin of typing "/"). */
export function CannedPicker({ items, onPick }: { items: CannedResponse[]; onPick: (item: CannedResponse) => void }) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const [active, setActive] = useState(0);
  const wrapRef = useRef<HTMLDivElement>(null);
  const listId = useId();
  const filtered = filterCanned(items, q, 50);

  const close = useCallback(() => {
    setOpen(false);
    setQ('');
  }, []);
  useDismiss(open, [wrapRef], close);

  const pick = (item: CannedResponse) => {
    close();
    onPick(item);
  };

  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (!filtered.length) return;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      const delta = e.key === 'ArrowDown' ? 1 : -1;
      setActive((i) => (i + delta + filtered.length) % filtered.length);
    } else if (e.key === 'Enter') {
      e.preventDefault();
      const item = filtered[active];
      if (item) pick(item);
    }
  };

  return (
    <div ref={wrapRef} className="relative">
      <button
        type="button"
        onClick={() => (open ? close() : setOpen(true))}
        aria-expanded={open}
        aria-haspopup="listbox"
        className="inline-flex h-8 items-center gap-1.5 rounded-md px-2.5 text-[12.5px] font-semibold text-ink-2 hover:bg-primary-50 hover:text-primary"
      >
        <MessageSquareText aria-hidden className="size-4" />
        Canned response
      </button>
      {open && (
        <div className="absolute bottom-full left-0 z-40 mb-2 w-[420px] max-w-[calc(100vw-48px)] animate-pop-in rounded-lg border border-line bg-surface shadow-pop">
          <div className="border-b border-line-soft p-2">
            <SearchInput
              autoFocus
              label="Search canned responses"
              value={q}
              onValueChange={(v) => {
                setQ(v);
                setActive(0);
              }}
              onKeyDown={onKeyDown}
              role="combobox"
              aria-expanded
              aria-controls={listId}
              aria-activedescendant={filtered[active] ? cannedOptionId(listId, active) : undefined}
            />
          </div>
          <CannedList id={listId} label="Canned responses" items={filtered} active={active} onHover={setActive} onPick={pick} />
          <p className="border-t border-line-soft px-3 py-2 text-[11.5px] text-muted">Tip: type “/” and a shortcut in the message, e.g. /ack</p>
        </div>
      )}
    </div>
  );
}
