/** Turns stored records into API payloads, adding computed fields (SLA state, counts, VIP, permissions). */
import { sortSignatures } from '@helpdesk/api';
import type {
  SavedSignature,
  ChildStats,
  TicketRef,
  Agent,
  CannedResponse,
  Company,
  Contact,
  ID,
  Me,
  Role,
  RoutingRule,
  SavedView,
  SlaTimer,
  Tag,
  Ticket,
  TicketStatusDef,
  TicketSummary,
} from '@helpdesk/api';
import { effectivePermissions, type Ctx } from './access';
import { resolveSignature } from './files';
import {
  CONFIG,
  db,
  type AgentRec,
  type CannedRec,
  type CompanyRec,
  type ContactRec,
  type RoutingRec,
  type SignatureRec,
  type TicketRec,
  type ViewRec,
} from './db';
import { effectivePolicy, findPlan, slaSourceOf } from './plans';
import { notFound } from './errors';
import { trustedChatUrl } from './integration';

export const displayId = (n: number) => `${CONFIG.ticketPrefix}-${n}`;
export const onboardingReference = (n: number) => `ONB-${n}`;

export function statusOf(id: ID): TicketStatusDef {
  const s = db.statuses.find((x) => x.id === id);
  if (!s) throw notFound('Status');
  return s;
}

export const isActive = (t: TicketRec) => {
  const c = statusOf(t.statusId).category;
  return c === 'open' || c === 'pending';
};

/** Child tickets of a parent (merged children no longer count). */
export const childrenOf = (parentId: ID) => db.tickets.filter((x) => x.parentId === parentId && !x.mergedIntoId);

export function childStatsOf(t: TicketRec): ChildStats | null {
  const kids = childrenOf(t.id);
  if (!kids.length) return null;
  const open = kids.filter(isActive).length;
  return { total: kids.length, open, resolved: kids.length - open };
}

export function ticketRef(t: TicketRec): TicketRef {
  return { id: t.id, displayId: displayId(t.number), subject: t.subject };
}

export function openCountFor(agentId: ID) {
  return db.tickets.filter((t) => t.assigneeId === agentId && !t.mergedIntoId && isActive(t)).length;
}

// ---------------------------------------------------------------------------
// People
// ---------------------------------------------------------------------------

export function toAgent(a: AgentRec): Agent {
  const role = db.roles.find((r) => r.id === a.roleId);
  return {
    id: a.id,
    name: a.name,
    email: a.email,
    phone: a.phone,
    jobTitle: a.jobTitle,
    roleId: a.roleId,
    roleName: role?.name ?? 'Unknown role',
    groupIds: a.groupIds,
    availability: a.availability,
    leaveUntil: a.availability === 'on_leave' ? (a.leaveUntil ?? null) : null,
    active: a.active,
    permissionOverrides: a.overrides,
    permissions: effectivePermissions(a),
    maxOpenTickets: a.maxOpenTickets,
    openTicketCount: openCountFor(a.id),
  };
}

export function toMe(a: AgentRec): Me {
  return { ...toAgent(a), signatures: sortSignatures(a.signatures).map(toSavedSignature), signatureOnReply: a.signatureOnReply };
}

export function toSavedSignature(s: SignatureRec): SavedSignature {
  return { id: s.id, name: s.name, doc: resolveSignature(s.doc), isDefault: s.isDefault, updatedAt: s.updatedAt };
}

export function toRole(id: ID): Role {
  const r = db.roles.find((x) => x.id === id);
  if (!r) throw notFound('Role');
  return { ...r, agentCount: db.agents.filter((a) => a.roleId === r.id).length };
}

/** Which onboarding request created the company, and who approved it */
function companyOnboarding(c: CompanyRec): Company['onboarding'] {
  const sub = c.onboardingSubmissionId ? db.onboardingSubmissions.find((s) => s.id === c.onboardingSubmissionId) : undefined;
  if (!sub || sub.status !== 'approved' || !sub.decidedAt) return null;
  const approver = db.agents.find((a) => a.id === sub.decidedById);
  return { submissionId: sub.id, reference: onboardingReference(sub.number), approvedBy: approver?.name ?? 'Former agent', approvedAt: sub.decidedAt };
}

export function toCompany(rec: CompanyRec): Company {
  const { onboardingSubmissionId: _internal, ...c } = rec;
  return {
    ...c,
    onboarding: companyOnboarding(rec),
    planName: findPlan(c.planId)?.name ?? null,
    planArchived: Boolean(findPlan(c.planId)?.archived),
    effectiveSlaPolicyId: effectivePolicy(c).id,
    slaPolicyName: effectivePolicy(c).name,
    slaSource: slaSourceOf(c),
    contactCount: db.contacts.filter((x) => x.companyId === c.id).length,
    openTicketCount: db.tickets.filter((t) => t.companyId === c.id && !t.mergedIntoId && isActive(t)).length,
  };
}

export function toContact(c: ContactRec): Contact {
  const company = c.companyId ? db.companies.find((x) => x.id === c.companyId) : undefined;
  return {
    ...c,
    companyName: company?.name ?? null,
    effectiveVip: c.vip || Boolean(company?.vip),
    openTicketCount: db.tickets.filter((t) => t.requesterId === c.id && !t.mergedIntoId && isActive(t)).length,
  };
}

// ---------------------------------------------------------------------------
// Tickets
// ---------------------------------------------------------------------------

function slaTimer(startIso: string, dueIso: string, completedIso: string | null, paused: boolean): SlaTimer {
  const due = new Date(dueIso).getTime();
  if (completedIso) return { dueAt: dueIso, completedAt: completedIso, state: new Date(completedIso).getTime() <= due ? 'met' : 'breached' };
  const now = Date.now();
  if (now > due) return { dueAt: dueIso, completedAt: null, state: 'breached' };
  if (paused) return { dueAt: dueIso, completedAt: null, state: 'paused' };
  const window = due - new Date(startIso).getTime();
  return { dueAt: dueIso, completedAt: null, state: due - now < Math.max(window * 0.25, 10 * 60_000) ? 'at_risk' : 'on_track' };
}

export function toTicketSummary(t: TicketRec): TicketSummary {
  const status = statusOf(t.statusId);
  const requester = db.contacts.find((c) => c.id === t.requesterId)!;
  const company = t.companyId ? db.companies.find((c) => c.id === t.companyId) : undefined;
  const assignee = t.assigneeId ? db.agents.find((a) => a.id === t.assigneeId) : undefined;
  const group = t.groupId ? db.groups.find((g) => g.id === t.groupId) : undefined;
  const category = t.categoryId ? db.categories.find((c) => c.id === t.categoryId) : undefined;
  const policy = effectivePolicy(company);
  const parent = t.parentId ? db.tickets.find((x) => x.id === t.parentId) : undefined;
  return {
    id: t.id,
    number: t.number,
    displayId: displayId(t.number),
    subject: t.subject,
    status,
    priority: t.priority,
    source: t.source,
    category: category ? { id: category.id, name: category.name } : null,
    tags: t.tags,
    requester: { id: requester.id, name: requester.name, email: requester.email, vip: requester.vip || Boolean(company?.vip) },
    company: company ? { id: company.id, name: company.name, vip: company.vip } : null,
    assignee: assignee ? { id: assignee.id, name: assignee.name } : null,
    group: group ? { id: group.id, name: group.name } : null,
    sla: {
      policyName: policy.name,
      firstResponse: slaTimer(t.createdAt, t.firstResponseDueAt, t.firstRespondedAt, false),
      resolution: slaTimer(t.createdAt, t.resolutionDueAt, t.resolvedAt, status.category === 'pending'),
    },
    conversationCount: db.conversations.filter((c) => c.ticketId === t.id).length,
    lastActivityAt: t.lastActivityAt,
    lastActivityPreview: t.lastActivityPreview,
    createdAt: t.createdAt,
    updatedAt: t.updatedAt,
    parent: parent ? ticketRef(parent) : null,
    childStats: childStatsOf(t),
  };
}

export function toTicket(t: TicketRec): Ticket {
  const requester = db.contacts.find((c) => c.id === t.requesterId)!;
  const company = t.companyId ? db.companies.find((c) => c.id === t.companyId) : undefined;
  const merged = t.mergedIntoId ? db.tickets.find((x) => x.id === t.mergedIntoId) : undefined;
  return {
    ...toTicketSummary(t),
    description: t.description,
    requesterDetail: toContact(requester),
    companyDetail: company ? toCompany(company) : null,
    cc: t.cc,
    // A chat link is shown only when it points at the configured GS Chat origin
    externalRef: t.externalRef?.source === 'chat' ? { source: 'chat', id: t.externalRef.id, url: trustedChatUrl(t.externalRef.url) } : t.externalRef,
    mergedInto: merged ? { id: merged.id, displayId: displayId(merged.number) } : null,
    mergedFrom: db.tickets.filter((x) => x.mergedIntoId === t.id).map((x) => ({ id: x.id, displayId: displayId(x.number) })),
  };
}

// ---------------------------------------------------------------------------
// Settings
// ---------------------------------------------------------------------------

export function toTag(t: { id: ID; name: string; tone: Tag['tone'] }): Tag {
  return { ...t, usageCount: db.tickets.filter((x) => x.tags.includes(t.name)).length };
}

export function toView(v: ViewRec, ctx: Ctx): SavedView {
  const owner = v.ownerId ? db.agents.find((a) => a.id === v.ownerId) : undefined;
  return {
    id: v.id,
    name: v.name,
    filters: v.filters,
    sort: v.sort,
    order: v.order,
    visibility: v.visibility,
    groupIds: v.groupIds,
    owner: owner ? { id: owner.id, name: owner.name } : null,
    system: v.system,
    editable: !v.system && (v.ownerId === ctx.agent.id || ctx.permissions.has('admin.agents')),
  };
}

/** Agents see their own, global, their groups' and every company-scoped response. */
export function cannedVisible(c: CannedRec, ctx: Ctx) {
  return (
    c.scope === 'global' ||
    c.scope === 'company' ||
    (c.scope === 'personal' && c.ownerId === ctx.agent.id) ||
    (c.scope === 'group' && !!c.groupId && ctx.agent.groupIds.includes(c.groupId))
  );
}

export function canEditCanned(c: CannedRec, ctx: Ctx) {
  return c.scope === 'personal' ? c.ownerId === ctx.agent.id : ctx.permissions.has('canned.manage_shared');
}

export function toCanned(c: CannedRec, ctx: Ctx): CannedResponse {
  const owner = c.ownerId ? db.agents.find((a) => a.id === c.ownerId) : undefined;
  const scopeLabel =
    c.scope === 'group'
      ? (db.groups.find((g) => g.id === c.groupId)?.name ?? null)
      : c.scope === 'company'
        ? (db.companies.find((x) => x.id === c.companyId)?.name ?? null)
        : null;
  return {
    id: c.id,
    title: c.title,
    shortcut: c.shortcut,
    body: c.body,
    actions: c.actions,
    scope: c.scope,
    owner: owner ? { id: owner.id, name: owner.name } : null,
    groupId: c.groupId,
    companyId: c.companyId,
    scopeLabel,
    editable: canEditCanned(c, ctx),
    updatedAt: c.updatedAt,
  };
}

export function eligibleForRouting(agent: AgentRec, rule: RoutingRec) {
  return (
    agent.active &&
    agent.groupIds.includes(rule.groupId) &&
    agent.availability === 'online' &&
    (!rule.respectCapacity || openCountFor(agent.id) < agent.maxOpenTickets)
  );
}

export function toRoutingRule(rule: RoutingRec): RoutingRule {
  const group = db.groups.find((g) => g.id === rule.groupId);
  const last = rule.pointer ? db.agents.find((a) => a.id === rule.pointer) : undefined;
  return {
    groupId: rule.groupId,
    groupName: group?.name ?? '—',
    enabled: rule.enabled,
    respectCapacity: rule.respectCapacity,
    lastAssignedAgent: last ? { id: last.id, name: last.name } : null,
    eligibleAgentCount: db.agents.filter((a) => eligibleForRouting(a, rule)).length,
  };
}
