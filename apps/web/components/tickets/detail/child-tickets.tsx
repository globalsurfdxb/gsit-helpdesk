'use client';

import { queryKeys, type Ticket, type TicketSummary } from '@helpdesk/api';
import { Alert, Button, Card, cn, ConfirmDialog, Menu, Skeleton, SkeletonRegion } from '@helpdesk/ui';
import { CheckCircle2, Link2, ListPlus, MoreHorizontal, Plus, Unlink } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { AssigneeCell } from '@/components/tickets/list/assignee-cell';
import { api } from '@/lib/api';
import { useCan } from '@/lib/auth';
import { errorMessage } from '@/lib/errors';
import { useApiMutation, useTicketChildren } from '@/lib/queries';
import { currentSlaTimer, SlaBadge, StatusBadge } from '../ticket-badges';
import type { ChildMode } from './child-ticket-drawer';

const COLLAPSED_ROWS = 10;
const isActive = (t: Pick<TicketSummary, 'status'>) => t.status.category === 'open' || t.status.category === 'pending';

function ChildRow({ child, canManage, onUnlink }: { child: TicketSummary; canManage: boolean; onUnlink: () => void }) {
  const active = isActive(child);
  const { kind, timer } = currentSlaTimer(child.sla);
  return (
    // Phone: subject on its own line, details wrap below. md+: one row.
    <li className="flex flex-wrap items-center gap-x-3 gap-y-1.5 px-4 py-2.5 transition hover:bg-hover sm:px-5 md:flex-nowrap">
      <Link
        href={`/tickets/${child.id}`}
        title={child.subject}
        className="min-w-0 basis-full truncate text-[13px] font-semibold text-heading hover:text-primary md:flex-1 md:basis-auto"
      >
        <span className={cn('mr-2 font-bold tabular-nums', active ? 'text-primary' : 'text-muted')}>{child.displayId}</span>
        <span className={cn(!active && 'font-medium text-muted')}>{child.subject}</span>
      </Link>
      <span className="shrink-0">
        <StatusBadge status={child.status} size="sm" />
      </span>
      <span className="hidden w-[120px] shrink-0 lg:block">{active && <SlaBadge timer={timer} label={kind} />}</span>
      <span className="min-w-0 shrink-0 md:w-[176px]">
        <AssigneeCell ticket={child} />
      </span>
      {canManage ? (
        <Menu
          className="ml-auto shrink-0 md:ml-0"
          width={200}
          items={[{ key: 'unlink', label: 'Unlink from parent', icon: <Unlink />, onSelect: onUnlink }]}
          trigger={(props) => (
            <button
              type="button"
              {...props}
              aria-label={`Actions for ${child.displayId}`}
              className="grid size-8 place-items-center rounded-md text-faint hover:bg-primary-50 hover:text-primary"
            >
              <MoreHorizontal className="size-4" />
            </button>
          )}
        />
      ) : (
        <span aria-hidden className="hidden w-8 md:block" />
      )}
    </li>
  );
}

/**
 * Child tickets of a parent (Freshservice): progress, the children with inline reassignment, and
 * actions to add more. Shown above the conversation on parent tickets only.
 */
export function ChildTickets({ ticket, onAdd }: { ticket: Ticket; onAdd: (mode: ChildMode) => void }) {
  const can = useCan();
  const stats = ticket.childStats;
  const children = useTicketChildren(ticket.id, Boolean(stats));
  const [showAll, setShowAll] = useState(false);
  const [unlinking, setUnlinking] = useState<TicketSummary | null>(null);

  const unlink = useApiMutation((child: TicketSummary) => api.tickets.unlinkChild(ticket.id, child.id), {
    invalidate: [queryKeys.tickets.detail(ticket.id), queryKeys.tickets.lists()],
    success: (child) => `${child.displayId} unlinked from ${ticket.displayId}`,
    onSuccess: () => setUnlinking(null),
  });

  if (!stats) return null;
  const parentActive = isActive(ticket) && !ticket.mergedInto;
  const canManage = can('tickets.manage_children') && !ticket.mergedInto;
  const canAdd = canManage && parentActive;
  const rows = children.data ?? [];
  const visible = showAll ? rows : rows.slice(0, COLLAPSED_ROWS);
  const percent = Math.round((stats.resolved / stats.total) * 100);
  const allDone = stats.open === 0;

  return (
    <Card id="child-tickets" aria-labelledby="child-tickets-title" className="mb-4 scroll-mt-28 overflow-clip">
      <header className="flex flex-wrap items-center gap-x-4 gap-y-3 border-b border-line-soft px-4 py-3.5 sm:px-5">
        <div className="min-w-[min(100%,16rem)] flex-1">
          <div className="flex flex-wrap items-baseline gap-x-2">
            <h2 id="child-tickets-title" className="text-[14.5px] font-extrabold text-heading">
              Child tickets
            </h2>
            <span className="text-[12.5px] text-muted">
              <span className="font-semibold text-ink-2 tabular-nums">
                {stats.resolved} of {stats.total}
              </span>{' '}
              done{stats.open > 0 && ` · ${stats.open} open`}
            </span>
          </div>
          <div
            role="progressbar"
            aria-label="Child tickets done"
            aria-valuemin={0}
            aria-valuemax={stats.total}
            aria-valuenow={stats.resolved}
            aria-valuetext={`${stats.resolved} of ${stats.total} done`}
            className="mt-2 h-1.5 w-full max-w-md overflow-hidden rounded-full bg-[#eef2fb]"
          >
            <div
              className={cn('h-full rounded-full transition-[width] duration-500', allDone ? 'bg-success' : 'bg-primary')}
              style={{ width: `${percent}%` }}
            />
          </div>
        </div>
        {canAdd && (
          <div className="flex flex-wrap gap-2">
            <Button size="sm" icon={<Plus />} onClick={() => onAdd('single')}>
              Add
            </Button>
            <Button size="sm" icon={<ListPlus />} onClick={() => onAdd('multiple')}>
              Add several
            </Button>
            <Button size="sm" icon={<Link2 />} onClick={() => onAdd('link')}>
              Link existing
            </Button>
          </div>
        )}
      </header>

      {allDone && parentActive && (
        <p className="flex items-center gap-2 border-b border-line-soft bg-success-50 px-4 py-2.5 text-[12.5px] font-medium text-success-700 sm:px-5">
          <CheckCircle2 aria-hidden className="size-4 shrink-0" />
          All child tickets are done. This ticket can be resolved now.
        </p>
      )}

      {children.isPending ? (
        <SkeletonRegion label="Loading child tickets" className="divide-y divide-line-soft">
          {Array.from({ length: Math.min(stats.total, 4) }, (_, i) => (
            <div key={i} className="flex items-center gap-3 px-5 py-3">
              <Skeleton className="h-3 w-16" />
              <Skeleton className="h-3 flex-1" />
              <Skeleton className="h-5 w-16 rounded" />
              <Skeleton className="hidden h-6 w-32 rounded-md md:block" />
            </div>
          ))}
        </SkeletonRegion>
      ) : children.isError ? (
        <div className="p-4 sm:p-5">
          <Alert
            tone="danger"
            title="Child tickets could not be loaded"
            action={
              <Button size="sm" onClick={() => children.refetch()}>
                Try again
              </Button>
            }
          >
            {errorMessage(children.error)}
          </Alert>
        </div>
      ) : (
        <ul className="divide-y divide-line-soft">
          {visible.map((child) => (
            <ChildRow key={child.id} child={child} canManage={canManage} onUnlink={() => setUnlinking(child)} />
          ))}
        </ul>
      )}

      {rows.length > COLLAPSED_ROWS && (
        <button
          type="button"
          onClick={() => setShowAll((v) => !v)}
          aria-expanded={showAll}
          className="w-full border-t border-line-soft px-5 py-2.5 text-[12.5px] font-semibold text-primary hover:bg-primary-50"
        >
          {showAll ? 'Show fewer' : `Show all ${rows.length} child tickets`}
        </button>
      )}

      <ConfirmDialog
        open={!!unlinking}
        title={`Unlink ${unlinking?.displayId} from ${ticket.displayId}?`}
        description="It stays as a separate ticket with its own agent and conversation. You can link it again later."
        confirmLabel="Unlink"
        busy={unlink.isPending}
        onCancel={() => setUnlinking(null)}
        onConfirm={() => unlinking && unlink.mutate(unlinking)}
      />
    </Card>
  );
}
