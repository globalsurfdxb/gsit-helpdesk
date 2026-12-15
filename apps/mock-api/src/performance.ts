/**
 * Performance: each agent's work for a range and who is working on what now.
 *
 * Visibility (same rule as the web app, see canViewPerformance): everyone sees their own figures;
 * "View team performance" adds members of the viewer's groups who don't view performance themselves;
 * "View everyone's performance" adds every agent. An agent the viewer may not see answers 404, so ids
 * can't be probed. Ticket subjects are shown only for tickets the viewer can open.
 */
import ExcelJS from 'exceljs';
import {
  canViewPerformance,
  PERFORMANCE_EXPORT_COLUMNS,
  PERFORMANCE_EXPORT_SECTION_INFO,
  PERFORMANCE_EXPORT_SECTIONS,
  performanceExportColumns,
  type PerformanceExportData,
  type PerformanceExportSection,
  type ID,
  type LiveWork,
  type PerformanceAgent,
  type PerformanceBucket,
  type PerformanceDetail,
  type PerformanceLive,
  type PerformanceOverview,
  type PerformanceQuery,
  type PerformanceTicketRef,
  type PerformanceTicketRow,
  type PerformanceTotals,
} from '@helpdesk/api';
import { canSeeTicket, effectivePermissions, requirePermission, type Ctx } from './access';
import { frame } from './dashboard';
import { db, type AgentRec, type TicketRec } from './db';
import { invalid, notFound } from './errors';
import { addTableSheet, csvFile, fileStamp, hours, XLSX_TYPE, type Cell } from './export';
import { allViewers } from './presence';
import { displayId, openCountFor } from './serialize';

const ms = (iso: string) => new Date(iso).getTime();
const iso = (n: number) => new Date(n).toISOString();
const NOTE_KINDS = new Set(['note_private', 'note_public']);

const viewerOf = (ctx: Ctx) => ({ id: ctx.agent.id, groupIds: ctx.agent.groupIds, permissions: [...ctx.permissions] });
const personOf = (a: AgentRec) => ({ id: a.id, groupIds: a.groupIds, permissions: effectivePermissions(a) });
const canView = (ctx: Ctx, a: AgentRec) => canViewPerformance(viewerOf(ctx), personOf(a));

function agentInfo(a: AgentRec): PerformanceAgent {
  return {
    id: a.id,
    name: a.name,
    roleName: db.roles.find((r) => r.id === a.roleId)?.name ?? 'Agent',
    jobTitle: a.jobTitle,
    availability: a.availability,
    active: a.active,
  };
}

function ticketRef(ctx: Ctx, ticketId: ID): PerformanceTicketRef {
  const t = db.tickets.find((x) => x.id === ticketId);
  if (!t) return { id: ticketId, displayId: 'Deleted ticket', subject: null };
  return { id: t.id, displayId: displayId(t.number), subject: canSeeTicket(ctx, t) ? t.subject : null };
}

const emptyTotals = (): PerformanceTotals => ({ ticketsWorked: 0, resolved: 0, replies: 0, notes: 0, timeSeconds: 0, billableSeconds: 0, timeEntries: 0 });

interface TicketWork {
  timeSeconds: number;
  billableSeconds: number;
  entries: number;
  replies: number;
  notes: number;
  resolved: boolean;
  last: number;
  timerRunning: boolean;
}

/** Names of statuses that count as resolving a ticket (activity records status names) */
const resolvingNames = () => new Set(db.statuses.filter((s) => s.category === 'resolved' || s.category === 'closed').map((s) => s.name));

/** An agent's time entries that started in [from, to), oldest first. A running entry counts up to now. */
function entriesIn(agentId: ID, from: number, to: number, now: number) {
  return db.timeEntries
    .filter((e) => e.agent.id === agentId && ms(e.startedAt) >= from && ms(e.startedAt) < to)
    .sort((a, b) => a.startedAt.localeCompare(b.startedAt))
    .map((e) => ({ entry: e, seconds: e.endedAt ? e.durationSeconds : Math.max(0, Math.floor((now - ms(e.startedAt)) / 1000)) }));
}

/** Everything one agent did in [from, to): time by when each entry started, replies, notes and changes */
function workOf(agentId: ID, from: number, to: number, now: number) {
  const byTicket = new Map<ID, TicketWork>();
  const events: { at: number; ticketId: ID; seconds: number }[] = [];
  const touch = (ticketId: ID, at: number) => {
    const w = byTicket.get(ticketId) ?? { timeSeconds: 0, billableSeconds: 0, entries: 0, replies: 0, notes: 0, resolved: false, last: 0, timerRunning: false };
    w.last = Math.max(w.last, at);
    byTicket.set(ticketId, w);
    return w;
  };
  const inRange = (at: number) => at >= from && at < to;

  for (const { entry: e, seconds } of entriesIn(agentId, from, to, now)) {
    const at = ms(e.startedAt);
    const w = touch(e.ticketId, e.endedAt ? ms(e.endedAt) : now);
    w.timeSeconds += seconds;
    if (e.billable) w.billableSeconds += seconds;
    w.entries++;
    if (!e.endedAt) w.timerRunning = true;
    events.push({ at, ticketId: e.ticketId, seconds });
  }
  for (const c of db.conversations) {
    if (c.author.type !== 'agent' || c.author.id !== agentId) continue;
    const at = ms(c.createdAt);
    if (!inRange(at)) continue;
    if (c.kind === 'reply') touch(c.ticketId, at).replies++;
    else if (NOTE_KINDS.has(c.kind)) touch(c.ticketId, at).notes++;
    else continue;
    events.push({ at, ticketId: c.ticketId, seconds: 0 });
  }
  const resolving = resolvingNames();
  for (const a of db.activity) {
    if (a.actor.type !== 'agent' || a.actor.id !== agentId) continue;
    const at = ms(a.createdAt);
    if (!inRange(at)) continue;
    const w = touch(a.ticketId, at);
    if (a.action === 'ticket.updated' && a.changes.some((c) => c.field === 'Status' && c.to !== null && resolving.has(c.to))) w.resolved = true;
    events.push({ at, ticketId: a.ticketId, seconds: 0 });
  }

  const totals = emptyTotals();
  totals.ticketsWorked = byTicket.size;
  for (const w of byTicket.values()) {
    totals.resolved += w.resolved ? 1 : 0;
    totals.replies += w.replies;
    totals.notes += w.notes;
    totals.timeSeconds += w.timeSeconds;
    totals.billableSeconds += w.billableSeconds;
    totals.timeEntries += w.entries;
  }
  return { totals, byTicket, events };
}

function liveOf(ctx: Ctx, agentId: ID): LiveWork {
  const running = db.timeEntries.find((e) => e.agent.id === agentId && !e.endedAt);
  return {
    timer: running ? { ticket: ticketRef(ctx, running.ticketId), startedAt: running.startedAt } : null,
    viewing: allViewers()
      .filter((v) => v.viewer.agent.id === agentId)
      .sort((a, b) => b.viewer.since.localeCompare(a.viewer.since))
      .map((v) => ({ ticket: ticketRef(ctx, v.ticketId), typing: v.viewer.typing, since: v.viewer.since })),
  };
}

const sumTotals = (list: PerformanceTotals[]) =>
  list.reduce<PerformanceTotals>((acc, t) => {
    for (const k of Object.keys(acc) as (keyof PerformanceTotals)[]) acc[k] += t[k];
    return acc;
  }, emptyTotals());

/** The agents the viewer may see: active ones, plus deactivated ones with work in the range */
function visibleAgents(ctx: Ctx) {
  return db.agents.filter((a) => canView(ctx, a));
}

/** The viewer first, then by name */
const byViewerThenName = (ctx: Ctx) => (x: { a: AgentRec }, y: { a: AgentRec }) =>
  x.a.id === ctx.agent.id ? -1 : y.a.id === ctx.agent.id ? 1 : x.a.name.localeCompare(y.a.name);

/** Agents listed for a period: active ones, the viewer, and deactivated ones with work in it */
function listedAgents(ctx: Ctx, from: number, to: number, now: number) {
  return visibleAgents(ctx)
    .map((a) => ({ a, work: workOf(a.id, from, to, now) }))
    .filter(({ a, work }) => a.active || work.totals.ticketsWorked > 0 || a.id === ctx.agent.id)
    .sort(byViewerThenName(ctx));
}

export function overview(ctx: Ctx, query: PerformanceQuery): PerformanceOverview {
  const now = Date.now();
  const { from, to } = frame(query.range, now);
  const live = ctx.permissions.has('performance.live');
  const rows = listedAgents(ctx, from, to, now).map(({ a, work }) => ({
    agent: agentInfo(a),
    totals: work.totals,
    openAssigned: openCountFor(a.id),
    live: live ? liveOf(ctx, a.id) : null,
  }));
  return {
    range: query.range,
    from: iso(from),
    to: iso(to),
    rows,
    totals: sumTotals(rows.map((r) => r.totals)),
    canSeeLive: live,
    generatedAt: iso(now),
  };
}

/** Time per ticket, most recently worked first. Details of a ticket the viewer can't open stay hidden. */
function ticketRows(ctx: Ctx, byTicket: Map<ID, TicketWork>): PerformanceTicketRow[] {
  return [...byTicket]
    .sort((x, y) => y[1].last - x[1].last)
    .map(([ticketId, w]) => {
      const t: TicketRec | undefined = db.tickets.find((x) => x.id === ticketId);
      const visible = t ? canSeeTicket(ctx, t) : false;
      const status = t ? db.statuses.find((s) => s.id === t.statusId) : undefined;
      return {
        ticket: ticketRef(ctx, ticketId),
        status: visible && status ? { name: status.name, category: status.category } : null,
        companyName: visible && t?.companyId ? (db.companies.find((c) => c.id === t.companyId)?.name ?? null) : null,
        timeSeconds: w.timeSeconds,
        billableSeconds: w.billableSeconds,
        entries: w.entries,
        replies: w.replies,
        notes: w.notes,
        resolvedByAgent: w.resolved,
        lastWorkedAt: iso(w.last),
        timerRunning: w.timerRunning,
      };
    });
}

/** A visible agent, or 404: unknown and not-visible agents answer the same, so ids can't be probed */
function visibleAgent(ctx: Ctx, agentId: ID) {
  const a = db.agents.find((x) => x.id === agentId);
  if (!a || !canView(ctx, a)) throw notFound('Agent');
  return a;
}

export function agentDetail(ctx: Ctx, agentId: ID, query: PerformanceQuery): PerformanceDetail {
  const a = visibleAgent(ctx, agentId);
  const now = Date.now();
  const { from, to, prevFrom, prevTo, buckets } = frame(query.range, now);
  const work = workOf(a.id, from, to, now);
  const previous = workOf(a.id, prevFrom, prevTo, prevTo).totals;

  const series: PerformanceBucket[] = buckets.map((start, i) => {
    const end = buckets[i + 1] ?? to + 1;
    const inBucket = work.events.filter((e) => e.at >= start && e.at < end);
    return {
      at: iso(start),
      timeSeconds: inBucket.reduce((s, e) => s + e.seconds, 0),
      ticketsWorked: new Set(inBucket.map((e) => e.ticketId)).size,
    };
  });

  const tickets = ticketRows(ctx, work.byTicket);

  return {
    agent: agentInfo(a),
    range: query.range,
    from: iso(from),
    to: iso(to),
    totals: work.totals,
    previous,
    openAssigned: openCountFor(a.id),
    buckets: series,
    tickets,
    live: ctx.permissions.has('performance.live') ? liveOf(ctx, a.id) : null,
    generatedAt: iso(now),
  };
}

/** Who is working on what now, for the agents the viewer may see. Needs "See who is working now". */
export function live(ctx: Ctx): PerformanceLive {
  requirePermission(ctx, 'performance.live');
  return {
    rows: visibleAgents(ctx)
      .filter((a) => a.active)
      .map((a) => ({ agent: agentInfo(a), work: liveOf(ctx, a.id) })),
    generatedAt: new Date().toISOString(),
  };
}

// ---------------------------------------------------------------------------
// Export
// ---------------------------------------------------------------------------

const RANGE_NAMES = { today: 'Today', '7d': 'Last 7 days', '30d': 'Last 30 days' } as const;
const HIDDEN = 'Not visible to you';

/** Midnight at the start of a YYYY-MM-DD day, in the helpdesk's time zone (as the page's periods) */
function dayStart(ymd: string) {
  const [y, m, d] = ymd.split('-').map(Number) as [number, number, number];
  return new Date(y, m - 1, d).getTime();
}

/** The period to export: a page range, or whole days from and to included (not in the future) */
function exportPeriod(input: PerformanceExportData, now: number) {
  if (input.period !== 'custom') {
    const { from, to } = frame(input.period, now);
    return { from, to, label: RANGE_NAMES[input.period], slug: input.period === 'today' ? 'today' : input.period.replace('d', '-days') };
  }
  const today = new Date(now);
  today.setHours(0, 0, 0, 0);
  const first = dayStart(input.from!);
  const last = dayStart(input.to!);
  if (first > today.getTime()) throw invalid('The period can’t start in the future', { from: 'Choose today or earlier' });
  if (last > today.getTime()) throw invalid('The period can’t end after today', { to: 'Choose today or earlier' });
  const end = new Date(last);
  end.setDate(end.getDate() + 1);
  return { from: first, to: Math.min(now, end.getTime()), label: `${input.from} to ${input.to}`, slug: `${input.from}-to-${input.to}` };
}

const fileSlug = (text: string) =>
  text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '') || 'agent';

/** Width of a column in Excel, by what it holds */
const widthOf = (key: string) => (key === 'subject' || key === 'note' ? 44 : key.endsWith('At') ? 20 : key === 'agent' || key === 'company' ? 22 : 15);

/**
 * A performance report as Excel (one sheet per part, plus an About sheet) or CSV (one part). It covers only
 * agents the caller can view, uses the same figures as the page, and withholds the details of tickets the
 * caller can't open. Live "working now" data is never included.
 */
export async function exportPerformance(ctx: Ctx, input: PerformanceExportData): Promise<{ body: Buffer; fileName: string; contentType: string }> {
  requirePermission(ctx, 'performance.export');
  const now = Date.now();
  const period = exportPeriod(input, now);

  const people = input.agentIds
    ? [...new Set(input.agentIds)].map((id) => ({ a: visibleAgent(ctx, id), work: workOf(id, period.from, period.to, now) })).sort(byViewerThenName(ctx))
    : listedAgents(ctx, period.from, period.to, now);

  const ticketCells = (ticketId: ID) => {
    const ref = ticketRef(ctx, ticketId);
    return { ticket: ref.displayId, subject: ref.subject ?? HIDDEN, visible: ref.subject !== null };
  };

  const values: Record<PerformanceExportSection, () => Record<string, Cell>[]> = {
    summary: () =>
      people.map(({ a, work: { totals: t } }) => {
        const info = agentInfo(a);
        return {
          agent: info.name,
          role: info.roleName,
          jobTitle: info.jobTitle,
          account: info.active ? 'Active' : 'Deactivated',
          ticketsWorked: t.ticketsWorked,
          resolved: t.resolved,
          replies: t.replies,
          notes: t.notes,
          timeHours: hours(t.timeSeconds),
          billableHours: hours(t.billableSeconds),
          billablePercent: t.timeSeconds ? Math.round((t.billableSeconds / t.timeSeconds) * 100) : null,
          timeEntries: t.timeEntries,
          openAssigned: openCountFor(a.id),
        };
      }),
    tickets: () =>
      people.flatMap(({ a, work }) =>
        ticketRows(ctx, work.byTicket).map((r) => ({
          agent: a.name,
          ticket: r.ticket.displayId,
          subject: r.ticket.subject ?? HIDDEN,
          status: r.status?.name ?? null,
          company: r.companyName,
          timeHours: hours(r.timeSeconds),
          billableHours: hours(r.billableSeconds),
          timeEntries: r.entries,
          replies: r.replies,
          notes: r.notes,
          resolved: r.resolvedByAgent ? 'Yes' : 'No',
          lastWorkedAt: new Date(r.lastWorkedAt),
        })),
      ),
    entries: () =>
      people.flatMap(({ a }) =>
        entriesIn(a.id, period.from, period.to, now).map(({ entry: e, seconds }) => {
          const t = ticketCells(e.ticketId);
          return {
            agent: a.name,
            ticket: t.ticket,
            subject: t.subject,
            startedAt: new Date(e.startedAt),
            endedAt: e.endedAt ? new Date(e.endedAt) : null,
            durationHours: hours(seconds),
            billable: e.billable ? 'Yes' : 'No',
            source: e.source === 'timer' ? (e.endedAt ? 'Timer' : 'Timer (running)') : 'Manual',
            // An entry's note can describe the ticket: withheld with it
            note: t.visible ? e.note : null,
          };
        }),
      ),
  };

  const parts = PERFORMANCE_EXPORT_SECTIONS.filter((s) => input[s] !== undefined);
  // Columns in file order, whatever order they were ticked in
  const columnsOf = (s: PerformanceExportSection) => performanceExportColumns(s).filter((c) => (input[s] as string[]).includes(c as string)) as string[];
  const tableOf = (s: PerformanceExportSection) => {
    const cols = columnsOf(s);
    const labels = PERFORMANCE_EXPORT_COLUMNS[s] as Record<string, string>;
    return { cols, header: cols.map((c) => labels[c]!), rows: values[s]().map((r) => cols.map((c) => r[c] ?? null)) };
  };

  const who = people.length === 1 ? fileSlug(people[0]!.a.name) : 'team';
  const base = `performance-${who}-${period.slug}`;
  const stamp = fileStamp();

  if (input.format === 'csv') {
    const part = parts[0]!;
    const { header, rows } = tableOf(part);
    return { body: csvFile(header, rows), fileName: `${base}-${part}-${stamp}.csv`, contentType: 'text/csv; charset=utf-8' };
  }

  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'GSIT Helpdesk';
  const about = workbook.addWorksheet('About');
  about.columns = [
    { key: 'k', width: 22 },
    { key: 'v', width: 70 },
  ];
  about.addRows([
    ['Report', 'Performance'],
    ['Period', period.label],
    ['From', new Date(period.from)],
    ['To', new Date(period.to)],
    ['Agents', people.map(({ a }) => a.name).join(', ') || 'None'],
    ['Contents', parts.map((p) => PERFORMANCE_EXPORT_SECTION_INFO[p].label).join(', ')],
    ['Generated', new Date(now)],
    ['Generated by', ctx.agent.name],
    ['Notes', 'Hours are decimal (1.5 = 1 hour 30 minutes). Time counts by when each entry started; a running timer counts up to the time of export.'],
    ['', `Tickets you can’t open show their number only ("${HIDDEN}").`],
  ]);
  about.getColumn('k').font = { bold: true };
  for (const r of [3, 4, 7]) about.getRow(r).getCell(2).numFmt = 'dd mmm yyyy hh:mm';
  about.getColumn('v').alignment = { wrapText: true, vertical: 'top' };

  for (const part of parts) {
    const { cols, header, rows } = tableOf(part);
    const sheet = addTableSheet(
      workbook,
      PERFORMANCE_EXPORT_SECTION_INFO[part].label,
      cols.map((c, i) => ({ header: header[i]!, key: c, width: widthOf(c), date: c.endsWith('At') })),
      rows,
    );
    // Summary: a total row when there is more than one agent
    if (part === 'summary' && people.length > 1) {
      const sum = (k: string) => {
        const i = cols.indexOf(k);
        return i < 0 ? 0 : rows.reduce((acc, r) => acc + (typeof r[i] === 'number' ? (r[i] as number) : 0), 0);
      };
      const total = people.reduce((acc, { work }) => acc + work.totals.timeSeconds, 0);
      const billable = people.reduce((acc, { work }) => acc + work.totals.billableSeconds, 0);
      const cells = cols.map((c, i): Cell => {
        if (i === 0) return 'Total';
        if (c === 'billablePercent') return total ? Math.round((billable / total) * 100) : null;
        if (c === 'timeHours') return hours(total);
        if (c === 'billableHours') return hours(billable);
        return ['ticketsWorked', 'resolved', 'replies', 'notes', 'timeEntries', 'openAssigned'].includes(c) ? sum(c) : null;
      });
      const row = sheet.addRow(cells);
      row.font = { bold: true };
      row.border = { top: { style: 'thin' } };
    }
  }

  const buffer = await workbook.xlsx.writeBuffer();
  return { body: Buffer.from(buffer), fileName: `${base}-${stamp}.xlsx`, contentType: XLSX_TYPE };
}
