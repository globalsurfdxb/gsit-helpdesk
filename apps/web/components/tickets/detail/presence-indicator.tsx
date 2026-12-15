'use client';

import type { TicketViewer } from '@helpdesk/api';
import { AvatarStack } from '@helpdesk/ui';
import { Eye } from 'lucide-react';

function joinNames(names: string[]) {
  if (names.length <= 1) return names[0] ?? '';
  return `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
}

/** Collision detection: which other agents have this ticket open, and who is typing a reply. */
export function PresenceIndicator({ others }: { others: TicketViewer[] }) {
  const names = others.map((v) => v.agent.name);
  const typing = others.filter((v) => v.typing).map((v) => v.agent.name.split(' ')[0] ?? v.agent.name);

  return (
    <div className="flex items-center gap-2">
      <div aria-live="polite" className="sr-only">
        {names.length ? `${joinNames(names)} ${names.length === 1 ? 'is' : 'are'} also viewing this ticket.` : ''}
        {typing.length ? ` ${joinNames(typing)} ${typing.length === 1 ? 'is' : 'are'} typing.` : ''}
      </div>
      {typing.length > 0 && (
        <span aria-hidden className="inline-flex items-center gap-1.5 rounded-full bg-primary-50 px-2.5 py-1 text-[12px] font-semibold text-primary">
          {joinNames(typing)} {typing.length === 1 ? 'is' : 'are'} typing
          <span className="inline-flex gap-0.5">
            {[0, 1, 2].map((i) => (
              <span key={i} className="size-1 animate-bounce rounded-full bg-current" style={{ animationDelay: `${i * 150}ms` }} />
            ))}
          </span>
        </span>
      )}
      <span
        title={names.length ? `Also viewing: ${names.join(', ')}` : 'No other agents are viewing this ticket'}
        className="inline-flex h-9 items-center gap-2 rounded-md border border-field bg-surface pr-2 pl-2.5 text-[12.5px] font-semibold text-ink-2"
      >
        <Eye aria-hidden className="size-4 text-muted" />
        <span aria-hidden className="tabular-nums">
          {names.length}
        </span>
        <span className="sr-only">{names.length} other agents viewing</span>
        {names.length > 0 && <AvatarStack names={names} size={22} />}
      </span>
    </div>
  );
}
