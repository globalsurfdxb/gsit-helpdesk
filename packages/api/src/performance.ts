/**
 * Performance contract: each agent's work (tickets worked, replies, time logged) for a range, and who is
 * working on what now. The backend computes every figure and enforces who may see whom; the front end
 * only displays it.
 */
import { z } from 'zod';
import type { Permission } from './permissions';
import type { AgentRef, Availability, ID, ISODate, StatusCategory } from './types';

/** Today (hourly buckets), the last 7 or 30 days including today (daily buckets), as on the dashboard. */
export const PERFORMANCE_RANGES = ['today', '7d', '30d'] as const;
export type PerformanceRange = (typeof PERFORMANCE_RANGES)[number];

export const performanceQuerySchema = z.object({ range: z.enum(PERFORMANCE_RANGES, { error: 'Choose today, 7d or 30d' }) }).strict();
export type PerformanceQuery = z.infer<typeof performanceQuerySchema>;

/** Privileges that let an agent see other agents' figures */
const VIEWER_PRIVILEGES: Permission[] = ['performance.view_team', 'performance.view_all'];

interface PerformancePerson {
  id: ID;
  groupIds: readonly ID[];
  permissions: readonly Permission[];
}

/**
 * Whether `viewer` may see `target`'s figures. Everyone sees their own. "View everyone's performance"
 * sees all agents. "View team performance" sees members of the viewer's groups who don't view
 * performance themselves (a lead sees their agents, not other leads or admins). The API uses the same rule.
 */
export function canViewPerformance(viewer: PerformancePerson, target: PerformancePerson): boolean {
  if (viewer.id === target.id) return true;
  if (viewer.permissions.includes('performance.view_all')) return true;
  if (!viewer.permissions.includes('performance.view_team')) return false;
  if (VIEWER_PRIVILEGES.some((p) => target.permissions.includes(p))) return false;
  return target.groupIds.some((g) => viewer.groupIds.includes(g));
}

/** What the Performance page offers: only my figures, or a team list too */
export const viewsOthers = (permissions: readonly Permission[]) => VIEWER_PRIVILEGES.some((p) => permissions.includes(p));

export interface PerformanceTotals {
  /** Distinct tickets the agent logged time on, replied to, added a note to or changed */
  ticketsWorked: number;
  /** Tickets the agent moved to a resolved or closed status */
  resolved: number;
  replies: number;
  notes: number;
  /** Seconds logged, by when each entry started; a running timer counts up to now */
  timeSeconds: number;
  billableSeconds: number;
  timeEntries: number;
}

/** A ticket as the viewer may see it: subject only when the viewer can open the ticket */
export interface PerformanceTicketRef {
  id: ID;
  displayId: string;
  /** null when the viewer can't open this ticket */
  subject: string | null;
}

export interface PerformanceAgent extends AgentRef {
  roleName: string;
  jobTitle: string | null;
  availability: Availability;
  active: boolean;
}

/** What an agent is doing now. Viewing and typing come from open ticket pages. */
export interface LiveWork {
  timer: { ticket: PerformanceTicketRef; startedAt: ISODate } | null;
  viewing: { ticket: PerformanceTicketRef; typing: boolean; since: ISODate }[];
}

export interface PerformanceOverviewRow {
  agent: PerformanceAgent;
  totals: PerformanceTotals;
  /** Open and pending tickets assigned now */
  openAssigned: number;
  /** Set only for viewers with "See who is working now" */
  live: LiveWork | null;
}

export interface PerformanceOverview {
  range: PerformanceRange;
  from: ISODate;
  to: ISODate;
  /** The viewer's own row comes first */
  rows: PerformanceOverviewRow[];
  /** Sums of the rows */
  totals: PerformanceTotals;
  canSeeLive: boolean;
  generatedAt: ISODate;
}

export interface PerformanceBucket {
  at: ISODate;
  timeSeconds: number;
  ticketsWorked: number;
}

export interface PerformanceTicketRow {
  ticket: PerformanceTicketRef;
  status: { name: string; category: StatusCategory } | null;
  companyName: string | null;
  /** In the range */
  timeSeconds: number;
  billableSeconds: number;
  entries: number;
  replies: number;
  notes: number;
  resolvedByAgent: boolean;
  /** The agent's latest time entry, reply, note or change on it in the range */
  lastWorkedAt: ISODate;
  /** A timer is running on it now */
  timerRunning: boolean;
}

export interface PerformanceDetail {
  agent: PerformanceAgent;
  range: PerformanceRange;
  from: ISODate;
  to: ISODate;
  totals: PerformanceTotals;
  /** The same measures for the previous period of equal length */
  previous: PerformanceTotals;
  openAssigned: number;
  buckets: PerformanceBucket[];
  /** Tickets worked in the range, most recently worked first */
  tickets: PerformanceTicketRow[];
  live: LiveWork | null;
  generatedAt: ISODate;
}

export interface PerformanceLive {
  rows: { agent: PerformanceAgent; work: LiveWork }[];
  generatedAt: ISODate;
}

// ---------------------------------------------------------------------------
// Export
// ---------------------------------------------------------------------------

/** What an export can contain; each part is a sheet in Excel, and CSV holds exactly one */
export const PERFORMANCE_EXPORT_SECTIONS = ['summary', 'tickets', 'entries'] as const;
export type PerformanceExportSection = (typeof PERFORMANCE_EXPORT_SECTIONS)[number];

export const PERFORMANCE_EXPORT_SECTION_INFO: Record<PerformanceExportSection, { label: string; description: string }> = {
  summary: { label: 'Agent summary', description: 'One row per agent: totals for the period.' },
  tickets: { label: 'Time per ticket', description: 'One row per agent and ticket worked.' },
  entries: { label: 'Time entries', description: 'Every time entry logged, for timesheets and billing.' },
};

/** Columns of each part, in file order. Hours are decimal (1.5 = 1h 30m). */
export const PERFORMANCE_EXPORT_COLUMNS = {
  summary: {
    agent: 'Agent',
    role: 'Role',
    jobTitle: 'Job title',
    account: 'Account',
    ticketsWorked: 'Tickets worked',
    resolved: 'Resolved',
    replies: 'Replies',
    notes: 'Notes',
    timeHours: 'Time logged (h)',
    billableHours: 'Billable (h)',
    billablePercent: 'Billable %',
    timeEntries: 'Time entries',
    openAssigned: 'Open tickets now',
  },
  tickets: {
    agent: 'Agent',
    ticket: 'Ticket',
    subject: 'Subject',
    status: 'Status',
    company: 'Company',
    timeHours: 'Time (h)',
    billableHours: 'Billable (h)',
    timeEntries: 'Time entries',
    replies: 'Replies',
    notes: 'Notes',
    resolved: 'Resolved by agent',
    lastWorkedAt: 'Last worked',
  },
  entries: {
    agent: 'Agent',
    ticket: 'Ticket',
    subject: 'Subject',
    startedAt: 'Started',
    endedAt: 'Ended',
    durationHours: 'Duration (h)',
    billable: 'Billable',
    source: 'Source',
    note: 'Note',
  },
} as const satisfies Record<PerformanceExportSection, Record<string, string>>;
export type PerformanceExportColumn<S extends PerformanceExportSection> = keyof (typeof PERFORMANCE_EXPORT_COLUMNS)[S];

/** Every column of a part, in file order */
export const performanceExportColumns = <S extends PerformanceExportSection>(section: S) =>
  Object.keys(PERFORMANCE_EXPORT_COLUMNS[section]) as PerformanceExportColumn<S>[];

/** Longest custom period, in days (a year, leap years included) */
export const PERFORMANCE_EXPORT_MAX_DAYS = 366;
export const PERFORMANCE_EXPORT_PERIODS = [...PERFORMANCE_RANGES, 'custom'] as const;
export type PerformanceExportPeriod = (typeof PERFORMANCE_EXPORT_PERIODS)[number];

const columnList = <S extends PerformanceExportSection>(section: S) =>
  z
    .array(z.enum(performanceExportColumns(section) as [string, ...string[]]) as unknown as z.ZodType<PerformanceExportColumn<S>>)
    .max(performanceExportColumns(section).length)
    .optional();
const exportDate = z.iso.date({ error: 'Enter a valid date' });
const DAY_MS = 86_400_000;

/**
 * An export request. Leave agentIds out for everyone the viewer can see. A part is included when its
 * column list is given; Excel takes any parts, CSV exactly one. Custom periods are whole days, from and to
 * included, in the helpdesk's time zone.
 */
export const performanceExportSchema = z
  .object({
    agentIds: z.array(z.string().min(1)).max(500).optional(),
    period: z.enum(PERFORMANCE_EXPORT_PERIODS, { error: 'Choose a period' }),
    from: exportDate.optional(),
    to: exportDate.optional(),
    format: z.enum(['xlsx', 'csv'], { error: 'Choose Excel or CSV' }),
    summary: columnList('summary'),
    tickets: columnList('tickets'),
    entries: columnList('entries'),
  })
  .strict()
  .superRefine((v, ctx) => {
    if (v.agentIds && !v.agentIds.length) ctx.addIssue({ code: 'custom', message: 'Choose at least one agent', path: ['agentIds'] });
    if (v.period === 'custom') {
      if (!v.from) ctx.addIssue({ code: 'custom', message: 'Enter the first day', path: ['from'] });
      if (!v.to) ctx.addIssue({ code: 'custom', message: 'Enter the last day', path: ['to'] });
      if (v.from && v.to) {
        const days = (Date.parse(v.to) - Date.parse(v.from)) / DAY_MS + 1;
        if (days < 1) ctx.addIssue({ code: 'custom', message: 'The last day must be on or after the first day', path: ['to'] });
        else if (days > PERFORMANCE_EXPORT_MAX_DAYS)
          ctx.addIssue({ code: 'custom', message: `Choose up to ${PERFORMANCE_EXPORT_MAX_DAYS} days`, path: ['to'] });
      }
    }
    const parts = PERFORMANCE_EXPORT_SECTIONS.filter((s) => v[s] !== undefined);
    if (!parts.length) ctx.addIssue({ code: 'custom', message: 'Choose what to export', path: ['sections'] });
    if (v.format === 'csv' && parts.length > 1)
      ctx.addIssue({ code: 'custom', message: 'A CSV file holds one part. Choose one, or use Excel.', path: ['sections'] });
    for (const s of parts) if (!v[s]!.length) ctx.addIssue({ code: 'custom', message: 'Choose at least one column', path: [s] });
  });
export type PerformanceExportInput = z.input<typeof performanceExportSchema>;
export type PerformanceExportData = z.output<typeof performanceExportSchema>;
