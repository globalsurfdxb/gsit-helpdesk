'use client';

import { dashboardScopesFor, DASHBOARD_RANGES, type DashboardRange, type DashboardScope, type DashboardSummary } from '@helpdesk/api';
import { AnimatedNumber, cn, KpiTile, PageHeader, Segmented, Skeleton, SkeletonRegion, type KpiTileProps } from '@helpdesk/ui';
import { AlarmClockOff, CheckCircle2, Clock, Hourglass, Inbox, UserX } from 'lucide-react';
import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { LoadError } from '@/components/common/bits';
import { useMe } from '@/lib/auth';
import { useDashboard } from '@/lib/queries';
import { useRealtime } from '@/lib/realtime';
import { useNow } from '@/lib/use-now';
import { AttentionCard, CapacityCard, ChannelsCard, CompaniesCard, PriorityCard, SlaCard, TeamCard, VolumeCard, type CardContext } from './cards';
import { formatMinutes, kpiDelta, OPEN, RANGE_LABEL, scopeFilters, ticketsHref } from './links';

const SCOPE_LABEL: Record<DashboardScope, string> = { me: 'My work', groups: 'My groups', all: 'All' };

function greeting(hour: number) {
  return hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';
}

/** "Updated 12s ago" with a pulsing dot while the live connection is up. */
function LiveIndicator({ updatedAt, failed }: { updatedAt: number; failed: boolean }) {
  const { connected } = useRealtime();
  const now = useNow(5000);
  const secs = Math.max(0, Math.round((now - updatedAt) / 1000));
  const ago = secs < 10 ? 'just now' : secs < 60 ? `${secs}s ago` : `${Math.round(secs / 60)}m ago`;
  const live = connected && !failed;
  return (
    <span className={cn('inline-flex items-center gap-2 text-[12px] font-medium whitespace-nowrap', live ? 'text-muted' : 'text-faint')} aria-live="polite">
      <span className="relative flex size-2">
        {live && <span aria-hidden className="absolute inline-flex size-full animate-ping rounded-full bg-success opacity-60 motion-reduce:animate-none" />}
        <span className={cn('relative inline-flex size-2 rounded-full', live ? 'bg-success' : 'bg-faint')} />
      </span>
      {failed ? `Couldn't refresh · updated ${ago}` : live ? `Live · updated ${ago}` : `Offline · updated ${ago}`}
    </span>
  );
}

function KpiRow({ data, scope, range, groupIds }: CardContext) {
  if (!data) {
    return (
      <SkeletonRegion label="Loading key figures" className="grid grid-cols-2 gap-3 lg:grid-cols-3 xl:grid-cols-6">
        {Array.from({ length: 6 }, (_, i) => (
          <div key={i} className="h-[136px] rounded-lg border border-line bg-surface p-4 shadow-card max-sm:h-[104px]">
            <Skeleton className="h-3 w-24" />
            <Skeleton className="mt-4 h-7 w-14" />
            <Skeleton className="mt-6 h-6 w-full max-sm:hidden" />
          </div>
        ))}
      </SkeletonRegion>
    );
  }
  const k = data.kpis;
  const scoped = scopeFilters(scope, groupIds);
  const count = (v: number | null) => (v === null ? '–' : <AnimatedNumber value={v} />);
  const tiles: (KpiTileProps & { key: string })[] = [
    {
      key: 'open',
      label: 'Open tickets',
      value: count(k.open.value),
      watch: k.open.value,
      icon: Inbox,
      tone: 'blue',
      delta: kpiDelta(k.open, range, { kind: 'live', better: 'down' }),
      hint: `${data.sla.paused} waiting on client`,
      trend: k.open.trend,
      href: ticketsHref({ ...scoped, ...OPEN }),
    },
    {
      key: 'unassigned',
      label: 'Unassigned',
      value: count(k.unassigned.value),
      watch: k.unassigned.value,
      icon: UserX,
      tone: 'orange',
      delta: kpiDelta(k.unassigned, range, { kind: 'live', better: 'down' }),
      hint: scope === 'me' ? 'In my groups' : 'Waiting for an agent',
      trend: k.unassigned.trend,
      href: ticketsHref({ ...(scope === 'all' ? {} : { groupIds }), assignees: ['unassigned'], ...OPEN }, { sort: 'createdAt', order: 'asc' }),
    },
    {
      key: 'breached',
      label: 'Overdue (SLA)',
      value: count(k.slaBreached.value),
      watch: k.slaBreached.value,
      icon: AlarmClockOff,
      tone: 'red',
      delta: kpiDelta(k.slaBreached, range, { kind: 'live', better: 'down' }),
      hint: 'Missed a response or fix target',
      trend: k.slaBreached.trend,
      href: ticketsHref({ ...scoped, ...OPEN, sla: 'breached' }, { sort: 'dueAt', order: 'asc' }),
    },
    {
      key: 'at_risk',
      label: 'At risk',
      value: count(k.slaAtRisk.value),
      watch: k.slaAtRisk.value,
      icon: Hourglass,
      tone: 'amber',
      delta: kpiDelta(k.slaAtRisk, range, { kind: 'live', better: 'down' }),
      hint: 'Due soon',
      trend: k.slaAtRisk.trend,
      href: ticketsHref({ ...scoped, ...OPEN, sla: 'at_risk' }, { sort: 'dueAt', order: 'asc' }),
    },
    {
      key: 'resolved',
      label: 'Resolved',
      value: count(k.resolved.value),
      watch: k.resolved.value,
      icon: CheckCircle2,
      tone: 'green',
      delta: kpiDelta(k.resolved, range, { kind: 'flow', better: 'up' }),
      hint: data.sla.compliancePct === null ? 'None in this period' : `${data.sla.compliancePct}% within SLA`,
      trend: k.resolved.trend,
      href: ticketsHref({ ...scoped, statusCategories: ['resolved', 'closed'] }, { sort: 'lastActivityAt', order: 'desc' }),
    },
    {
      key: 'first_response',
      label: 'First response',
      value: formatMinutes(k.firstResponseMins.value),
      watch: k.firstResponseMins.value,
      icon: Clock,
      tone: 'blue',
      delta: kpiDelta(k.firstResponseMins, range, { kind: 'flow', better: 'down', minutes: true }),
      hint: 'Median time to first reply',
      trend: k.firstResponseMins.trend,
      href: ticketsHref({ ...scoped, createdWithin: range }, { sort: 'createdAt', order: 'desc' }),
    },
  ];
  return (
    <ul className="grid grid-cols-2 gap-3 lg:grid-cols-3 xl:grid-cols-6">
      {tiles.map(({ key, ...tile }, i) => (
        <li key={key} className="animate-page-in" style={{ animationDelay: `${i * 30}ms` }}>
          <KpiTile {...tile} linkAs={Link} />
        </li>
      ))}
    </ul>
  );
}

function statusLine(data: DashboardSummary | undefined) {
  if (!data) return null;
  const { breached, atRisk } = data.sla;
  if (!breached && !atRisk) return 'All SLA timers on track';
  return [breached && `${breached} overdue`, atRisk && `${atRisk} at risk`].filter(Boolean).join(' · ');
}

export function DashboardPage() {
  const me = useMe();
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const scopes = dashboardScopesFor(me);
  const requestedScope = params.get('scope') as DashboardScope | null;
  // Default: the team view for agents who run groups (leads, admins), otherwise their own work
  const scope: DashboardScope = requestedScope && scopes.includes(requestedScope) ? requestedScope : scopes.includes('groups') ? 'groups' : scopes.at(-1)!;
  const requestedRange = params.get('range') as DashboardRange | null;
  const range: DashboardRange = requestedRange && DASHBOARD_RANGES.includes(requestedRange) ? requestedRange : '7d';
  const query = useDashboard({ scope, range });
  const data = query.data;
  const ctx: CardContext = { data, scope, range, groupIds: me.groupIds };

  const setParam = (key: 'scope' | 'range', value: string) => {
    const next = new URLSearchParams(params.toString());
    next.set(key, value);
    router.replace(`${pathname}?${next.toString()}`, { scroll: false });
  };

  const now = new Date();
  const today = now.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' });
  const line = statusLine(data);

  return (
    <>
      <PageHeader
        title={`${greeting(now.getHours())}, ${me.name.split(' ')[0]}`}
        description={
          <>
            {today}
            {line && (
              <>
                {' · '}
                <span className={cn('font-semibold', data?.sla.breached ? 'text-danger-700' : data?.sla.atRisk ? 'text-warning-700' : 'text-success-700')}>
                  {line}
                </span>
              </>
            )}
          </>
        }
        actions={
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
            {data && <LiveIndicator updatedAt={query.dataUpdatedAt} failed={query.isRefetchError} />}
            {scopes.length > 1 && (
              <Segmented
                label="Whose tickets"
                value={scope}
                onChange={(v) => setParam('scope', v)}
                options={scopes.map((s) => ({ value: s, label: SCOPE_LABEL[s] }))}
              />
            )}
            <Segmented
              label="Period"
              value={range}
              onChange={(v) => setParam('range', v)}
              options={DASHBOARD_RANGES.map((r) => ({ value: r, label: RANGE_LABEL[r] }))}
            />
          </div>
        }
      />

      {query.isError && !data ? (
        <LoadError error={query.error} onRetry={() => void query.refetch()} />
      ) : (
        <div className={cn('space-y-4 transition-opacity', query.isPlaceholderData && 'opacity-60')} aria-busy={query.isFetching}>
          <KpiRow {...ctx} />
          <div className="grid grid-cols-12 gap-4">
            <VolumeCard {...ctx} index={6} />
            <SlaCard {...ctx} index={7} />
            <AttentionCard {...ctx} index={8} />
            <div className="col-span-12 grid content-start gap-4 md:grid-cols-2 lg:col-span-5 lg:grid-cols-1 xl:col-span-4">
              <PriorityCard {...ctx} index={9} />
              <ChannelsCard {...ctx} index={10} />
            </div>
            {scope === 'me' ? <CapacityCard me={me} index={11} loading={!data} /> : <TeamCard {...ctx} index={11} />}
            <CompaniesCard {...ctx} index={12} />
          </div>
        </div>
      )}
    </>
  );
}
