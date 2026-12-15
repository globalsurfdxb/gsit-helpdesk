/**
 * In-app notifications:
 * - unassigned_ticket: supervisors are told when round-robin finds no agent for a ticket, which then
 *   waits in the unassigned queue. Resolved once the ticket has an agent.
 * - onboarding_submitted: agents who manage clients are told when a client submits the onboarding
 *   form. Resolved once someone approves or rejects the request.
 * - client_update_submitted: the same, when an existing client sends corrections to their details.
 * - plan_expiry: agents who manage clients are told 30, 7 and 1 day before a company's plan expires, and once
 *   it has expired. Resolved when the plan is renewed or the reminder no longer applies.
 */
import { randomUUID } from 'node:crypto';
import { planDaysLeft, planExpiryStage, type AppNotification, type ID, type NotificationList, type PlanExpiryNotification } from '@helpdesk/api';
import { effectivePermissions, type Ctx } from './access';
import { db, type CompanyRec, type NotificationRec, type TicketRec } from './db';
import { findPlan } from './plans';
import { notFound } from './errors';
import { rt } from './realtime';
import { clientUpdateReference, displayId, onboardingReference } from './serialize';

const MAX_LISTED = 50;
const nowIso = () => new Date().toISOString();

const agentRef = (id: ID | null | undefined) => {
  const a = id ? db.agents.find((x) => x.id === id) : undefined;
  return a ? { id: a.id, name: a.name } : null;
};

export function toNotification(n: NotificationRec): AppNotification {
  const base = { id: n.id, createdAt: n.createdAt, readAt: n.readAt, resolvedAt: n.resolvedAt };
  if (n.kind === 'onboarding_submitted') {
    const sub = db.onboardingSubmissions.find((x) => x.id === n.submissionId);
    return {
      ...base,
      kind: n.kind,
      submission: {
        id: n.submissionId ?? '',
        reference: sub ? onboardingReference(sub.number) : 'Request',
        companyName: sub?.data.company.name ?? 'Request no longer available',
        contactName: sub?.data.primaryContact.name ?? '',
      },
      possibleDuplicate: Boolean(n.possibleDuplicate),
      outcome: sub && sub.status !== 'pending' ? sub.status : null,
      decidedBy: sub && sub.status !== 'pending' ? agentRef(sub.decidedById) : null,
    };
  }
  if (n.kind === 'client_update_submitted') {
    const req = db.clientUpdateRequests.find((x) => x.id === n.requestId);
    return {
      ...base,
      kind: n.kind,
      request: {
        id: n.requestId ?? '',
        reference: req ? clientUpdateReference(req.number) : 'Request',
        companyName: (req && db.companies.find((c) => c.id === req.companyId)?.name) ?? req?.companyName ?? 'Request no longer available',
        changeCount: n.changeCount ?? 0,
      },
      outcome: req && req.status !== 'pending' ? req.status : null,
      decidedBy: req && req.status !== 'pending' ? agentRef(req.decidedById) : null,
    };
  }
  if (n.kind === 'plan_expiry') {
    const company = db.companies.find((c) => c.id === n.companyId);
    return {
      ...base,
      kind: n.kind,
      company: {
        id: n.companyId ?? '',
        name: company?.name ?? 'Company no longer available',
        planName: findPlan(company?.planId)?.name ?? null,
      },
      expiresOn: n.expiresOn ?? '',
      stage: n.stage ?? 'd30',
      daysLeft: planDaysLeft(n.expiresOn ?? '', company?.timeZone ?? 'UTC'),
      outcome: n.outcome ?? null,
    };
  }
  const t = db.tickets.find((x) => x.id === n.ticketId);
  const group = db.groups.find((g) => g.id === n.groupId);
  return {
    ...base,
    kind: n.kind,
    ticket: {
      id: n.ticketId ?? '',
      displayId: t ? displayId(t.number) : 'Ticket',
      subject: t?.subject ?? 'Ticket no longer available',
      priority: t?.priority ?? 'medium',
    },
    group: { id: n.groupId ?? '', name: group?.name ?? 'Group' },
    reason: n.reason ?? '',
    assignedTo: agentRef(n.assignedToId),
  };
}

/** Agents who look after client records */
export const clientManagers = () => db.agents.filter((a) => a.active && effectivePermissions(a).includes('clients.manage'));

/** One notification per agent who manages clients */
export function alertOnboardingSubmitted(submissionId: ID, possibleDuplicate: boolean, at = nowIso()) {
  for (const agent of clientManagers()) {
    const n: NotificationRec = {
      id: `ntf_${randomUUID()}`,
      recipientId: agent.id,
      kind: 'onboarding_submitted',
      submissionId,
      possibleDuplicate,
      createdAt: at,
      readAt: null,
      resolvedAt: null,
    };
    db.notifications.push(n);
    rt.toAgent(agent.id, 'notification:created', toNotification(n));
  }
}

/** The request was approved or rejected: everyone's notification about it is resolved. */
export function resolveOnboarding(submissionId: ID, at = nowIso()) {
  for (const n of db.notifications) {
    if (n.kind !== 'onboarding_submitted' || n.submissionId !== submissionId || n.resolvedAt) continue;
    n.resolvedAt = at;
    rt.toAgent(n.recipientId, 'notification:updated', toNotification(n));
  }
}

/** A client sent corrections to their details: one notification per agent who manages clients */
export function alertClientUpdateSubmitted(requestId: ID, changeCount: number, at = nowIso()) {
  for (const agent of clientManagers()) {
    const n: NotificationRec = {
      id: `ntf_${randomUUID()}`,
      recipientId: agent.id,
      kind: 'client_update_submitted',
      requestId,
      changeCount,
      createdAt: at,
      readAt: null,
      resolvedAt: null,
    };
    db.notifications.push(n);
    rt.toAgent(agent.id, 'notification:created', toNotification(n));
  }
}

export function resolveClientUpdate(requestId: ID, at = nowIso()) {
  for (const n of db.notifications) {
    if (n.kind !== 'client_update_submitted' || n.requestId !== requestId || n.resolvedAt) continue;
    n.resolvedAt = at;
    rt.toAgent(n.recipientId, 'notification:updated', toNotification(n));
  }
}

// ---------------------------------------------------------------------------
// Plan expiry reminders
// ---------------------------------------------------------------------------

const isExpiryOf = (n: NotificationRec, company: CompanyRec) => n.kind === 'plan_expiry' && n.companyId === company.id;

/** Why an open reminder no longer applies, or null while it still does */
function expiryOutcome(n: NotificationRec): PlanExpiryNotification['outcome'] {
  const company = db.companies.find((c) => c.id === n.companyId);
  if (!company || !company.planId || !company.planExpiresOn) return 'removed';
  if (!company.active) return 'deactivated';
  if (company.planExpiresOn === n.expiresOn) return null;
  return company.planExpiresOn > (n.expiresOn ?? '') ? 'renewed' : 'changed';
}

/**
 * Brings plan expiry reminders up to date. Runs on a timer and whenever a company changes.
 * - An open reminder whose company was renewed, changed, deactivated or removed is resolved.
 * - Each active company with an expiry gets the reminder due now (30, 7, 1 day, expired) once per expiry date;
 *   only the current stage is sent, so a company already 5 days out gets the 7-day reminder and not the 30-day one.
 * - A newer stage replaces the older reminder for the same expiry date, so each company has one live reminder.
 */
export function checkPlanExpiry(now = Date.now()) {
  const at = new Date(now).toISOString();
  for (const n of db.notifications) {
    if (n.kind !== 'plan_expiry' || n.resolvedAt) continue;
    const outcome = expiryOutcome(n);
    if (!outcome) continue;
    n.outcome = outcome;
    n.resolvedAt = at;
    rt.toAgent(n.recipientId, 'notification:updated', toNotification(n));
  }

  for (const company of db.companies) {
    if (!company.active || !company.planId || !company.planExpiresOn) continue;
    const expiresOn = company.planExpiresOn;
    const stage = planExpiryStage(planDaysLeft(expiresOn, company.timeZone, now));
    if (!stage) continue;
    const forDate = db.notifications.filter((n) => isExpiryOf(n, company) && n.expiresOn === expiresOn);
    if (forDate.some((n) => n.stage === stage && !n.resolvedAt)) continue;
    // Earlier stages for this date, and ones resolved before the company was reactivated or the date restored, make way
    // (the new reminder's notification:created refreshes each recipient's list)
    const replaced = new Set(forDate.map((n) => n.id));
    if (replaced.size) db.notifications = db.notifications.filter((n) => !replaced.has(n.id));
    for (const agent of clientManagers()) {
      const n: NotificationRec = {
        id: `ntf_${randomUUID()}`,
        recipientId: agent.id,
        kind: 'plan_expiry',
        companyId: company.id,
        expiresOn,
        stage,
        outcome: null,
        createdAt: at,
        readAt: null,
        resolvedAt: null,
      };
      db.notifications.push(n);
      rt.toAgent(agent.id, 'notification:created', toNotification(n));
    }
  }
}

/** Who looks after a group's queue: its members who can assign, plus anyone who can see and assign every ticket. */
export function supervisorsOf(groupId: ID) {
  return db.agents.filter((a) => {
    if (!a.active) return false;
    const permissions = new Set(effectivePermissions(a));
    if (!permissions.has('tickets.assign')) return false;
    return a.groupIds.includes(groupId) || permissions.has('tickets.view_all');
  });
}

/** Why round-robin found nobody in the group. */
export function noAgentReason(groupId: ID): string {
  const members = db.agents.filter((a) => a.active && a.groupIds.includes(groupId));
  if (!members.length) return 'No agents in this group';
  if (members.some((a) => a.availability === 'online')) return 'All agents at capacity';
  if (members.every((a) => a.availability === 'on_leave')) return 'All agents on leave';
  if (members.every((a) => a.availability === 'on_leave' || a.availability === 'offline')) return 'All agents on leave or offline';
  return 'No agents online';
}

/** One notification per supervisor. Not repeated for the same ticket until it has been assigned and unassigned again. */
export function alertUnassigned(t: TicketRec, reason: string, at = nowIso()) {
  if (!t.groupId || t.unassignedAlerted) return;
  t.unassignedAlerted = true;
  for (const agent of supervisorsOf(t.groupId)) {
    const n: NotificationRec = {
      id: `ntf_${randomUUID()}`,
      recipientId: agent.id,
      kind: 'unassigned_ticket',
      ticketId: t.id,
      groupId: t.groupId,
      reason,
      createdAt: at,
      readAt: null,
      resolvedAt: null,
      assignedToId: null,
    };
    db.notifications.push(n);
    rt.toAgent(agent.id, 'notification:created', toNotification(n));
  }
}

/** The ticket has an agent: its open "unassigned" notifications are resolved. */
export function resolveUnassigned(t: TicketRec, agentId: ID) {
  t.unassignedAlerted = false;
  const at = nowIso();
  for (const n of db.notifications) {
    if (n.ticketId !== t.id || n.kind !== 'unassigned_ticket' || n.resolvedAt) continue;
    n.resolvedAt = at;
    n.assignedToId = agentId;
    rt.toAgent(n.recipientId, 'notification:updated', toNotification(n));
  }
}

/** Unread and still needing action: a resolved notification no longer asks for attention. */
const needsAttention = (n: NotificationRec) => !n.readAt && !n.resolvedAt;

export function listNotifications(ctx: Ctx, unreadOnly = false): NotificationList {
  const mine = db.notifications.filter((n) => n.recipientId === ctx.agent.id).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  return {
    items: (unreadOnly ? mine.filter(needsAttention) : mine).slice(0, MAX_LISTED).map(toNotification),
    unreadCount: mine.filter(needsAttention).length,
  };
}

export function markRead(ctx: Ctx, id: ID): AppNotification {
  const n = db.notifications.find((x) => x.id === id && x.recipientId === ctx.agent.id);
  if (!n) throw notFound('Notification');
  if (!n.readAt) {
    n.readAt = nowIso();
    rt.toAgent(ctx.agent.id, 'notification:updated', toNotification(n));
  }
  return toNotification(n);
}

export function markAllRead(ctx: Ctx): NotificationList {
  const at = nowIso();
  let changed = false;
  for (const n of db.notifications) {
    if (n.recipientId === ctx.agent.id && !n.readAt) {
      n.readAt = at;
      changed = true;
    }
  }
  const list = listNotifications(ctx);
  if (changed && list.items[0]) rt.toAgent(ctx.agent.id, 'notification:updated', list.items[0]);
  return list;
}
