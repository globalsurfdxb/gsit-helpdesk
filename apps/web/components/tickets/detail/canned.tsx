'use client';

import { renderTemplate, type CannedResponse, type CannedScope, type Me, type PlaceholderValues, type Ticket } from '@helpdesk/api';
import { Badge, cn, type Tone } from '@helpdesk/ui';
import { WandSparkles } from 'lucide-react';
import { useMacroSummary } from '@/components/canned/macro-actions';

/** A "/token" right before the caret, at the start of the text or after whitespace. */
export function slashTokenAt(text: string, caret: number): { start: number; query: string } | null {
  const match = /(^|\s)\/([a-z0-9_-]*)$/i.exec(text.slice(0, caret));
  if (!match) return null;
  return {
    start: caret - match[2]!.length - 1,
    query: match[2]!.toLowerCase(),
  };
}

/** Shortcut prefix matches first, then shortcut/title contains. */
export function filterCanned(list: CannedResponse[], query: string, limit = 8): CannedResponse[] {
  const q = query.trim().toLowerCase();
  if (!q) return list.slice(0, limit);
  const starts = list.filter((c) => c.shortcut.startsWith(q));
  const contains = list.filter((c) => !c.shortcut.startsWith(q) && `${c.shortcut} ${c.title}`.toLowerCase().includes(q));
  return [...starts, ...contains].slice(0, limit);
}

const firstName = (name: string | null | undefined) => name?.trim().split(/\s+/)[0] ?? null;

export function renderCanned(item: CannedResponse, ticket: Ticket, me: Me): string {
  const values: PlaceholderValues = {
    'contact.name': ticket.requester.name,
    'contact.first_name': firstName(ticket.requester.name),
    'company.name': ticket.company?.name,
    'ticket.id': ticket.displayId,
    'ticket.subject': ticket.subject,
    'agent.name': me.name,
    'agent.first_name': firstName(me.name),
  };
  return renderTemplate(item.body, values);
}

const SCOPE: Record<CannedScope, { label: string; tone: Tone }> = {
  personal: { label: 'Personal', tone: 'purple' },
  group: { label: 'Group', tone: 'teal' },
  company: { label: 'Client', tone: 'amber' },
  global: { label: 'Global', tone: 'blue' },
};

export const cannedOptionId = (listId: string, index: number) => `${listId}-opt-${index}`;

/** Listbox of canned responses; focus stays in the textarea or search box (aria-activedescendant). */
export function CannedList({
  id,
  items,
  active,
  onPick,
  onHover,
  label,
  emptyText = 'No canned responses match',
}: {
  id: string;
  items: CannedResponse[];
  active: number;
  onPick: (item: CannedResponse) => void;
  onHover: (index: number) => void;
  label: string;
  emptyText?: string;
}) {
  const summary = useMacroSummary();
  return (
    <ul id={id} role="listbox" aria-label={label} className="max-h-72 overflow-y-auto p-1.5">
      {items.length === 0 && <li className="px-3 py-2.5 text-[13px] text-muted">{emptyText}</li>}
      {items.map((c, i) => (
        <li
          key={c.id}
          id={cannedOptionId(id, i)}
          role="option"
          aria-selected={i === active}
          onPointerDown={(e) => e.preventDefault()}
          onPointerMove={() => onHover(i)}
          onClick={() => onPick(c)}
          className={cn('cursor-pointer rounded-md px-3 py-2', i === active && 'bg-primary-50')}
        >
          <div className="flex items-center gap-2">
            <span className="font-mono text-[12.5px] font-bold text-primary">/{c.shortcut}</span>
            <span className="min-w-0 flex-1 truncate text-[13px] font-semibold text-ink">{c.title}</span>
            <Badge size="sm" tone={SCOPE[c.scope].tone}>
              {c.scopeLabel ? `${SCOPE[c.scope].label}: ${c.scopeLabel}` : SCOPE[c.scope].label}
            </Badge>
          </div>
          {c.body && <p className="mt-0.5 truncate text-[12px] text-muted">{c.body.split('\n').find((l) => l.trim()) ?? ''}</p>}
          {c.actions.length > 0 && (
            <p className="mt-0.5 flex items-center gap-1 truncate text-[12px] font-medium text-[#6d3fc4]">
              <WandSparkles aria-hidden className="size-3 shrink-0" />
              <span className="truncate">Macro: {summary(c.actions)}</span>
            </p>
          )}
        </li>
      ))}
    </ul>
  );
}
