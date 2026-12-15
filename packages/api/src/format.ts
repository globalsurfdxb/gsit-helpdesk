/** Presentation helpers shared by web and mobile. No business rules here. */
import type { Agent, Availability, Priority, SlaState, Source, StatusCategory } from './types';

/** 3725 -> "1h 2m"; with clock: "1:02:05" */
export function formatDuration(totalSeconds: number, opts: { clock?: boolean } = {}): string {
  const s = Math.max(0, Math.floor(totalSeconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  if (opts.clock) {
    const mm = String(m).padStart(2, '0');
    const ss = String(sec).padStart(2, '0');
    return h > 0 ? `${h}:${mm}:${ss}` : `${mm}:${ss}`;
  }
  if (h > 0) return m > 0 ? `${h}h ${m}m` : `${h}h`;
  return `${m}m`;
}

/** Signed relative time: "in 25m", "3h ago", "2d ago" */
export function formatRelative(iso: string, now: number = Date.now()): string {
  const diff = new Date(iso).getTime() - now;
  const min = Math.round(Math.abs(diff) / 60_000);
  if (min < 1) return 'just now';
  let text: string;
  if (min < 60) text = `${min}m`;
  else if (min < 60 * 24) {
    const h = Math.floor(min / 60);
    const m = min % 60;
    text = m && h < 10 ? `${h}h ${m}m` : `${h}h`;
  } else text = `${Math.round(min / 1440)}d`;
  return diff >= 0 ? `in ${text}` : `${text} ago`;
}

export function formatDateTime(iso: string): string {
  return new Date(iso).toLocaleString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
}

export function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
}

export function initials(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (!words.length) return '?';
  return (words.length === 1 ? words[0]!.slice(0, 2) : `${words[0]![0]}${words[words.length - 1]![0]}`).toUpperCase();
}

export const PRIORITY_LABELS: Record<Priority, string> = { low: 'Low', medium: 'Medium', high: 'High', urgent: 'Urgent' };

export const SOURCE_LABELS: Record<Source, string> = {
  email: 'Email',
  whatsapp: 'WhatsApp',
  chat: 'Chat',
  phone: 'Phone',
  portal: 'Portal',
  walk_in: 'Walk-in',
};

export const STATUS_CATEGORY_LABELS: Record<StatusCategory, string> = {
  open: 'Open',
  pending: 'Pending (SLA paused)',
  resolved: 'Resolved',
  closed: 'Closed',
};

export const SLA_LABELS: Record<SlaState, string> = {
  on_track: 'On track',
  at_risk: 'At risk',
  breached: 'Overdue',
  met: 'Met',
  paused: 'Paused',
};

export const AVAILABILITY_LABELS: Record<Availability, string> = {
  online: 'Online',
  away: 'Away',
  on_leave: 'On leave',
  offline: 'Offline',
};

export const AVAILABILITY_HINTS: Record<Availability, string> = {
  online: 'Receiving round-robin tickets',
  away: 'Paused from round-robin',
  on_leave: 'Excluded from round-robin',
  offline: 'Not receiving tickets',
};

/** "On leave until 18 Dec"; the plain label for every other state. */
export function availabilityText(agent: Pick<Agent, 'availability' | 'leaveUntil'>): string {
  if (agent.availability === 'on_leave' && agent.leaveUntil) {
    return `On leave until ${new Date(agent.leaveUntil).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}`;
  }
  return AVAILABILITY_LABELS[agent.availability];
}
