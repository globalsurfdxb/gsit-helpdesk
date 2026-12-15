/**
 * SLA clocks. Targets come from the company's SLA policy and count only the policy's business hours, in the
 * company's time zone. The resolution clock pauses while a ticket is in a Pending-type status; each paused
 * spell pushes the due time back by the working time it lasted. First response never pauses.
 */
import {
  addWorkingMinutes,
  DEFAULT_TIME_ZONE,
  formatBusinessHours,
  timeZoneLabel,
  workingMsBetween,
  type BusinessHours,
  type SlaTimer,
  type TicketSla,
} from '@helpdesk/api';
import { db, type SlaPolicyRec, type TicketRec } from './db';
import { effectivePolicy, targetsOf } from './plans';

const MINUTE = 60_000;
const iso = (ms: number) => new Date(ms).toISOString();

export interface SlaClock {
  policy: SlaPolicyRec;
  hours: BusinessHours;
  timeZone: string;
}

/** The policy, hours and time zone a ticket's clocks follow */
export function slaClock(t: Pick<TicketRec, 'companyId'>): SlaClock {
  const company = t.companyId ? db.companies.find((c) => c.id === t.companyId) : undefined;
  const policy = effectivePolicy(company);
  return { policy, hours: policy.hours, timeZone: company?.timeZone ?? DEFAULT_TIME_ZONE };
}

/** "Mon–Fri, 09:00–18:00 · London time" or "24/7" */
export const hoursLabel = (clock: SlaClock) => (clock.hours.alwaysOpen ? '24/7' : `${formatBusinessHours(clock.hours)} · ${timeZoneLabel(clock.timeZone)}`);

export const openPause = (t: TicketRec) => {
  const last = t.slaPauses.at(-1);
  return last && last.to === null ? last : undefined;
};

/** Working time of one paused spell */
export const pausedWorkingMs = (from: string, to: string, clock: SlaClock) => workingMsBetween(Date.parse(from), Date.parse(to), clock.hours, clock.timeZone);

/**
 * Due times from the ticket's current policy, hours and time zone, counted from when it was raised.
 * Finished pauses push the resolution due time back; an open pause is added when it ends.
 */
export function dueTimes(t: TicketRec, clock = slaClock(t)) {
  const created = Date.parse(t.createdAt);
  const target = targetsOf(clock.policy)[t.priority];
  const paused = t.slaPauses.reduce((sum, p) => sum + (p.to ? pausedWorkingMs(p.from, p.to, clock) : 0), 0);
  return {
    firstResponseDueAt: iso(addWorkingMinutes(created, target.firstResponseMinutes, clock.hours, clock.timeZone)),
    resolutionDueAt: iso(addWorkingMinutes(created, target.resolutionMinutes + paused / MINUTE, clock.hours, clock.timeZone)),
  };
}

/** A due time pushed back by `ms` of working time */
export const extendDue = (dueIso: string, ms: number, clock: SlaClock) => iso(addWorkingMinutes(Date.parse(dueIso), ms / MINUTE, clock.hours, clock.timeZone));

function timer(createdIso: string, dueIso: string, completedIso: string | null, pausedAt: string | null, clock: SlaClock, now: number): SlaTimer {
  const due = Date.parse(dueIso);
  if (completedIso) return { dueAt: dueIso, completedAt: completedIso, state: Date.parse(completedIso) <= due ? 'met' : 'breached', pausedAt: null };
  // A clock paused after its due time had already passed stays breached
  if (pausedAt) return { dueAt: dueIso, completedAt: null, state: Date.parse(pausedAt) > due ? 'breached' : 'paused', pausedAt };
  if (now > due) return { dueAt: dueIso, completedAt: null, state: 'breached', pausedAt: null };
  // At risk in the last quarter of the working time, or the last 10 working minutes
  const window = workingMsBetween(Date.parse(createdIso), due, clock.hours, clock.timeZone);
  const left = workingMsBetween(now, due, clock.hours, clock.timeZone);
  return { dueAt: dueIso, completedAt: null, state: left < Math.max(window * 0.25, 10 * MINUTE) ? 'at_risk' : 'on_track', pausedAt: null };
}

export function slaOf(t: TicketRec, now = Date.now()): TicketSla {
  const clock = slaClock(t);
  return {
    policyName: clock.policy.name,
    hoursLabel: hoursLabel(clock),
    firstResponse: timer(t.createdAt, t.firstResponseDueAt, t.firstRespondedAt, null, clock, now),
    resolution: timer(t.createdAt, t.resolutionDueAt, t.resolvedAt, openPause(t)?.from ?? null, clock, now),
  };
}

/** "Thu 18 Dec, 12:30 London time" */
export function formatDue(dueIso: string, clock: SlaClock) {
  const when = new Date(dueIso).toLocaleString('en-GB', {
    timeZone: clock.timeZone,
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
  return `${when} ${timeZoneLabel(clock.timeZone)}`;
}
