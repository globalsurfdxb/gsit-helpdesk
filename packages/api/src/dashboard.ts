/**
 * Dashboard contract: one aggregated summary per scope and range, computed by the backend.
 * The front end only displays it (no counting or SLA maths in the browser).
 */
import { z } from 'zod';
import type { Permission } from './permissions';
import type { AgentRef, Availability, ID, ISODate, Priority, SlaState, Source } from './types';

/** Whose tickets the dashboard counts: assigned to me, my groups (and me), or everything. */
export const DASHBOARD_SCOPES = ['me', 'groups', 'all'] as const;
export type DashboardScope = (typeof DASHBOARD_SCOPES)[number];

/** Today (hourly buckets), the last 7 or 30 days including today (daily buckets). */
export const DASHBOARD_RANGES = ['today', '7d', '30d'] as const;
export type DashboardRange = (typeof DASHBOARD_RANGES)[number];

export const dashboardQuerySchema = z.object({
  scope: z.enum(DASHBOARD_SCOPES, { error: 'Choose me, groups or all' }),
  range: z.enum(DASHBOARD_RANGES, { error: 'Choose today, 7d or 30d' }),
});
export type DashboardQuery = z.infer<typeof dashboardQuerySchema>;

/**
 * Scopes an agent may use. "groups" is for agents who run a team (assign privilege and at least one group);
 * "all" needs "View all tickets". The API enforces the same rule.
 */
export function dashboardScopesFor(agent: { permissions: readonly Permission[]; groupIds: readonly ID[] }): DashboardScope[] {
  const scopes: DashboardScope[] = ['me'];
  if (agent.groupIds.length && agent.permissions.includes('tickets.assign')) scopes.push('groups');
  if (agent.permissions.includes('tickets.view_all')) scopes.push('all');
  return scopes;
}

export interface DashboardKpi {
  /** null when there is nothing to measure (e.g. no first responses yet) */
  value: number | null;
  /** Same measure for the previous period of equal length (counts at the start of the range for live counts) */
  previous: number | null;
  /** One value per bucket, oldest first, for a sparkline */
  trend: (number | null)[];
}

export interface DashboardKpis {
  /** Open and pending tickets now */
  open: DashboardKpi;
  unassigned: DashboardKpi;
  slaBreached: DashboardKpi;
  slaAtRisk: DashboardKpi;
  /** Resolved or closed within the range */
  resolved: DashboardKpi;
  /** Median minutes to first response, for responses within the range */
  firstResponseMins: DashboardKpi;
}

export interface DashboardBucket {
  /** Start of the bucket */
  at: ISODate;
  created: number;
  resolved: number;
}

export interface DashboardSla {
  /** Open and pending tickets by the state of the timer that matters now */
  onTrack: number;
  atRisk: number;
  breached: number;
  paused: number;
  /** Share of tickets resolved in range that met every SLA target; null when none were resolved */
  compliancePct: number | null;
  resolvedCount: number;
}

export interface AttentionTicket {
  id: ID;
  displayId: string;
  subject: string;
  priority: Priority;
  company: { id: ID; name: string; vip: boolean } | null;
  requesterVip: boolean;
  assignee: AgentRef | null;
  timer: 'first_response' | 'resolution';
  dueAt: ISODate;
  slaState: Extract<SlaState, 'on_track' | 'at_risk' | 'breached'>;
}

export interface DashboardCompany {
  id: ID;
  name: string;
  vip: boolean;
  planName: string | null;
  open: number;
  breached: number;
}

export interface DashboardAgentLoad {
  agentId: ID;
  name: string;
  availability: Availability;
  leaveUntil: string | null;
  /** All open and pending tickets assigned to the agent (capacity counts every group) */
  open: number;
  max: number;
  breached: number;
}

export interface DashboardSummary {
  scope: DashboardScope;
  range: DashboardRange;
  availableScopes: DashboardScope[];
  generatedAt: ISODate;
  bucket: 'hour' | 'day';
  kpis: DashboardKpis;
  volume: DashboardBucket[];
  sla: DashboardSla;
  /** Open tickets closest to (or past) their SLA due time, most urgent first */
  attention: AttentionTicket[];
  /** Open and pending tickets */
  byPriority: Record<Priority, number>;
  /** Tickets created within the range */
  bySource: Record<Source, number>;
  topCompanies: DashboardCompany[];
  /** Agents in the scope (groups and all only) */
  team: DashboardAgentLoad[] | null;
}
