/**
 * In-app notifications:
 * - unassigned_ticket: supervisors are told when round-robin finds no agent for a ticket, which then
 *   waits in the unassigned queue. Resolved once the ticket has an agent.
 * - onboarding_submitted: agents who manage clients are told when a client submits the onboarding
 *   form. Resolved once someone approves or rejects the request.
 */
import { randomUUID } from 'node:crypto';
import type { AppNotification, ID, NotificationList } from '@helpdesk/api';
import { effectivePermissions, type Ctx } from './access';
import { db, type NotificationRec, type TicketRec } from './db';
import { notFound } from './errors';
import { rt } from './realtime';
import { displayId, onboardingReference } from './serialize';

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
