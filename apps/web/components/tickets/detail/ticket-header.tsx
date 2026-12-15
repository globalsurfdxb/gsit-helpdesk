'use client';

import { formatDateTime, formatRelative, SOURCE_LABELS, type Ticket, type TicketViewer } from '@helpdesk/api';
import { Alert, Button, buttonClass, IconButton, Menu, type MenuItem } from '@helpdesk/ui';
import {
  CheckCircle2,
  ChevronLeft,
  CornerLeftUp,
  ExternalLink,
  GitMerge,
  Link2,
  ListPlus,
  MoreHorizontal,
  Reply,
  SlidersHorizontal,
  StickyNote,
  WandSparkles,
} from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { api } from '@/lib/api';
import { useCan } from '@/lib/auth';
import { useCanned, useStatuses } from '@/lib/queries';
import { useNow } from '@/lib/use-now';
import { currentSlaTimer, SlaBadge, SOURCE_ICONS, VipBadge } from '../ticket-badges';
import type { ChildMode } from './child-ticket-drawer';
import { MacroDialog } from './macro-dialog';
import { MergeDialog } from './merge-dialog';
import { PresenceIndicator } from './presence-indicator';
import { useTicketMutation } from './use-ticket-mutation';

interface ActionsProps {
  ticket: Ticket;
  onAddChildren: (mode: ChildMode) => void;
  /** Resolve was pressed on a parent that still has open children */
  onResolveBlocked: () => void;
}

function TicketActions({ ticket, onAddChildren, onResolveBlocked }: ActionsProps) {
  const can = useCan();
  const statuses = useStatuses();
  const [merging, setMerging] = useState(false);
  const [applyingMacro, setApplyingMacro] = useState(false);
  const canned = useCanned();
  // Macros with reply text go through the reply editor; here only the action-only ones
  const actionMacros = (canned.data ?? []).filter((c) => c.actions.length > 0 && !c.body);
  const active = ticket.status.category === 'open' || ticket.status.category === 'pending';
  const resolved = statuses.data?.find((s) => s.category === 'resolved');
  const openChildren = ticket.childStats?.open ?? 0;

  const resolve = useTicketMutation(ticket.id, (statusId: string) => api.tickets.update(ticket.id, { statusId }), {
    timer: true,
    success: `${ticket.displayId} resolved`,
  });

  if (ticket.mergedInto) return null;
  // Children are one level deep: a child ticket can't have its own
  const canAddChildren = can('tickets.manage_children') && can('tickets.create') && active && !ticket.parent;
  const items: (MenuItem | 'separator')[] = [
    ...(canAddChildren
      ? [
          {
            key: 'child',
            label: 'Add child ticket',
            icon: <ListPlus />,
            description: 'Split the work into smaller tickets',
            onSelect: () => onAddChildren('single'),
          },
          {
            key: 'link',
            label: 'Link existing ticket as child',
            icon: <Link2 />,
            onSelect: () => onAddChildren('link'),
          },
        ]
      : []),
    ...(canAddChildren && can('tickets.merge') ? (['separator'] as const) : []),
    ...(can('tickets.merge')
      ? [
          {
            key: 'merge',
            label: 'Merge tickets',
            icon: <GitMerge />,
            onSelect: () => setMerging(true),
          },
        ]
      : []),
  ];
  if (actionMacros.length) {
    if (items.length) items.push('separator');
    items.push({
      key: 'macro',
      label: 'Apply macro',
      icon: <WandSparkles />,
      description: 'Run saved ticket changes',
      onSelect: () => setApplyingMacro(true),
    });
  }
  return (
    <>
      {can('tickets.edit') && active && resolved && (
        <Button
          variant="success"
          icon={<CheckCircle2 />}
          onClick={() => (openChildren > 0 ? onResolveBlocked() : resolve.mutate(resolved.id))}
          loading={resolve.isPending}
        >
          Resolve
        </Button>
      )}
      {items.length > 0 && (
        <Menu
          align="end"
          width={260}
          items={items}
          trigger={(props) => (
            <IconButton {...props} variant="secondary" label="More actions">
              <MoreHorizontal />
            </IconButton>
          )}
        />
      )}
      {merging && <MergeDialog ticket={ticket} onClose={() => setMerging(false)} />}
      {applyingMacro && <MacroDialog ticket={ticket} macros={actionMacros} onClose={() => setApplyingMacro(false)} />}
    </>
  );
}

export type ComposeMode = 'reply' | 'note_private' | 'note_public';

/**
 * Ticket header: ID, subject and one line about who raised it, plus the ticket's actions.
 * Status and priority are not repeated here; they are edited in the details panel.
 */
export function TicketHeader({
  ticket,
  viewers,
  onCompose,
  onAddChildren,
}: {
  ticket: Ticket;
  viewers: TicketViewer[];
  onCompose: (mode: ComposeMode) => void;
  onAddChildren: (mode: ChildMode) => void;
}) {
  const can = useCan();
  const [resolveBlocked, setResolveBlocked] = useState(false);
  const openChildren = ticket.childStats?.open ?? 0;
  const now = useNow();
  const vip = ticket.requester.vip || Boolean(ticket.company?.vip);
  const SourceIcon = SOURCE_ICONS[ticket.source];
  const { kind, timer } = currentSlaTimer(ticket.sla);
  const canWrite = can('tickets.reply') && !ticket.mergedInto;
  return (
    <header>
      <Link href="/tickets" className="inline-flex items-center gap-1 text-[12.5px] font-semibold text-muted hover:text-primary">
        <ChevronLeft aria-hidden className="size-4" />
        Tickets
      </Link>
      <div className="mt-2 flex flex-wrap items-start gap-x-6 gap-y-3">
        <div className="min-w-[min(100%,22rem)] flex-1">
          <p className="flex min-w-0 items-center gap-2 text-[12.5px]">
            <span className="font-bold tracking-wide text-primary tabular-nums">{ticket.displayId}</span>
            {ticket.parent && (
              <Link
                href={`/tickets/${ticket.parent.id}`}
                title={`Parent ticket: ${ticket.parent.subject}`}
                className="inline-flex min-w-0 items-center gap-1 rounded bg-primary-50 px-1.5 py-0.5 font-semibold text-primary hover:bg-primary-100"
              >
                <CornerLeftUp aria-hidden className="size-3.5 shrink-0" />
                <span className="shrink-0">Child of {ticket.parent.displayId}</span>
                <span className="hidden max-w-[280px] truncate font-medium text-ink-2 sm:inline">· {ticket.parent.subject}</span>
              </Link>
            )}
          </p>
          <h1 className="mt-0.5 text-[20px] leading-tight font-extrabold tracking-[-0.02em] break-words text-heading sm:text-[22px]">{ticket.subject}</h1>
          <p className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-[12.5px] text-muted">
            <span className="font-semibold text-ink-2">{ticket.requester.name}</span>
            {ticket.company && (
              <>
                <span aria-hidden className="text-faint">
                  ·
                </span>
                <Link href={`/companies/${ticket.company.id}`} className="hover:text-primary hover:underline">
                  {ticket.company.name}
                </Link>
              </>
            )}
            {vip && <VipBadge label={ticket.company?.vip ? 'VIP company' : 'VIP contact'} />}
            <span aria-hidden className="text-faint">
              ·
            </span>
            <span className="inline-flex items-center gap-1">
              <SourceIcon aria-hidden className="size-3.5" />
              via {SOURCE_LABELS[ticket.source]}
            </span>
            {/* The API sends the chat link only when it points at the configured GS Chat origin */}
            {ticket.externalRef?.source === 'chat' && ticket.externalRef.url && (
              <>
                <span aria-hidden className="text-faint">
                  ·
                </span>
                <a
                  href={ticket.externalRef.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 font-medium text-primary hover:underline"
                >
                  From chat {ticket.externalRef.id}
                  <ExternalLink aria-hidden className="size-3.5" />
                  <span className="sr-only">(opens GS Chat in a new tab)</span>
                </a>
              </>
            )}
            <span aria-hidden className="text-faint">
              ·
            </span>
            <time dateTime={ticket.createdAt} title={formatDateTime(ticket.createdAt)}>
              Created {formatRelative(ticket.createdAt, now)}
            </time>
            {ticket.status.category !== 'resolved' && ticket.status.category !== 'closed' && <SlaBadge timer={timer} label={kind} />}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <PresenceIndicator others={viewers} />
          {canWrite && (
            <>
              <Button variant="primary" icon={<Reply />} onClick={() => onCompose('reply')}>
                Reply
              </Button>
              <Button icon={<StickyNote />} onClick={() => onCompose('note_private')}>
                Add note
              </Button>
            </>
          )}
          {/* Below xl the properties panel stacks under the conversation: offer a jump to it */}
          <a href="#ticket-properties" className={buttonClass({ className: 'xl:hidden' })}>
            <SlidersHorizontal aria-hidden />
            Properties
          </a>
          <TicketActions ticket={ticket} onAddChildren={onAddChildren} onResolveBlocked={() => setResolveBlocked(true)} />
        </div>
      </div>
      {resolveBlocked && openChildren > 0 && (
        <Alert
          tone="warning"
          className="mt-4"
          title={`${openChildren} child ticket${openChildren === 1 ? ' is' : 's are'} still open`}
          action={
            <a href="#child-tickets" onClick={() => setResolveBlocked(false)} className={buttonClass({ size: 'sm' })}>
              View open children
            </a>
          }
        >
          A parent ticket can be resolved once all of its child tickets are resolved or closed.
        </Alert>
      )}
      {ticket.mergedInto && (
        <Alert tone="warning" className="mt-4" title={`Merged into ${ticket.mergedInto.displayId}`}>
          This ticket is closed. Continue the conversation on{' '}
          <Link href={`/tickets/${ticket.mergedInto.id}`} className="font-semibold underline">
            {ticket.mergedInto.displayId}
          </Link>
          .
        </Alert>
      )}
      {ticket.mergedFrom.length > 0 && (
        <Alert tone="info" className="mt-4">
          Merged from{' '}
          {ticket.mergedFrom.map((m, i) => (
            <span key={m.id}>
              {i > 0 && ', '}
              <Link href={`/tickets/${m.id}`} className="font-semibold underline">
                {m.displayId}
              </Link>
            </span>
          ))}
          . Their messages are kept here as private notes.
        </Alert>
      )}
    </header>
  );
}
