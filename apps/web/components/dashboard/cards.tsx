'use client';

import {
  AVAILABILITY_HINTS,
  availabilityText,
  PRIORITY_LABELS,
  SOURCE_LABELS,
  SOURCES,
  type DashboardRange,
  type DashboardScope,
  type DashboardSummary,
  type Me,
  type Priority,
} from '@helpdesk/api';
import {
  AreaChart,
  Avatar,
  Badge,
  BarList,
  Card,
  CardBody,
  CardHeader,
  ChartLegend,
  cn,
  Donut,
  Meter,
  Skeleton,
  SkeletonRegion,
  Table,
  TD,
  TH,
  THead,
  TONE_FILL,
  TR,
  type BarListItem,
  type Tone,
} from '@helpdesk/ui';
import { ArrowRight, Building2, CheckCircle2, Crown, PartyPopper, Radio, Users } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import type { CSSProperties, ReactNode } from 'react';
import { PriorityBadge, SOURCE_ICONS } from '@/components/tickets/ticket-badges';
import { useNow } from '@/lib/use-now';
import { bucketLabels, OPEN, RANGE_LABEL, scopeFilters, ticketsHref } from './links';

export interface CardContext {
  data: DashboardSummary | undefined;
  scope: DashboardScope;
  range: DashboardRange;
  groupIds: string[];
}

/** Card frame with a staggered entrance; shows `skeleton` until data arrives. */
function DashCard({
  title,
  description,
  actions,
  index,
  className,
  loading,
  skeleton,
  children,
}: {
  title: string;
  description?: ReactNode;
  actions?: ReactNode;
  index: number;
  className?: string;
  loading: boolean;
  skeleton: ReactNode;
  children: ReactNode;
}) {
  return (
    <Card className={cn('flex min-w-0 animate-page-in flex-col', className)} style={{ animationDelay: `${index * 30}ms` } as CSSProperties}>
      <CardHeader title={title} description={description} actions={actions} as="h2" />
      {loading ? <SkeletonRegion label={`Loading ${title.toLowerCase()}`}>{skeleton}</SkeletonRegion> : children}
    </Card>
  );
}

const Empty = ({ icon: Icon = CheckCircle2, title, text }: { icon?: typeof CheckCircle2; title: string; text?: string }) => (
  <div className="flex flex-1 flex-col items-center justify-center px-6 py-10 text-center">
    <span className="grid size-11 place-items-center rounded-lg bg-linear-to-br from-primary-50 to-primary-100 text-primary">
      <Icon aria-hidden className="size-5" />
    </span>
    <p className="mt-3 text-[13.5px] font-bold text-heading">{title}</p>
    {text && <p className="mt-0.5 max-w-xs text-[12.5px] text-muted">{text}</p>}
  </div>
);

const barsSkeleton = (rows = 4) => (
  <div className="space-y-4 px-[22px] py-5">
    {Array.from({ length: rows }, (_, i) => (
      <div key={i} className="space-y-2">
        <div className="flex justify-between">
          <Skeleton className={cn('h-3', ['w-24', 'w-32', 'w-20', 'w-28', 'w-16'][i % 5])} />
          <Skeleton className="h-3 w-6" />
        </div>
        <Skeleton className="h-1.5 w-full rounded-full" />
      </div>
    ))}
  </div>
);

// ---------------------------------------------------------------------------
// Ticket volume
// ---------------------------------------------------------------------------

export function VolumeCard({ data, range, index }: CardContext & { index: number }) {
  const points =
    data?.volume.map((v) => ({
      ...v,
      ...bucketLabels(v.at, data.bucket, range),
    })) ?? [];
  const created = points.reduce((s, p) => s + p.created, 0);
  const resolved = points.reduce((s, p) => s + p.resolved, 0);
  return (
    <DashCard
      index={index}
      className="col-span-12 lg:col-span-7 xl:col-span-8"
      title="Ticket volume"
      description={data ? `${created} created · ${resolved} resolved · ${RANGE_LABEL[range].toLowerCase()}` : 'Created and resolved over time'}
      actions={
        <ChartLegend
          items={[
            { key: 'created', label: 'Created', tone: 'blue' },
            { key: 'resolved', label: 'Resolved', tone: 'green' },
          ]}
        />
      }
      loading={!data}
      skeleton={
        <div className="px-[22px] py-5">
          <Skeleton className="h-[240px] w-full rounded-md" />
        </div>
      }
    >
      <CardBody className="flex-1 pt-4 pb-3">
        <AreaChart
          title={`Tickets created and resolved, ${RANGE_LABEL[range].toLowerCase()}`}
          labels={points.map((p) => p.label)}
          ticks={points.map((p) => p.tick)}
          height={262}
          series={[
            {
              key: 'created',
              label: 'Created',
              values: points.map((p) => p.created),
              tone: 'blue',
              area: true,
            },
            {
              key: 'resolved',
              label: 'Resolved',
              values: points.map((p) => p.resolved),
              tone: 'green',
            },
          ]}
        />
      </CardBody>
    </DashCard>
  );
}

// ---------------------------------------------------------------------------
// SLA health
// ---------------------------------------------------------------------------

export function SlaCard({ data, scope, groupIds, index }: CardContext & { index: number }) {
  const scoped = scopeFilters(scope, groupIds);
  const sla = data?.sla;
  const open = sla ? sla.onTrack + sla.atRisk + sla.breached + sla.paused : 0;
  const rows: {
    key: string;
    label: string;
    value: number;
    tone: Tone;
    href: string;
  }[] = sla
    ? [
        {
          key: 'breached',
          label: 'Overdue',
          value: sla.breached,
          tone: 'red',
          href: ticketsHref({ ...scoped, ...OPEN, sla: 'breached' }, { sort: 'dueAt', order: 'asc' }),
        },
        {
          key: 'at_risk',
          label: 'At risk',
          value: sla.atRisk,
          tone: 'amber',
          href: ticketsHref({ ...scoped, ...OPEN, sla: 'at_risk' }, { sort: 'dueAt', order: 'asc' }),
        },
        {
          key: 'on_track',
          label: 'On track',
          value: sla.onTrack,
          tone: 'green',
          href: ticketsHref({ ...scoped, statusCategories: ['open'] }, { sort: 'dueAt', order: 'asc' }),
        },
        {
          key: 'paused',
          label: 'Paused (pending)',
          value: sla.paused,
          tone: 'gray',
          href: ticketsHref({ ...scoped, statusCategories: ['pending'] }),
        },
      ]
    : [];
  const compliance = sla?.compliancePct;
  return (
    <DashCard
      index={index}
      className="col-span-12 lg:col-span-5 xl:col-span-4"
      title="SLA health"
      description="Open tickets by the timer that matters now"
      loading={!data}
      skeleton={
        <div className="flex flex-col items-center gap-5 px-[22px] py-6">
          <Skeleton className="size-[150px] rounded-full" />
          <div className="w-full space-y-2.5">
            {[0, 1, 2].map((i) => (
              <Skeleton key={i} className="h-3.5 w-full" />
            ))}
          </div>
        </div>
      }
    >
      <CardBody className="flex flex-1 flex-col items-center gap-5 sm:flex-row">
        <Donut
          className="mx-auto"
          size={150}
          title="Open tickets by SLA state"
          segments={rows.map((r) => ({
            key: r.key,
            label: r.label,
            value: r.value,
            tone: r.tone,
          }))}
        >
          <div>
            <p className="text-[30px] leading-none font-extrabold tracking-[-0.02em] text-heading tabular-nums">{open}</p>
            <p className="mt-1 text-[11.5px] font-medium text-muted">open tickets</p>
          </div>
        </Donut>
        <ul className="w-full min-w-0 flex-1 space-y-0.5">
          {rows.map((r) => (
            <li key={r.key}>
              <Link href={r.href} className="flex items-center gap-2.5 rounded-md px-2.5 py-2 text-[13px] transition hover:bg-hover">
                <span aria-hidden className={cn('size-2.5 shrink-0 rounded-full', TONE_FILL[r.tone])} />
                <span className="flex-1 font-medium text-ink-2">{r.label}</span>
                <span className="font-bold text-heading tabular-nums">{r.value}</span>
              </Link>
            </li>
          ))}
        </ul>
      </CardBody>
      <div className="mt-auto flex items-center justify-between gap-3 border-t border-line-soft px-[22px] py-3.5 text-[12.5px]">
        <span className="text-muted">Resolved within SLA ({sla?.resolvedCount ?? 0} resolved)</span>
        <span
          className={cn(
            'font-extrabold tabular-nums',
            compliance == null ? 'text-faint' : compliance >= 90 ? 'text-success-700' : compliance >= 75 ? 'text-warning-700' : 'text-danger-700',
          )}
        >
          {compliance == null ? '–' : `${compliance}%`}
        </span>
      </div>
    </DashCard>
  );
}

// ---------------------------------------------------------------------------
// Needs attention
// ---------------------------------------------------------------------------

/** Live countdown to the SLA due time: "Overdue 14m" (red), "23m left" (amber when at risk). */
function DueIn({ dueAt, atRisk, now }: { dueAt: string; atRisk: boolean; now: number }) {
  const diff = Math.round((new Date(dueAt).getTime() - now) / 1000);
  const abs = Math.abs(diff);
  const h = Math.floor(abs / 3600);
  const m = Math.floor((abs % 3600) / 60);
  const s = abs % 60;
  const text = h >= 24 ? `${Math.floor(h / 24)}d ${h % 24}h` : h ? `${h}h ${m}m` : m >= 10 ? `${m}m` : m ? `${m}m ${String(s).padStart(2, '0')}s` : `${s}s`;
  if (diff < 0)
    return (
      <Badge tone="red" dot size="sm">
        Overdue {text}
      </Badge>
    );
  return (
    <span className={cn('shrink-0 text-[12.5px] font-semibold whitespace-nowrap tabular-nums', atRisk || diff < 600 ? 'text-warning-700' : 'text-muted')}>
      {text} left
    </span>
  );
}

export function AttentionCard({ data, scope, groupIds, index }: CardContext & { index: number }) {
  const router = useRouter();
  const now = useNow(1000);
  const rows = data?.attention ?? [];
  const href = ticketsHref({ ...scopeFilters(scope, groupIds), ...OPEN }, { sort: 'dueAt', order: 'asc' });
  return (
    <DashCard
      index={index}
      className="col-span-12 lg:col-span-7 xl:col-span-8"
      title="Needs attention"
      description="Open tickets closest to their SLA due time"
      actions={
        <Link href={href} className="inline-flex items-center gap-1 text-[12.5px] font-semibold text-primary hover:underline">
          View all <ArrowRight aria-hidden className="size-3.5" />
        </Link>
      }
      loading={!data}
      skeleton={
        <div className="divide-y divide-line-soft">
          {Array.from({ length: 6 }, (_, i) => (
            <div key={i} className="flex items-center gap-4 px-[22px] py-3.5">
              <div className="flex-1 space-y-2">
                <Skeleton className={cn('h-3', ['w-3/5', 'w-1/2', 'w-2/3'][i % 3])} />
                <Skeleton className="h-2.5 w-24" />
              </div>
              <Skeleton className="hidden h-5 w-16 sm:block" />
              <Skeleton className="h-3 w-14" />
            </div>
          ))}
        </div>
      }
    >
      {rows.length === 0 ? (
        <Empty icon={PartyPopper} title="Nothing at risk. Nice work." text="No open tickets are waiting on an SLA timer." />
      ) : (
        <>
          {/* Phones: a compact list instead of a table */}
          <ul className="divide-y divide-line-soft sm:hidden">
            {rows.map((t) => (
              <li key={t.id}>
                <Link href={`/tickets/${t.id}`} className="block px-4 py-3 transition hover:bg-hover">
                  <span className="flex items-start justify-between gap-3">
                    <span className="min-w-0">
                      <span className="block text-[11.5px] font-semibold text-muted">{t.displayId}</span>
                      <span className="line-clamp-2 text-[13px] font-semibold text-heading">{t.subject}</span>
                    </span>
                    <DueIn dueAt={t.dueAt} atRisk={t.slaState === 'at_risk'} now={now} />
                  </span>
                  <span className="mt-1.5 flex flex-wrap items-center gap-2 text-[12px] text-muted">
                    <PriorityBadge priority={t.priority} size="sm" />
                    {t.company && <span className="truncate">{t.company.name}</span>}
                    {t.assignee ? <span>· {t.assignee.name}</span> : <span className="text-warning-700">· Unassigned</span>}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
          <div className="hidden sm:block">
            <Table>
              <THead>
                <tr>
                  <TH>Ticket</TH>
                  <TH className="hidden md:table-cell">Company</TH>
                  <TH>Priority</TH>
                  <TH className="hidden lg:table-cell">Agent</TH>
                  <TH className="text-right">Due</TH>
                </tr>
              </THead>
              <tbody>
                {rows.map((t) => (
                  <TR key={t.id} className="cursor-pointer" onClick={() => router.push(`/tickets/${t.id}`)}>
                    <TD className="max-w-0 w-full">
                      <Link href={`/tickets/${t.id}`} className="block min-w-0 hover:text-primary" onClick={(e) => e.stopPropagation()}>
                        <span className="block text-[11.5px] font-semibold text-muted">
                          {t.displayId} · {t.timer === 'first_response' ? 'First response' : 'Resolution'}
                        </span>
                        <span className="block truncate font-semibold text-heading">{t.subject}</span>
                      </Link>
                    </TD>
                    <TD className="hidden whitespace-nowrap md:table-cell">
                      {t.company ? (
                        <span className="inline-flex max-w-44 items-center gap-1 text-[12.5px] text-ink-2">
                          <span className="truncate">{t.company.name}</span>
                          {t.company.vip && <Crown aria-label="VIP" className="size-3.5 shrink-0 text-warning" />}
                        </span>
                      ) : (
                        <span className="text-faint">–</span>
                      )}
                    </TD>
                    <TD className="whitespace-nowrap">
                      <PriorityBadge priority={t.priority} size="sm" />
                    </TD>
                    <TD className="hidden whitespace-nowrap lg:table-cell">
                      {t.assignee ? (
                        <span className="inline-flex items-center gap-2 text-[12.5px] text-ink-2">
                          <Avatar name={t.assignee.name} size={24} />
                          {t.assignee.name}
                        </span>
                      ) : (
                        <Badge tone="orange" size="sm">
                          Unassigned
                        </Badge>
                      )}
                    </TD>
                    <TD className="text-right whitespace-nowrap">
                      <DueIn dueAt={t.dueAt} atRisk={t.slaState === 'at_risk'} now={now} />
                    </TD>
                  </TR>
                ))}
              </tbody>
            </Table>
          </div>
        </>
      )}
    </DashCard>
  );
}

// ---------------------------------------------------------------------------
// By priority, channels, companies
// ---------------------------------------------------------------------------

const PRIORITY_ORDER: Priority[] = ['urgent', 'high', 'medium', 'low'];
const PRIORITY_TONE: Record<Priority, Tone> = {
  urgent: 'red',
  high: 'orange',
  medium: 'blue',
  low: 'gray',
};

export function PriorityCard({ data, scope, groupIds, index, className }: CardContext & { index: number; className?: string }) {
  const scoped = scopeFilters(scope, groupIds);
  const items: BarListItem[] = PRIORITY_ORDER.map((p) => ({
    key: p,
    label: PRIORITY_LABELS[p],
    value: data?.byPriority[p] ?? 0,
    tone: PRIORITY_TONE[p],
    href: ticketsHref({ ...scoped, ...OPEN, priorities: [p] }),
  }));
  return (
    <DashCard index={index} className={className} title="By priority" description="Open and pending tickets" loading={!data} skeleton={barsSkeleton(4)}>
      <CardBody className="px-3 py-3">
        <BarList items={items} linkAs={Link} />
      </CardBody>
    </DashCard>
  );
}

export function ChannelsCard({ data, scope, range, groupIds, index, className }: CardContext & { index: number; className?: string }) {
  const scoped = scopeFilters(scope, groupIds);
  const created = range === 'today' ? 'today' : range;
  const items: BarListItem[] = SOURCES.map((s) => {
    const Icon = SOURCE_ICONS[s];
    return {
      key: s,
      label: SOURCE_LABELS[s],
      value: data?.bySource[s] ?? 0,
      icon: <Icon />,
      href: ticketsHref({ ...scoped, sources: [s], createdWithin: created }),
    };
  })
    .filter((i) => i.value > 0)
    .sort((a, b) => b.value - a.value);
  return (
    <DashCard
      index={index}
      className={className}
      title="Channels"
      description={`New tickets · ${RANGE_LABEL[range].toLowerCase()}`}
      loading={!data}
      skeleton={barsSkeleton(4)}
    >
      {items.length ? (
        <CardBody className="px-3 py-3">
          <BarList items={items} linkAs={Link} />
        </CardBody>
      ) : (
        <Empty icon={Radio} title="No new tickets" text="Nothing came in during this period." />
      )}
    </DashCard>
  );
}

export function CompaniesCard({ data, index }: CardContext & { index: number }) {
  const rows = data?.topCompanies ?? [];
  return (
    <DashCard
      index={index}
      className="col-span-12 lg:col-span-5"
      title="Top companies"
      description="Most open tickets"
      loading={!data}
      skeleton={barsSkeleton(5)}
    >
      {rows.length ? (
        <ul className="px-3 py-3">
          {rows.map((c) => (
            <li key={c.id}>
              <Link href={`/companies/${c.id}`} className="flex items-center gap-3 rounded-md px-2.5 py-2 transition hover:bg-hover">
                <Avatar name={c.name} size={30} />
                <span className="min-w-0 flex-1">
                  <span className="flex items-center gap-1 text-[13px] font-semibold text-heading">
                    <span className="truncate">{c.name}</span>
                    {c.vip && <Crown aria-label="VIP" className="size-3.5 shrink-0 text-warning" />}
                  </span>
                  <span className="block truncate text-[11.5px] text-muted">
                    {c.planName ?? 'Pay as you go'}
                    {c.breached > 0 && <span className="font-semibold text-danger-700"> · {c.breached} overdue</span>}
                  </span>
                </span>
                <span className="text-[15px] font-bold text-heading tabular-nums">{c.open}</span>
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <Empty icon={Building2} title="No open client tickets" />
      )}
    </DashCard>
  );
}

// ---------------------------------------------------------------------------
// Team workload / my capacity
// ---------------------------------------------------------------------------

export function TeamCard({ data, index }: CardContext & { index: number }) {
  const team = data?.team ?? [];
  return (
    <DashCard
      index={index}
      className="col-span-12 lg:col-span-7"
      title="Team workload"
      description="Open tickets against each agent's round-robin limit"
      loading={!data}
      skeleton={barsSkeleton(5)}
    >
      {team.length ? (
        <ul className="grid gap-x-6 px-3 py-3 sm:grid-cols-2 lg:grid-cols-1 2xl:grid-cols-2">
          {team.map((a) => (
            <li key={a.agentId}>
              <Link
                href={ticketsHref({ assignees: [a.agentId], ...OPEN })}
                className="flex items-center gap-3 rounded-md px-2.5 py-2.5 transition hover:bg-hover"
              >
                <Avatar name={a.name} size={32} status={a.availability} />
                <span className="min-w-0 flex-1">
                  <span className="flex items-center justify-between gap-2 text-[13px]">
                    <span className="flex min-w-0 items-center gap-1.5">
                      <span className="truncate font-semibold text-heading">{a.name}</span>
                      {a.availability === 'on_leave' && (
                        <Badge tone="purple" size="sm" className="shrink-0">
                          {availabilityText(a)}
                        </Badge>
                      )}
                    </span>
                    <span className="shrink-0 text-[12px] text-muted tabular-nums">
                      {a.breached > 0 && <span className="mr-1.5 font-semibold text-danger-700">{a.breached} overdue</span>}
                      <span className="font-bold text-ink-2">{a.open}</span>/{a.max}
                    </span>
                  </span>
                  <Meter className="mt-1.5" value={a.open} max={a.max} label={`${a.name}: open tickets against limit`} />
                </span>
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <Empty icon={Users} title="No agents in this scope" />
      )}
    </DashCard>
  );
}

export function CapacityCard({ me, index, loading }: { me: Me; index: number; loading: boolean }) {
  const pct = me.maxOpenTickets ? Math.round((me.openTicketCount / me.maxOpenTickets) * 100) : 0;
  return (
    <DashCard
      index={index}
      className="col-span-12 lg:col-span-7"
      title="My capacity"
      description="Round-robin stops giving you new tickets at your limit"
      loading={loading}
      skeleton={barsSkeleton(2)}
    >
      <CardBody className="flex flex-1 flex-col justify-center gap-4">
        <div className="flex items-center gap-3">
          <Avatar name={me.name} size={44} status={me.availability} />
          <div className="min-w-0">
            <p className="text-[14px] font-bold text-heading">{me.name}</p>
            <p className="text-[12.5px] text-muted">
              {availabilityText(me)} · {AVAILABILITY_HINTS[me.availability].toLowerCase()}
            </p>
          </div>
          <p className="ml-auto text-right">
            <span className="block text-[26px] leading-none font-extrabold text-heading tabular-nums">
              {me.openTicketCount}
              <span className="text-[15px] font-bold text-faint">/{me.maxOpenTickets}</span>
            </span>
            <span className="text-[11.5px] text-muted">open tickets</span>
          </p>
        </div>
        <Meter value={me.openTicketCount} max={me.maxOpenTickets} label="Round-robin capacity used" className="h-2" />
        <p className="text-[12px] text-muted">
          {pct >= 100
            ? 'At your limit: round-robin skips you until a ticket is resolved.'
            : `${me.maxOpenTickets - me.openTicketCount} more before round-robin skips you.`}
        </p>
      </CardBody>
    </DashCard>
  );
}
