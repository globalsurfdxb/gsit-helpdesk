/**
 * Presentation helpers for the dashboard: ticket-list links that match each figure, bucket labels and
 * change chips. No counting here: every number comes from GET /dashboard.
 */
import { formatDuration, type DashboardKpi, type DashboardRange, type DashboardScope, type TicketFilters } from '@helpdesk/api';
import type { KpiDelta } from '@helpdesk/ui';

export const OPEN: TicketFilters = { statusCategories: ['open', 'pending'] };

/** Ticket-list filters for the scope: assigned to me, my groups, or everything. */
export function scopeFilters(scope: DashboardScope, groupIds: string[]): TicketFilters {
  if (scope === 'me') return { assignees: ['me'] };
  if (scope === 'groups') return { groupIds };
  return {};
}

/** /tickets link with explicit filters (the list reads them from the URL). */
export function ticketsHref(filters: TicketFilters, extra: Record<string, string> = {}): string {
  const params = new URLSearchParams({ f: '1' });
  for (const [key, value] of Object.entries(filters)) {
    if (value === undefined || value === null || value === false) continue;
    if (Array.isArray(value)) {
      if (value.length) params.set(key, value.join(','));
    } else params.set(key, String(value));
  }
  for (const [key, value] of Object.entries(extra)) params.set(key, value);
  return `/tickets?${params.toString().replace(/%2C/g, ',')}`;
}

export const RANGE_LABEL: Record<DashboardRange, string> = { today: 'Today', '7d': '7 days', '30d': '30 days' };

/** What "previous" means for live counts (value at the start) and for flows (the period before). */
const SINCE: Record<DashboardRange, { live: string; flow: string }> = {
  today: { live: 'at midnight', flow: 'the same hours yesterday' },
  '7d': { live: '7 days ago', flow: 'the previous 7 days' },
  '30d': { live: '30 days ago', flow: 'the previous 30 days' },
};

/**
 * Change versus the previous value, shown as an absolute difference (clearer than % for small counts).
 * `better` says which direction is good, so fewer breaches shows green.
 */
export function kpiDelta(kpi: DashboardKpi, range: DashboardRange, opts: { kind: 'live' | 'flow'; better: 'up' | 'down'; minutes?: boolean }): KpiDelta | null {
  if (kpi.value === null || kpi.previous === null) return null;
  const diff = kpi.value - kpi.previous;
  const abs = Math.abs(diff);
  const amount = opts.minutes ? formatDuration(abs * 60) : String(abs);
  const since = SINCE[range][opts.kind];
  if (diff === 0) return { text: 'Same', direction: 'flat', sentiment: 'neutral', description: `No change from ${since}` };
  const up = diff > 0;
  const good = up === (opts.better === 'up');
  return {
    text: `${up ? '+' : '−'}${amount}`,
    direction: up ? 'up' : 'down',
    sentiment: good ? 'good' : 'bad',
    description: `${amount} ${opts.minutes ? (up ? 'slower' : 'faster') : up ? 'more' : 'fewer'} than ${since}`,
  };
}

/** Minutes as "18m" or "1h 20m"; a dash when there is nothing to measure. */
export const formatMinutes = (mins: number | null) => (mins === null ? '–' : formatDuration(mins * 60));

/** Tooltip and axis labels for a bucket start. */
export function bucketLabels(iso: string, bucket: 'hour' | 'day', range: DashboardRange) {
  const d = new Date(iso);
  if (bucket === 'hour') {
    const end = new Date(d.getTime() + 3_600_000);
    const hh = (x: Date) => x.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
    return { label: `${hh(d)}–${hh(end)}`, tick: hh(d) };
  }
  return {
    label: d.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' }),
    tick: range === '7d' ? d.toLocaleDateString('en-GB', { weekday: 'short' }) : d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }),
  };
}
