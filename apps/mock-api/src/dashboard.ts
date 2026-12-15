/**
 * Dashboard aggregation: counts, trends, SLA health and team load for one scope and range.
 * Uses the same visibility rules and SLA states as the ticket list, so every figure matches the list it links to.
 */
import {
  dashboardScopesFor,
  PRIORITIES,
  SOURCES,
  type AttentionTicket,
  type DashboardAgentLoad,
  type DashboardCompany,
  type DashboardKpi,
  type DashboardQuery,
  type DashboardSummary,
  type Priority,
  type SlaTimer,
  type Source,
  type TicketSummary,
} from '@helpdesk/api';
import { canSeeTicket, type Ctx } from './access';
import { db, type TicketRec } from './db';
import { forbidden } from './errors';
import { isActive, openCountFor, toCompany, toTicketSummary } from './serialize';

const HOUR = 3_600_000;
const ms = (iso: string | null) => (iso ? new Date(iso).getTime() : null);

/** The timer that matters now: first response until answered, then resolution. */
function currentTimer(s: TicketSummary): { kind: AttentionTicket['timer']; timer: SlaTimer } {
  return s.sla.firstResponse.completedAt ? { kind: 'resolution', timer: s.sla.resolution } : { kind: 'first_response', timer: s.sla.firstResponse };
}

/** Worst state across the timers still running (same rule as the list's SLA filter). */
function liveSlaState(s: TicketSummary): 'breached' | 'at_risk' | 'paused' | 'on_track' {
  const running = [s.sla.firstResponse, s.sla.resolution].filter((t) => !t.completedAt);
  if (running.some((t) => t.state === 'breached')) return 'breached';
  if (running.some((t) => t.state === 'at_risk')) return 'at_risk';
  if (running.some((t) => t.state === 'paused')) return 'paused';
  return 'on_track';
}

/**
 * State of a ticket at a past moment, rebuilt from its timestamps (for trends and "previous" values).
 * Pauses are not recorded historically, so past states ignore them.
 */
function stateAt(t: TicketRec, at: number) {
  const created = ms(t.createdAt)!;
  const resolved = ms(t.resolvedAt);
  const active = created <= at && (resolved === null || resolved > at);
  if (!active) return { active: false, breached: false, atRisk: false };
  const responded = ms(t.firstRespondedAt);
  const awaitingResponse = responded === null || responded > at;
  const frDue = ms(t.firstResponseDueAt)!;
  const resDue = ms(t.resolutionDueAt)!;
  const breached = (awaitingResponse && frDue < at) || resDue < at;
  const due = awaitingResponse ? frDue : resDue;
  const window = due - created;
  const atRisk = !breached && due - at < Math.max(window * 0.25, 10 * 60_000);
  return { active: true, breached, atRisk };
}

const median = (values: number[]) => {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return Math.round(sorted.length % 2 ? sorted[mid]! : (sorted[mid - 1]! + sorted[mid]!) / 2);
};

const firstResponseMins = (t: TicketRec) => (ms(t.firstRespondedAt)! - ms(t.createdAt)!) / 60_000;
const metAllTargets = (t: TicketRec) =>
  (!t.firstRespondedAt || ms(t.firstRespondedAt)! <= ms(t.firstResponseDueAt)!) && ms(t.resolvedAt)! <= ms(t.resolutionDueAt)!;

/**
 * Range boundaries and buckets, matching the ticket list's "created within" filter (from midnight, 0 / 7 / 30 days back)
 * so linked lists show the same tickets. Today: hourly buckets; 7d / 30d: daily, including today.
 */
export function frame(range: DashboardQuery['range'], now: number) {
  const start = new Date(now);
  start.setHours(0, 0, 0, 0);
  start.setDate(start.getDate() - (range === 'today' ? 0 : range === '7d' ? 7 : 30));
  const from = start.getTime();
  const buckets: number[] = [];
  for (let b = from; b <= now;) {
    buckets.push(b);
    if (range === 'today') b += HOUR;
    else {
      const next = new Date(b);
      next.setDate(next.getDate() + 1);
      b = next.getTime();
    }
  }
  // Previous period: the same length, immediately before
  const span = now - from;
  return { from, to: now, prevFrom: from - span, prevTo: from, buckets };
}

export function dashboardSummary(ctx: Ctx, query: DashboardQuery): DashboardSummary {
  const availableScopes = dashboardScopesFor({ permissions: [...ctx.permissions], groupIds: ctx.agent.groupIds });
  if (!availableScopes.includes(query.scope)) throw forbidden();

  const me = ctx.agent;
  const inScope = (t: TicketRec) => {
    if (t.mergedIntoId || !canSeeTicket(ctx, t)) return false;
    if (query.scope === 'me') return t.assigneeId === me.id;
    if (query.scope === 'groups') return t.assigneeId === me.id || (t.groupId !== null && me.groupIds.includes(t.groupId));
    return true;
  };

  const now = Date.now();
  const { from, to, prevFrom, prevTo, buckets } = frame(query.range, now);
  const tickets = db.tickets.filter(inScope);
  // Nobody is assigned to an unassigned ticket, so "My work" counts the unassigned tickets in the agent's groups instead
  const unassignedPool =
    query.scope === 'me'
      ? db.tickets.filter((t) => !t.mergedIntoId && !t.assigneeId && t.groupId !== null && me.groupIds.includes(t.groupId) && canSeeTicket(ctx, t))
      : tickets.filter((t) => !t.assigneeId);
  const active = tickets.filter(isActive);
  const summaries = new Map(active.map((t) => [t.id, toTicketSummary(t)]));
  const live = active.map((t) => ({ t, s: summaries.get(t.id)!, state: liveSlaState(summaries.get(t.id)!) }));

  const bucketEnd = (i: number) => Math.min(buckets[i + 1] ?? to, to);
  const within = (iso: string | null, a: number, b: number) => {
    const v = ms(iso);
    return v !== null && v >= a && v < b;
  };

  // Live counts: value now, value at the start of the range, and a snapshot at the end of each bucket
  const snapshot = (at: number) => {
    let open = 0;
    let breached = 0;
    let atRisk = 0;
    for (const t of tickets) {
      const s = stateAt(t, at);
      if (!s.active) continue;
      open++;
      if (s.breached) breached++;
      else if (s.atRisk) atRisk++;
    }
    // Assignment history is not kept, so past "unassigned" uses today's assignment
    const unassigned = unassignedPool.filter((t) => stateAt(t, at).active).length;
    return { open, unassigned, breached, atRisk };
  };
  const current = {
    open: active.length,
    unassigned: unassignedPool.filter(isActive).length,
    breached: live.filter((x) => x.state === 'breached').length,
    atRisk: live.filter((x) => x.state === 'at_risk').length,
  };
  const start = snapshot(from);
  const snapshots = buckets.map((_, i) => (i === buckets.length - 1 ? current : snapshot(bucketEnd(i))));
  const liveKpi = (key: keyof typeof current): DashboardKpi => ({ value: current[key], previous: start[key], trend: snapshots.map((s) => s[key]) });

  // Flow measures within a period
  const resolvedIn = (a: number, b: number) => tickets.filter((t) => within(t.resolvedAt, a, b));
  const respondedIn = (a: number, b: number) => tickets.filter((t) => within(t.firstRespondedAt, a, b)).map(firstResponseMins);
  const resolvedNow = resolvedIn(from, to);

  const volume = buckets.map((b, i) => ({
    at: new Date(b).toISOString(),
    created: tickets.filter((t) => within(t.createdAt, b, bucketEnd(i))).length,
    resolved: tickets.filter((t) => within(t.resolvedAt, b, bucketEnd(i))).length,
  }));

  const attention: AttentionTicket[] = live
    .filter((x) => x.state !== 'paused')
    .map((x) => ({ ...x, current: currentTimer(x.s) }))
    .sort((a, b) => ms(a.current.timer.dueAt)! - ms(b.current.timer.dueAt)!)
    .slice(0, 8)
    .map(({ s, current: c }) => ({
      id: s.id,
      displayId: s.displayId,
      subject: s.subject,
      priority: s.priority,
      company: s.company,
      requesterVip: s.requester.vip,
      assignee: s.assignee,
      timer: c.kind,
      dueAt: c.timer.dueAt,
      slaState: c.timer.state === 'breached' ? 'breached' : c.timer.state === 'at_risk' ? 'at_risk' : 'on_track',
    }));

  const byPriority = Object.fromEntries(PRIORITIES.map((p) => [p, active.filter((t) => t.priority === p).length])) as Record<Priority, number>;
  const bySource = Object.fromEntries(SOURCES.map((s) => [s, tickets.filter((t) => t.source === s && within(t.createdAt, from, to)).length])) as Record<
    Source,
    number
  >;

  const companyCounts = new Map<string, { open: number; breached: number }>();
  for (const x of live) {
    if (!x.t.companyId) continue;
    const c = companyCounts.get(x.t.companyId) ?? { open: 0, breached: 0 };
    c.open++;
    if (x.state === 'breached') c.breached++;
    companyCounts.set(x.t.companyId, c);
  }
  const topCompanies: DashboardCompany[] = [...companyCounts.entries()]
    .sort((a, b) => b[1].open - a[1].open || b[1].breached - a[1].breached)
    .slice(0, 5)
    .map(([id, counts]) => {
      const company = toCompany(db.companies.find((c) => c.id === id)!);
      return { id, name: company.name, vip: company.vip, planName: company.planName, ...counts };
    });

  let team: DashboardAgentLoad[] | null = null;
  if (query.scope !== 'me') {
    const agents = db.agents.filter((a) => a.active && (query.scope === 'all' || a.id === me.id || a.groupIds.some((g) => me.groupIds.includes(g))));
    team = agents
      .map((a) => ({
        agentId: a.id,
        name: a.name,
        availability: a.availability,
        leaveUntil: a.availability === 'on_leave' ? (a.leaveUntil ?? null) : null,
        open: openCountFor(a.id),
        max: a.maxOpenTickets,
        breached: db.tickets.filter((t) => t.assigneeId === a.id && !t.mergedIntoId && isActive(t) && liveSlaState(toTicketSummary(t)) === 'breached').length,
      }))
      .sort((a, b) => b.open / Math.max(1, b.max) - a.open / Math.max(1, a.max) || a.name.localeCompare(b.name));
  }

  const counts = live.reduce((acc, x) => ({ ...acc, [x.state]: acc[x.state] + 1 }), { on_track: 0, at_risk: 0, breached: 0, paused: 0 } as Record<
    ReturnType<typeof liveSlaState>,
    number
  >);

  return {
    scope: query.scope,
    range: query.range,
    availableScopes,
    generatedAt: new Date(now).toISOString(),
    bucket: query.range === 'today' ? 'hour' : 'day',
    kpis: {
      open: liveKpi('open'),
      unassigned: liveKpi('unassigned'),
      slaBreached: liveKpi('breached'),
      slaAtRisk: liveKpi('atRisk'),
      resolved: {
        value: resolvedNow.length,
        previous: resolvedIn(prevFrom, prevTo).length,
        trend: volume.map((v) => v.resolved),
      },
      firstResponseMins: {
        value: median(respondedIn(from, to)),
        previous: median(respondedIn(prevFrom, prevTo)),
        trend: buckets.map((b, i) => median(respondedIn(b, bucketEnd(i)))),
      },
    },
    volume,
    sla: {
      onTrack: counts.on_track,
      atRisk: counts.at_risk,
      breached: counts.breached,
      paused: counts.paused,
      compliancePct: resolvedNow.length ? Math.round((resolvedNow.filter(metAllTargets).length / resolvedNow.length) * 100) : null,
      resolvedCount: resolvedNow.length,
    },
    attention,
    byPriority,
    bySource,
    topCompanies,
    team,
  };
}
