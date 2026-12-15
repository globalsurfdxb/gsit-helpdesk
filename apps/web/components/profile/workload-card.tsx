'use client';

import type { Me, TicketListQuery } from '@helpdesk/api';
import { Card, CardHeader, cn, Skeleton } from '@helpdesk/ui';
import { AlarmClockOff, Clock, Inbox, type LucideIcon } from 'lucide-react';
import Link from 'next/link';
import { useTicketList } from '@/lib/queries';

const ACTIVE = { assignees: ['me'], statusCategories: ['open', 'pending'] } satisfies TicketListQuery;

function Stat({
  label,
  query,
  href,
  icon: Icon,
  tone,
  hint,
}: {
  label: string;
  query: TicketListQuery;
  href: string;
  icon: LucideIcon;
  tone: string;
  hint?: (n: number) => string;
}) {
  // Only the total is needed
  const list = useTicketList({ ...query, pageSize: 1 });
  const n = list.data?.total;
  return (
    <Link
      href={href}
      className="group flex items-center gap-3 rounded-md border border-line-soft px-4 py-3.5 transition hover:border-primary-100 hover:bg-hover"
    >
      <span className={cn('grid size-10 shrink-0 place-items-center rounded-md', tone)}>
        <Icon aria-hidden className="size-[18px]" />
      </span>
      <span className="min-w-0">
        {n === undefined ? (
          <Skeleton className="h-5 w-8" />
        ) : (
          <span className="block text-[20px] leading-6 font-bold text-heading tabular-nums group-hover:text-primary">{n}</span>
        )}
        <span className="block text-[12.5px] text-muted">{label}</span>
        {hint && n !== undefined && <span className="block text-[11.5px] text-faint">{hint(n)}</span>}
      </span>
    </Link>
  );
}

/** The agent's current load: open work, SLA risks and capacity. Each figure opens the matching ticket list. */
export function WorkloadCard({ me }: { me: Me }) {
  const load = me.maxOpenTickets ? Math.min(100, Math.round((me.openTicketCount / me.maxOpenTickets) * 100)) : 0;
  return (
    <Card>
      <CardHeader title="My workload" description="Tickets assigned to you right now." />
      <div className="grid gap-3 px-[22px] py-5 sm:grid-cols-3">
        <Stat
          label="Open and pending"
          query={ACTIVE}
          href="/tickets?assignees=me&statusCategories=open,pending"
          icon={Inbox}
          tone="bg-primary-50 text-primary"
        />
        <Stat
          label="SLA at risk"
          query={{ ...ACTIVE, sla: 'at_risk' }}
          href="/tickets?assignees=me&statusCategories=open,pending&sla=at_risk"
          icon={Clock}
          tone="bg-warning-50 text-warning-700"
        />
        <Stat
          label="SLA breached"
          query={{ ...ACTIVE, sla: 'breached' }}
          href="/tickets?assignees=me&statusCategories=open,pending&sla=breached"
          icon={AlarmClockOff}
          tone="bg-danger-50 text-danger-700"
        />
      </div>
      <div className="border-t border-line-soft px-[22px] py-4">
        <div className="flex items-center justify-between text-[12.5px]">
          <span className="font-semibold text-ink-2">Round-robin capacity</span>
          <span className="text-muted tabular-nums">
            {me.openTicketCount} of {me.maxOpenTickets} open tickets
          </span>
        </div>
        <div
          role="meter"
          aria-label="Round-robin capacity used"
          aria-valuemin={0}
          aria-valuemax={me.maxOpenTickets}
          aria-valuenow={Math.min(me.openTicketCount, me.maxOpenTickets)}
          className="mt-2 h-2 overflow-hidden rounded-full bg-line-soft"
        >
          <div className={cn('h-full rounded-full', load >= 100 ? 'bg-danger' : load >= 75 ? 'bg-warning' : 'bg-primary')} style={{ width: `${load}%` }} />
        </div>
        <p className="mt-1.5 text-[11.5px] text-muted">
          {load >= 100 ? 'At your limit: round-robin skips you until a ticket is resolved.' : 'Round-robin stops giving you new tickets at your limit.'}
        </p>
      </div>
    </Card>
  );
}
