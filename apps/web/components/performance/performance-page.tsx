'use client';

import {
  ApiError,
  AVAILABILITY_LABELS,
  formatDuration,
  formatRelative,
  PERFORMANCE_RANGES,
  viewsOthers,
  type LiveWork,
  type PerformanceAgent,
  type PerformanceDetail,
  type PerformanceRange,
  type PerformanceTicketRef,
  type PerformanceTotals,
  type StatusCategory,
} from '@helpdesk/api';
import {
  AnimatedNumber,
  AreaChart,
  Avatar,
  Badge,
  Button,
  Card,
  CardBody,
  CardHeader,
  cn,
  EmptyState,
  PageHeader,
  Segmented,
  Skeleton,
  SkeletonRegion,
  StatStrip,
  Table,
  TD,
  TH,
  THead,
  TR,
  type StatItem,
  type Tone,
} from '@helpdesk/ui';
import { ArrowLeft, CheckCircle2, Clock, Download, FileText, MessageSquare, Radio, Receipt, Ticket, UserX } from 'lucide-react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useState, type ReactNode } from 'react';
import { LoadError } from '@/components/common/bits';
import { bucketLabels } from '@/components/dashboard/links';
import { useCan, useMe } from '@/lib/auth';
import { PerformanceExportDialog } from './export-dialog';
import { usePerformanceAgent, usePerformanceOverview } from '@/lib/queries';
import { useNow } from '@/lib/use-now';

const RANGE_LABEL: Record<PerformanceRange, string> = { today: 'Today', '7d': '7 days', '30d': '30 days' };
const PREVIOUS_LABEL: Record<PerformanceRange, string> = { today: 'yesterday', '7d': 'prior 7 days', '30d': 'prior 30 days' };
const CATEGORY_TONE: Record<StatusCategory, Tone> = { open: 'blue', pending: 'amber', resolved: 'green', closed: 'gray' };

/** Page URL with the given agent and range; the range is left out when it is the default. */
function pageHref(range: PerformanceRange, agentId?: string) {
  const params = new URLSearchParams();
  if (agentId) params.set('agent', agentId);
  if (range !== 'today') params.set('range', range);
  const qs = params.toString();
  return qs ? `/performance?${qs}` : '/performance';
}

const hours = (seconds: number) => (seconds ? formatDuration(seconds) : '0m');

// ---------------------------------------------------------------------------
// Shared pieces
// ---------------------------------------------------------------------------

/** A ticket number that links to the ticket only when the viewer may open it. */
function TicketLabel({ ticket, withSubject = true }: { ticket: PerformanceTicketRef; withSubject?: boolean }) {
  if (ticket.subject === null) {
    return (
      <span className="min-w-0">
        <span className="font-semibold text-body tabular-nums">{ticket.displayId}</span>
        {withSubject && <span className="block text-[12px] text-faint">Not visible to you</span>}
      </span>
    );
  }
  return (
    <Link
      href={`/tickets/${ticket.id}`}
      title={withSubject ? undefined : ticket.subject}
      className="group min-w-0 rounded-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
    >
      <span className="font-semibold text-primary tabular-nums group-hover:underline">{ticket.displayId}</span>
      {withSubject && <span className="block truncate text-[12.5px] text-body">{ticket.subject}</span>}
    </Link>
  );
}

/** The "Working now" cell: running timer with its clock, then tickets open or being replied to. */
function LiveCell({ work }: { work: LiveWork | null }) {
  const now = useNow(1000);
  if (!work || (!work.timer && !work.viewing.length)) return <span className="text-faint">–</span>;
  const viewing = work.viewing.filter((v) => v.ticket.id !== work.timer?.ticket.id);
  return (
    <ul className="space-y-1.5">
      {work.timer && (
        <li className="flex items-center gap-2 whitespace-nowrap">
          <Badge tone="green" dot size="sm">
            Timer {formatDuration((now - new Date(work.timer.startedAt).getTime()) / 1000, { clock: true })}
          </Badge>
          <TicketLabel ticket={work.timer.ticket} withSubject={false} />
        </li>
      )}
      {viewing.map((v) => (
        <li key={v.ticket.id} className="flex items-center gap-2 whitespace-nowrap">
          <Badge tone={v.typing ? 'blue' : 'gray'} size="sm">
            {v.typing ? 'Typing' : 'Viewing'}
          </Badge>
          <TicketLabel ticket={v.ticket} withSubject={false} />
        </li>
      ))}
    </ul>
  );
}

/** What one agent is doing now: the running timer, then the tickets they have open. */
function LiveLines({ work, now }: { work: LiveWork; now: number }) {
  const viewing = work.viewing.filter((v) => v.ticket.id !== work.timer?.ticket.id);
  return (
    <ul className="space-y-2">
      {work.timer && (
        <li className="flex min-w-0 items-start gap-2.5">
          <Badge tone="green" dot className="mt-0.5 shrink-0">
            Timer {formatDuration((now - new Date(work.timer.startedAt).getTime()) / 1000, { clock: true })}
          </Badge>
          <TicketLabel ticket={work.timer.ticket} />
        </li>
      )}
      {viewing.map((v) => (
        <li key={v.ticket.id} className="flex min-w-0 items-start gap-2.5">
          <Badge tone={v.typing ? 'blue' : 'gray'} className="mt-0.5 shrink-0">
            {v.typing ? 'Typing a reply' : 'Viewing'}
          </Badge>
          <TicketLabel ticket={v.ticket} />
        </li>
      ))}
    </ul>
  );
}

function AgentName({ agent, href, sub }: { agent: PerformanceAgent; href?: string; sub?: ReactNode }) {
  const name = href ? (
    <Link href={href} className="truncate font-semibold text-heading hover:text-primary hover:underline">
      {agent.name}
    </Link>
  ) : (
    <span className="truncate font-semibold text-heading">{agent.name}</span>
  );
  return (
    <span className="flex min-w-0 items-center gap-2.5">
      <Avatar name={agent.name} size={32} status={agent.availability} className="shrink-0" />
      <span className="flex min-w-0 flex-col">
        {name}
        <span className="truncate text-[12px] text-muted">
          {sub ?? agent.roleName}
          {!agent.active && ' · Deactivated'}
        </span>
      </span>
    </span>
  );
}

function deltaHint(current: number, previous: number, range: PerformanceRange, format: (n: number) => string = String) {
  if (current === previous) return `No change vs ${PREVIOUS_LABEL[range]}`;
  const sign = current > previous ? '+' : '−';
  return `${sign}${format(Math.abs(current - previous))} vs ${PREVIOUS_LABEL[range]}`;
}

function totalsTiles(t: PerformanceTotals, opts: { previous?: PerformanceTotals; range: PerformanceRange; team?: boolean }): StatItem[] {
  const { previous: p, range } = opts;
  const hint = (cur: number, prev: number | undefined, fallback: string, format?: (n: number) => string) =>
    prev === undefined ? fallback : deltaHint(cur, prev, range, format);
  return [
    {
      key: 'worked',
      label: 'Tickets worked',
      value: <AnimatedNumber value={t.ticketsWorked} />,
      tone: 'blue',
      icon: Ticket,
      hint: hint(t.ticketsWorked, p?.ticketsWorked, opts.team ? 'Counted per agent' : 'Time, replies, notes or changes'),
    },
    {
      key: 'resolved',
      label: 'Resolved',
      value: <AnimatedNumber value={t.resolved} />,
      tone: 'green',
      icon: CheckCircle2,
      hint: hint(t.resolved, p?.resolved, 'Moved to resolved or closed'),
    },
    {
      key: 'replies',
      label: 'Replies',
      value: <AnimatedNumber value={t.replies} />,
      tone: 'purple',
      icon: MessageSquare,
      hint: hint(t.replies, p?.replies, 'Sent to requesters'),
    },
    {
      key: 'notes',
      label: 'Notes',
      value: <AnimatedNumber value={t.notes} />,
      tone: 'amber',
      icon: FileText,
      hint: hint(t.notes, p?.notes, 'Private and public'),
    },
    {
      key: 'time',
      label: 'Time logged',
      value: hours(t.timeSeconds),
      tone: 'orange',
      icon: Clock,
      hint: hint(t.timeSeconds, p?.timeSeconds, `${t.timeEntries} ${t.timeEntries === 1 ? 'entry' : 'entries'}`, hours),
    },
    {
      key: 'billable',
      label: 'Billable',
      value: hours(t.billableSeconds),
      tone: 'gray',
      icon: Receipt,
      hint: t.timeSeconds ? `${Math.round((t.billableSeconds / t.timeSeconds) * 100)}% of time logged` : 'No time logged',
    },
  ];
}

const tilesSkeleton = (
  <SkeletonRegion label="Loading figures" className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-6">
    {Array.from({ length: 6 }, (_, i) => (
      <div key={i} className="h-[78px] rounded-lg border border-line bg-surface p-4 shadow-card">
        <Skeleton className="h-6 w-16" />
        <Skeleton className="mt-3 h-3 w-24" />
      </div>
    ))}
  </SkeletonRegion>
);

const tableSkeleton = (label: string) => (
  <SkeletonRegion label={label} className="space-y-3 px-[22px] py-5">
    {Array.from({ length: 5 }, (_, i) => (
      <Skeleton key={i} className="h-9 w-full" />
    ))}
  </SkeletonRegion>
);

function Updated({ at, failed }: { at: number; failed: boolean }) {
  const now = useNow(5000);
  if (!at) return null;
  const secs = Math.max(0, Math.round((now - at) / 1000));
  const ago = secs < 10 ? 'just now' : secs < 60 ? `${secs}s ago` : `${Math.round(secs / 60)}m ago`;
  return (
    <span className={cn('text-[12px] font-medium whitespace-nowrap', failed ? 'text-danger-700' : 'text-muted')} aria-live="polite">
      {failed ? `Couldn't refresh · updated ${ago}` : `Updated ${ago}`}
    </span>
  );
}

// ---------------------------------------------------------------------------
// Team view
// ---------------------------------------------------------------------------

function TeamView({ range }: { range: PerformanceRange }) {
  const query = usePerformanceOverview({ range }, true, true);
  const data = query.data;
  if (query.isError && !data) return <LoadError error={query.error} onRetry={() => void query.refetch()} />;
  return (
    <div className={cn('space-y-4 transition-opacity', query.isPlaceholderData && 'opacity-60')} aria-busy={query.isFetching}>
      <div className="flex justify-end">
        <Updated at={query.dataUpdatedAt} failed={query.isRefetchError} />
      </div>
      {data ? <StatStrip items={totalsTiles(data.totals, { range, team: true })} /> : tilesSkeleton}
      <Card className="min-w-0">
        <CardHeader
          as="h2"
          title="Agents"
          description={
            data
              ? `${data.rows.length} ${data.rows.length === 1 ? 'agent' : 'agents'} you can see · ${RANGE_LABEL[range].toLowerCase()}${data.canSeeLive ? ' · Working now refreshes every 15 seconds' : ''}`
              : 'Loading'
          }
        />
        {!data ? (
          tableSkeleton('Loading agents')
        ) : (
          <Table>
            <THead>
              <TR>
                <TH>Agent</TH>
                <TH className="text-right">Tickets worked</TH>
                <TH className="text-right">Resolved</TH>
                <TH className="text-right">Replies</TH>
                <TH className="text-right">Notes</TH>
                <TH className="text-right">Time logged</TH>
                <TH className="text-right">Open now</TH>
                {data.canSeeLive && <TH>Working now</TH>}
              </TR>
            </THead>
            <tbody>
              {data.rows.map((r, i) => (
                <TR key={r.agent.id}>
                  <TD className="min-w-[200px]">
                    <AgentName agent={r.agent} href={pageHref(range, r.agent.id)} sub={i === 0 ? `${r.agent.roleName} · You` : undefined} />
                  </TD>
                  <TD className="text-right tabular-nums">{r.totals.ticketsWorked}</TD>
                  <TD className="text-right tabular-nums">{r.totals.resolved}</TD>
                  <TD className="text-right tabular-nums">{r.totals.replies}</TD>
                  <TD className="text-right tabular-nums">{r.totals.notes}</TD>
                  <TD className="text-right whitespace-nowrap tabular-nums">
                    <span className="font-semibold text-heading">{hours(r.totals.timeSeconds)}</span>
                    {r.totals.billableSeconds > 0 && <span className="block text-[11.5px] text-muted">{hours(r.totals.billableSeconds)} billable</span>}
                  </TD>
                  <TD className="text-right tabular-nums">{r.openAssigned}</TD>
                  {data.canSeeLive && (
                    <TD className="min-w-[170px]">
                      <LiveCell work={r.live} />
                    </TD>
                  )}
                </TR>
              ))}
            </tbody>
          </Table>
        )}
      </Card>
    </div>
  );
}

// ---------------------------------------------------------------------------
// One agent
// ---------------------------------------------------------------------------

function TimeChart({ data }: { data: PerformanceDetail }) {
  const bucket = data.range === 'today' ? 'hour' : 'day';
  const points = data.buckets.map((b) => ({ ...b, ...bucketLabels(b.at, bucket, data.range) }));
  return (
    <Card className="min-w-0">
      <CardHeader as="h2" title="Time logged" description={`Minutes per ${bucket} · ${RANGE_LABEL[data.range].toLowerCase()}`} />
      <CardBody className="pt-4 pb-3">
        <AreaChart
          title={`Minutes logged by ${data.agent.name} per ${bucket}, ${RANGE_LABEL[data.range].toLowerCase()}`}
          labels={points.map((p) => p.label)}
          ticks={points.map((p) => p.tick)}
          height={220}
          series={[{ key: 'minutes', label: 'Minutes', values: points.map((p) => Math.round(p.timeSeconds / 60)), tone: 'blue', area: true }]}
        />
      </CardBody>
    </Card>
  );
}

function TicketsCard({ data }: { data: PerformanceDetail }) {
  const now = useNow(30_000);
  return (
    <Card className="min-w-0">
      <CardHeader
        as="h2"
        title="Time per ticket"
        description={`${data.tickets.length} ${data.tickets.length === 1 ? 'ticket' : 'tickets'} worked · ${RANGE_LABEL[data.range].toLowerCase()}`}
      />
      {data.tickets.length ? (
        <Table>
          <THead>
            <TR>
              <TH>Ticket</TH>
              <TH>Status</TH>
              <TH>Company</TH>
              <TH className="text-right">Time</TH>
              <TH className="text-right">Billable</TH>
              <TH className="text-right">Entries</TH>
              <TH className="text-right">Replies / notes</TH>
              <TH>Last worked</TH>
            </TR>
          </THead>
          <tbody>
            {data.tickets.map((t) => (
              <TR key={t.ticket.id}>
                <TD className="max-w-[320px] min-w-[200px]">
                  <span className="flex min-w-0 items-start gap-2">
                    <TicketLabel ticket={t.ticket} />
                    {t.timerRunning && (
                      <Badge tone="green" dot size="sm" className="shrink-0">
                        Timer on
                      </Badge>
                    )}
                  </span>
                </TD>
                <TD className="whitespace-nowrap">
                  {t.status ? (
                    <Badge tone={CATEGORY_TONE[t.status.category]} dot size="sm">
                      {t.status.name}
                    </Badge>
                  ) : (
                    <span className="text-faint">–</span>
                  )}
                  {t.resolvedByAgent && <span className="mt-1 block text-[11.5px] text-success-700">Resolved by {data.agent.name.split(' ')[0]}</span>}
                </TD>
                <TD className="whitespace-nowrap">{t.companyName ?? <span className="text-faint">–</span>}</TD>
                <TD className="text-right font-semibold whitespace-nowrap text-heading tabular-nums">{hours(t.timeSeconds)}</TD>
                <TD className="text-right whitespace-nowrap tabular-nums">{hours(t.billableSeconds)}</TD>
                <TD className="text-right tabular-nums">{t.entries}</TD>
                <TD className="text-right tabular-nums">
                  {t.replies} / {t.notes}
                </TD>
                <TD className="whitespace-nowrap text-muted">
                  <time dateTime={t.lastWorkedAt} title={new Date(t.lastWorkedAt).toLocaleString('en-GB')}>
                    {formatRelative(t.lastWorkedAt, now)}
                  </time>
                </TD>
              </TR>
            ))}
          </tbody>
        </Table>
      ) : (
        <CardBody className="text-[13px] text-muted">No tickets worked in this period.</CardBody>
      )}
    </Card>
  );
}

function AgentLive({ work }: { work: LiveWork }) {
  const now = useNow(1000);
  const busy = work.timer || work.viewing.length;
  return (
    <Card className="min-w-0">
      <CardHeader as="h2" title="Working now" description="Refreshes every 15 seconds." actions={<Radio aria-hidden className="size-4 text-success" />} />
      <CardBody className="pt-0">
        {busy ? <LiveLines work={work} now={now} /> : <p className="text-[13px] text-muted">No timer running and no ticket open.</p>}
      </CardBody>
    </Card>
  );
}

function AgentView({ id, range, isSelf, backHref }: { id: string; range: PerformanceRange; isSelf: boolean; backHref: string | null }) {
  const query = usePerformanceAgent(id, { range }, true);
  const data = query.data;
  const back = backHref && (
    <Link href={backHref} className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-primary hover:underline">
      <ArrowLeft aria-hidden className="size-4" />
      All agents
    </Link>
  );

  if (query.isError && !data) {
    const missing = query.error instanceof ApiError && query.error.status === 404;
    return (
      <div className="space-y-4">
        {back}
        {missing ? (
          <Card>
            <EmptyState
              icon={UserX}
              title="Agent not available"
              description="This agent doesn't exist, or your privileges don't let you see their performance."
            />
          </Card>
        ) : (
          <LoadError error={query.error} onRetry={() => void query.refetch()} />
        )}
      </div>
    );
  }

  return (
    <div className={cn('space-y-4 transition-opacity', query.isPlaceholderData && 'opacity-60')} aria-busy={query.isFetching}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        {back ?? <span />}
        <Updated at={query.dataUpdatedAt} failed={query.isRefetchError} />
      </div>
      <Card className="min-w-0">
        <CardBody className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
          {data ? (
            <>
              <span className="flex min-w-0 items-center gap-3">
                <Avatar name={data.agent.name} size={44} status={data.agent.availability} className="shrink-0" />
                <span className="min-w-0">
                  <span className="block truncate text-[17px] font-extrabold text-heading">
                    {data.agent.name}
                    {isSelf && <span className="ml-1.5 text-[13px] font-semibold text-muted">(you)</span>}
                  </span>
                  <span className="block truncate text-[12.5px] text-muted">
                    {[data.agent.roleName, data.agent.jobTitle, AVAILABILITY_LABELS[data.agent.availability], !data.agent.active && 'Deactivated']
                      .filter(Boolean)
                      .join(' · ')}
                  </span>
                </span>
              </span>
              <span className="text-[13px] text-body">
                <span className="font-bold text-heading tabular-nums">{data.openAssigned}</span> open {data.openAssigned === 1 ? 'ticket' : 'tickets'} assigned
                now
              </span>
            </>
          ) : (
            <SkeletonRegion label="Loading agent" className="flex items-center gap-3">
              <Skeleton className="size-11 rounded-full" />
              <span className="space-y-2">
                <Skeleton className="h-4 w-40" />
                <Skeleton className="h-3 w-56" />
              </span>
            </SkeletonRegion>
          )}
        </CardBody>
      </Card>
      {data ? <StatStrip items={totalsTiles(data.totals, { previous: data.previous, range })} /> : tilesSkeleton}
      {data ? (
        <div className={cn('grid gap-4', data.live && 'lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]')}>
          <TimeChart data={data} />
          {data.live && <AgentLive work={data.live} />}
        </div>
      ) : (
        <Card>{tableSkeleton('Loading chart')}</Card>
      )}
      {data ? <TicketsCard data={data} /> : <Card>{tableSkeleton('Loading tickets')}</Card>}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Page
// ---------------------------------------------------------------------------

export function PerformancePage() {
  const me = useMe();
  const router = useRouter();
  const params = useSearchParams();
  const requestedRange = params.get('range') as PerformanceRange | null;
  const range: PerformanceRange = requestedRange && PERFORMANCE_RANGES.includes(requestedRange) ? requestedRange : 'today';
  const others = viewsOthers(me.permissions);
  const requestedAgent = params.get('agent');
  // Without a privilege to see others the page only ever shows the agent's own figures
  const agentId = others ? requestedAgent : me.id;
  const allEveryone = me.permissions.includes('performance.view_all');
  const canExport = useCan()('performance.export');
  const [exporting, setExporting] = useState(false);

  return (
    <>
      <PageHeader
        title="Performance"
        description={
          !others
            ? 'Your tickets worked, replies and time logged.'
            : allEveryone
              ? "Your figures and every agent's. Choose an agent for time per ticket."
              : 'Your figures and your team’s. Choose an agent for time per ticket.'
        }
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Segmented
              label="Period"
              value={range}
              // Keeps the chosen agent; replace, so Back leaves the page rather than stepping through periods
              onChange={(v) => router.replace(pageHref(v, others ? (requestedAgent ?? undefined) : undefined), { scroll: false })}
              options={PERFORMANCE_RANGES.map((r) => ({ value: r, label: RANGE_LABEL[r] }))}
            />
            {canExport && (
              <Button icon={<Download />} onClick={() => setExporting(true)}>
                Export
              </Button>
            )}
          </div>
        }
      />
      {agentId ? (
        <AgentView key={agentId} id={agentId} range={range} isSelf={agentId === me.id} backHref={others ? pageHref(range) : null} />
      ) : (
        <TeamView range={range} />
      )}
      {exporting && <PerformanceExportDialog range={range} agentId={others ? agentId : null} onClose={() => setExporting(false)} />}
    </>
  );
}
