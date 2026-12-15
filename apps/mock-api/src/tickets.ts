/** Ticket business rules: visibility, filters, round-robin, SLA, conversation, merge, timer, activity log. */
import { randomUUID } from 'node:crypto';
import {
  formatMinutes,
  timeZoneLabel,
  PERMISSIONS,
  isEmptySignature,
  type SignatureDoc,
  savedViewSchema,
  companyBlockReason,
  companyStatusOf,
  type ActivityAction,
  type ActivityChange,
  type ActivityEvent,
  type Actor,
  type Attachment,
  type BulkUpdateInput,
  type CannedActionType,
  type ConversationInput,
  type ConversationItem,
  type CreateChildrenInput,
  type CreateTicketInput,
  type EmailAddress,
  type ID,
  type LinkChildInput,
  type ManualTimeInput,
  type MergeInput,
  type Priority,
  type Source,
  type TicketFilters,
  type TicketListQuery,
  type TicketTime,
  type TimeEntry,
  type TimerState,
  type UpdateTicketInput,
} from '@helpdesk/api';
import { actorOf, agentById, canSeeTicket, requirePermission, type Ctx } from './access';
import { alertUnassigned, noAgentReason, resolveUnassigned } from './notifications';
import { classify } from './classify';
import { CONFIG, db, seedTickets, type CompanyRec, type ContactRec, type SlaPolicyRec, type TicketRec } from './db';
import { effectivePolicy } from './plans';
import { dueTimes, extendDue, formatDue, openPause, pausedWorkingMs, slaClock } from './sla';
import { conflict, forbidden, HttpError, invalid, notFound } from './errors';
import { attachmentsFor, gsLogoPng, quotePdf, resolveSignature, routerPhotoPng, seedFile } from './files';
import { rt } from './realtime';
import { cannedVisible, childrenOf, childStatsOf, displayId, eligibleForRouting, isActive, statusOf, toAgent, toTicket, toTicketSummary } from './serialize';

const SYSTEM: Actor = { type: 'system', id: null, name: 'System' };
const nowIso = () => new Date().toISOString();
const preview = (text: string) => {
  const flat = text.replace(/\s+/g, ' ').trim();
  return flat.length > 140 ? `${flat.slice(0, 137)}…` : flat;
};
const iso = (ms: number) => new Date(ms).toISOString();

// ---------------------------------------------------------------------------
// Lookups
// ---------------------------------------------------------------------------

function record(id: ID): TicketRec {
  const t = db.tickets.find((x) => x.id === id);
  if (!t) throw notFound('Ticket');
  return t;
}

/** A ticket the agent may see; hidden tickets read as "not found". */
export function visibleTicket(ctx: Ctx, id: ID): TicketRec {
  const t = record(id);
  if (!canSeeTicket(ctx, t)) throw notFound('Ticket');
  return t;
}

function contactActor(c: ContactRec): Actor {
  return { type: 'contact', id: c.id, name: c.name };
}

function contactAddress(c: ContactRec): EmailAddress | null {
  return c.email ? { name: c.name, email: c.email } : null;
}

const SUPPORT: EmailAddress = { name: CONFIG.organisationName, email: CONFIG.supportEmail };

// ---------------------------------------------------------------------------
// Activity log (append-only)
// ---------------------------------------------------------------------------

function log(
  ticketId: ID,
  action: ActivityAction,
  actor: Actor,
  ctx: Pick<ActivityEvent, 'source' | 'ipAddress'>,
  extra: { changes?: ActivityChange[]; detail?: string | null; at?: string } = {},
) {
  const event: ActivityEvent = {
    id: `act_${randomUUID()}`,
    ticketId,
    action,
    actor,
    changes: extra.changes ?? [],
    detail: extra.detail ?? null,
    source: ctx.source,
    ipAddress: ctx.ipAddress,
    createdAt: extra.at ?? nowIso(),
  };
  db.activity.push(event);
  rt.toTicket(ticketId, 'activity:created', event);
}

const ctxLog = (ctx: Ctx) => ({ source: ctx.source, ipAddress: ctx.ip });
const sysLog = { source: 'system' as const, ipAddress: null };

export function ticketActivity(ctx: Ctx, id: ID) {
  visibleTicket(ctx, id);
  // Newest first; entries logged in the same millisecond keep the order they happened in (later one on top)
  return db.activity
    .filter((e) => e.ticketId === id)
    .reverse()
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

/** Called after every ticket change (the GS Chat integration sends its webhook from here). */
export const ticketWatchers: ((t: TicketRec) => void)[] = [];

function touch(t: TicketRec) {
  t.updatedAt = nowIso();
  rt.toTicket(t.id, 'ticket:updated', toTicketSummary(t));
  for (const watch of ticketWatchers) watch(t);
  // A child's change moves its parent's progress, so viewers of the parent refresh too
  const parent = t.parentId ? db.tickets.find((x) => x.id === t.parentId) : undefined;
  if (parent) rt.toTicket(parent.id, 'ticket:updated', toTicketSummary(parent));
}

// ---------------------------------------------------------------------------
// Round-robin
// ---------------------------------------------------------------------------

function pickRoundRobin(groupId: ID): ID | null {
  const rule = db.routing.find((r) => r.groupId === groupId);
  if (!rule?.enabled) return null;
  const members = db.agents.filter((a) => a.groupIds.includes(groupId)).sort((a, b) => a.id.localeCompare(b.id));
  if (!members.length) return null;
  const start = rule.pointer ? members.findIndex((a) => a.id === rule.pointer) + 1 : 0;
  for (let i = 0; i < members.length; i++) {
    const candidate = members[(start + i) % members.length]!;
    if (eligibleForRouting(candidate, rule)) {
      rule.pointer = candidate.id;
      return candidate.id;
    }
  }
  return null;
}

/** Returns the change; `quiet` leaves the logging to the caller (a macro logs all its changes as one entry). */
function setAssignee(
  t: TicketRec,
  agentId: ID | null,
  actor: Actor,
  logCtx: Pick<ActivityEvent, 'source' | 'ipAddress'>,
  method: string,
  quiet = false,
): ActivityChange | null {
  const previous = t.assigneeId;
  if (previous === agentId) return null;
  t.assigneeId = agentId;
  const name = (id: ID | null) => (id ? agentById(id).name : null);
  const change: ActivityChange = { field: 'Agent', from: name(previous), to: name(agentId) ?? 'Unassigned' };
  if (!quiet) log(t.id, 'ticket.assigned', actor, logCtx, { changes: [change], detail: method });
  if (agentId) resolveUnassigned(t, agentId);
  if (previous) {
    const running = runningEntry(previous);
    if (running?.ticketId === t.id) stopTimer(previous, 'Ticket reassigned');
  }
  touch(t);
  rt.toTicket(t.id, 'ticket:assigned', { ticket: toTicketSummary(t), agentId, previousAgentId: previous });
  for (const id of [previous, agentId]) if (id) rt.toAgents('agent:updated', toAgent(agentById(id)));
  return change;
}

/**
 * Round-robin for one ticket. When no agent qualifies (offline, away, on leave or at capacity) the ticket
 * waits in the unassigned queue and the group's supervisors are notified, once per unassigned spell.
 */
function autoAssign(t: TicketRec) {
  if (!t.groupId || t.assigneeId) return;
  const agentId = pickRoundRobin(t.groupId);
  if (agentId) {
    setAssignee(t, agentId, SYSTEM, sysLog, 'Round-robin');
    return;
  }
  // Round-robin switched off: the group assigns by hand, so there is nothing to report
  if (!db.routing.find((r) => r.groupId === t.groupId)?.enabled || t.unassignedAlerted) return;
  const reason = noAgentReason(t.groupId);
  log(t.id, 'routing.no_agent', SYSTEM, sysLog, { detail: `${reason}. The ticket is waiting in the unassigned queue and supervisors were notified.` });
  alertUnassigned(t, reason);
}

/** When an agent comes online or capacity frees up, the unassigned queue is offered to round-robin again. */
export function drainUnassigned() {
  db.tickets
    .filter((t) => !t.assigneeId && !t.mergedIntoId && isActive(t))
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
    .forEach(autoAssign);
}

// ---------------------------------------------------------------------------
// Listing
// ---------------------------------------------------------------------------

const PRIORITY_RANK: Record<Priority, number> = { low: 0, medium: 1, high: 2, urgent: 3 };

function matches(ctx: Ctx, t: TicketRec, f: TicketFilters): boolean {
  if (t.mergedIntoId) return false;
  if (!canSeeTicket(ctx, t)) return false;
  const status = statusOf(t.statusId);
  if (f.statusIds?.length && !f.statusIds.includes(t.statusId)) return false;
  if (f.statusCategories?.length && !f.statusCategories.includes(status.category)) return false;
  if (f.priorities?.length && !f.priorities.includes(t.priority)) return false;
  if (f.sources?.length && !f.sources.includes(t.source)) return false;
  if (f.groupIds?.length && !(t.groupId && f.groupIds.includes(t.groupId))) return false;
  if (f.companyIds?.length && !(t.companyId && f.companyIds.includes(t.companyId))) return false;
  if (f.categoryIds?.length && !(t.categoryId && f.categoryIds.includes(t.categoryId))) return false;
  if (f.tags?.length && !f.tags.some((tag) => t.tags.includes(tag))) return false;
  if (f.parentId && t.parentId !== f.parentId) return false;
  if (f.hierarchy) {
    const kind = t.parentId ? 'children' : childrenOf(t.id).length ? 'parents' : 'standalone';
    if (kind !== f.hierarchy) return false;
  }
  if (f.assignees?.length) {
    const ok = f.assignees.some((a) => (a === 'me' ? t.assigneeId === ctx.agent.id : a === 'unassigned' ? !t.assigneeId : t.assigneeId === a));
    if (!ok) return false;
  }
  const summary = f.vipOnly || f.sla ? toTicketSummary(t) : null;
  if (f.vipOnly && !summary!.requester.vip) return false;
  if (f.sla) {
    const timers = [summary!.sla.firstResponse, summary!.sla.resolution].filter((x) => !x.completedAt);
    if (f.sla === 'breached' && !timers.some((x) => x.state === 'breached')) return false;
    if (f.sla === 'at_risk' && !timers.some((x) => x.state === 'at_risk')) return false;
    if (f.sla === 'due_today') {
      const end = new Date();
      end.setHours(23, 59, 59, 999);
      if (!timers.some((x) => new Date(x.dueAt) <= end)) return false;
    }
  }
  if (f.createdWithin) {
    const days = { today: 0, '7d': 7, '30d': 30, '90d': 90 }[f.createdWithin];
    const from = new Date();
    from.setHours(0, 0, 0, 0);
    from.setDate(from.getDate() - days);
    if (new Date(t.createdAt) < from) return false;
  }
  if (f.q) {
    const q = f.q.toLowerCase();
    const requester = db.contacts.find((c) => c.id === t.requesterId);
    const company = db.companies.find((c) => c.id === t.companyId);
    const hay = `${displayId(t.number)} ${t.number} ${t.subject} ${requester?.name} ${requester?.email} ${company?.name} ${t.tags.join(' ')}`.toLowerCase();
    if (!hay.includes(q)) return false;
  }
  return true;
}

function sortTickets(list: TicketRec[], sort: TicketListQuery['sort'] = 'lastActivityAt', order: 'asc' | 'desc' = 'desc') {
  const dir = order === 'asc' ? 1 : -1;
  const key = (t: TicketRec): string | number => {
    switch (sort) {
      case 'createdAt':
        return t.createdAt;
      case 'priority':
        return PRIORITY_RANK[t.priority];
      case 'dueAt':
        return t.firstRespondedAt ? t.resolutionDueAt : t.firstResponseDueAt;
      case 'number':
        return t.number;
      default:
        return t.lastActivityAt;
    }
  };
  return list.sort((a, b) => {
    const ka = key(a);
    const kb = key(b);
    return (ka < kb ? -1 : ka > kb ? 1 : 0) * dir || b.number - a.number;
  });
}

export function filterTickets(ctx: Ctx, query: TicketListQuery) {
  return sortTickets(
    db.tickets.filter((t) => matches(ctx, t, query)),
    query.sort,
    query.order,
  );
}

export function listTickets(ctx: Ctx, query: TicketListQuery) {
  const all = filterTickets(ctx, query);
  const pageSize = query.pageSize ?? 25;
  const page = Math.max(1, Math.min(query.page ?? 1, Math.ceil(all.length / pageSize) || 1));
  return { items: all.slice((page - 1) * pageSize, page * pageSize).map(toTicketSummary), total: all.length, page, pageSize };
}

export const getTicket = (ctx: Ctx, id: ID) => toTicket(visibleTicket(ctx, id));

// ---------------------------------------------------------------------------
// Create
// ---------------------------------------------------------------------------

/** What automatic routing chose for a new ticket, logged by the caller once the ticket's creation is logged */
const autoRouted = new Map<ID, string>();

/** Logs why the group and category were set automatically (see classify.ts) */
function logAutoRouting(t: TicketRec) {
  const detail = autoRouted.get(t.id);
  if (!detail) return;
  autoRouted.delete(t.id);
  log(t.id, 'routing.classified', SYSTEM, sysLog, { detail });
}

/**
 * Inactive companies, and companies whose plan has expired, can't raise new tickets, and neither can their contacts.
 * Every way in (agents, GS Chat, inbound email and WhatsApp, child tickets) goes through newTicket, which checks this.
 */
export function assertCanRaiseTickets(companyId: ID | null) {
  const company = companyId ? db.companies.find((c) => c.id === companyId) : undefined;
  const reason = company ? companyBlockReason(company) : null;
  if (reason) throw new HttpError(409, companyStatusOf(company!) === 'expired' ? 'company_plan_expired' : 'company_inactive', reason);
}

/** Whether the company (if any) may raise new tickets; the simulator uses it to skip blocked clients */
export const canRaiseTickets = (companyId: ID | null) => {
  const company = companyId ? db.companies.find((c) => c.id === companyId) : undefined;
  return !company || companyStatusOf(company) === 'active';
};

function matchOrCreateContact(input: { name: string; email?: string; phone?: string }): ContactRec {
  const email = input.email?.toLowerCase() || null;
  const phone = input.phone?.replace(/[^\d+]/g, '') || null;
  const existing = db.contacts.find(
    (c) => (email && (c.email === email || c.otherEmails.includes(email))) || (phone && [c.phone, c.whatsapp].some((p) => p?.replace(/[^\d+]/g, '') === phone)),
  );
  if (existing) return existing;
  const domain = email?.split('@')[1];
  const company = domain ? db.companies.find((c) => c.domains.includes(domain)) : undefined;
  // Checked before the contact is created, so a refused ticket leaves nothing behind
  assertCanRaiseTickets(company?.id ?? null);
  const contact: ContactRec = {
    id: `con_${randomUUID().slice(0, 8)}`,
    name: input.name,
    email,
    otherEmails: [],
    phone: input.phone || null,
    whatsapp: input.phone || null,
    jobTitle: null,
    companyId: company?.id ?? null,
    vip: false,
    createdAt: nowIso(),
  };
  db.contacts.push(contact);
  rt.toAgents('config:changed', 'clients');
  return contact;
}

function newTicket(input: {
  subject: string;
  description: string;
  source: Source;
  priority: Priority;
  requester: ContactRec;
  statusId?: ID;
  categoryId?: ID | null;
  groupId?: ID | null;
  tags?: string[];
  cc?: string[];
  createdAt?: number;
  id?: ID;
}): TicketRec {
  const created = input.createdAt ?? Date.now();
  assertCanRaiseTickets(input.requester.companyId);
  // Left out (undefined) = choose automatically; null = deliberately none
  const auto = input.groupId === undefined || input.categoryId === undefined ? classify(`${input.subject}\n${input.description}`) : null;
  const groupId = input.groupId === undefined ? auto!.groupId : input.groupId;
  const categoryId = input.categoryId === undefined ? auto!.categoryId : input.categoryId;
  const company = input.requester.companyId ? db.companies.find((c) => c.id === input.requester.companyId) : undefined;
  const t: TicketRec = {
    id: input.id ?? `tkt_${randomUUID().slice(0, 8)}`,
    number: db.nextTicketNumber++,
    subject: input.subject,
    description: input.description,
    statusId: input.statusId ?? 'st_open',
    priority: input.priority,
    source: input.source,
    categoryId,
    tags: input.tags ?? [],
    requesterId: input.requester.id,
    companyId: company?.id ?? null,
    assigneeId: null,
    groupId,
    cc: input.cc ?? [],
    externalRef: null,
    mergedIntoId: null,
    parentId: null,
    createdAt: iso(created),
    updatedAt: iso(created),
    firstRespondedAt: null,
    resolvedAt: null,
    firstResponseDueAt: '',
    resolutionDueAt: '',
    slaPauses: [],
    lastActivityAt: iso(created),
    lastActivityPreview: preview(input.description),
  };
  Object.assign(t, dueTimes(t));
  db.tickets.push(t);
  if (auto) {
    const parts = [
      input.groupId === undefined && groupId ? `group ${db.groups.find((g) => g.id === groupId)?.name ?? groupId}` : '',
      input.categoryId === undefined && categoryId ? `category ${db.categories.find((c) => c.id === categoryId)?.name ?? categoryId}` : '',
    ].filter(Boolean);
    if (parts.length)
      autoRouted.set(
        t.id,
        `Set ${parts.join(' and ')} automatically${auto.matched.length ? ` (matched: ${auto.matched.slice(0, 5).join(', ')})` : ' (no keywords matched; default group)'}`,
      );
  }
  return t;
}

type NewConversation = Omit<ConversationItem, 'id' | 'ticketId' | 'attachments' | 'missingAttachments' | 'signature'> &
  Partial<Pick<ConversationItem, 'attachments' | 'missingAttachments' | 'signature'>>;

function pushConversation(t: TicketRec, item: NewConversation) {
  const full: ConversationItem = { id: `cv_${randomUUID()}`, ticketId: t.id, attachments: [], missingAttachments: [], signature: null, ...item };
  db.conversations.push(full);
  if (item.kind !== 'note_private') {
    t.lastActivityAt = full.createdAt;
    // A message with only files (e.g. from a chat) previews as its file names
    const files = [...full.attachments.map((a) => a.name), ...full.missingAttachments.map((a) => a.name)];
    t.lastActivityPreview = preview(item.body || (files.length ? `📎 ${files.join(', ')}` : ''));
  }
  return full;
}

function ensureTags(names: string[]) {
  for (const name of names) {
    if (!db.tags.some((t) => t.name.toLowerCase() === name.toLowerCase())) {
      db.tags.push({ id: `tag_${randomUUID().slice(0, 8)}`, name, tone: 'gray' });
    }
  }
}

export function createTicket(ctx: Ctx, input: CreateTicketInput & { description: string; subject: string }) {
  requirePermission(ctx, 'tickets.create');
  if (input.assigneeId && input.assigneeId !== ctx.agent.id) requirePermission(ctx, 'tickets.assign');
  return createTicketAs(
    // Transcript files come only through the GS Chat integration
    { ...input, transcript: input.transcript?.map(({ attachmentIds: _ids, missingAttachments: _missing, ...line }) => line) },
    actorOf(ctx),
    ctxLog(ctx),
    input.externalRef ? `Created from ${input.externalRef.source} conversation ${input.externalRef.id}` : `Created by ${ctx.agent.name}`,
  );
}

/** Creates a ticket on behalf of an actor (an agent, or an integration such as GS Chat). Permission checks are the caller's. */
export function createTicketAs(
  input: CreateTicketInput & { description: string; subject: string },
  actor: Actor,
  logCtx: Pick<ActivityEvent, 'source' | 'ipAddress'>,
  detail: string,
  opts: {
    /** Seed only: a fixed ID and creation time */
    fixed?: { id: ID; createdAt: number };
    /** Files for each transcript line, already checked by the caller (GS Chat integration) */
    transcriptFiles?: Attachment[][];
  } = {},
) {
  const { fixed } = opts;
  let requester: ContactRec;
  if (input.requesterId) {
    const found = db.contacts.find((c) => c.id === input.requesterId);
    if (!found) throw invalid('Contact not found', { requesterId: 'Contact not found' });
    requester = found;
  } else {
    requester = matchOrCreateContact(input.requester!);
  }
  if (input.statusId) statusOf(input.statusId);
  if (input.groupId && !db.groups.some((g) => g.id === input.groupId)) throw invalid('Group not found', { groupId: 'Group not found' });
  if (input.categoryId && !db.categories.some((c) => c.id === input.categoryId)) throw invalid('Category not found');
  if (input.assigneeId) agentById(input.assigneeId);

  const tags = [...new Set(input.tags ?? [])];
  ensureTags(tags);
  const t = newTicket({
    subject: input.subject,
    description: input.description,
    source: input.source,
    priority: input.priority,
    requester,
    statusId: input.statusId,
    categoryId: input.categoryId,
    groupId: input.groupId,
    tags,
    cc: input.cc,
    ...fixed,
  });
  t.externalRef = input.externalRef ?? null;

  pushConversation(t, {
    kind: 'incoming',
    source: t.source,
    author: contactActor(requester),
    from: contactAddress(requester),
    to: [SUPPORT],
    cc: (input.cc ?? []).map((email) => ({ name: null, email })),
    bcc: [],
    subject: t.subject,
    body: t.description,
    status: null,
    createdAt: t.createdAt,
  });
  for (const [i, line] of (input.transcript ?? []).entries()) {
    pushConversation(t, {
      attachments: opts.transcriptFiles?.[i] ?? [],
      missingAttachments: line.missingAttachments ?? [],
      kind: line.from === 'client' ? 'incoming' : 'reply',
      source: t.source,
      author: line.from === 'client' ? contactActor(requester) : { type: 'agent', id: null, name: line.authorName },
      from: null,
      to: [],
      cc: [],
      bcc: [],
      subject: null,
      body: line.body ?? '',
      status: line.from === 'client' ? null : 'read',
      createdAt: line.sentAt,
    });
  }
  log(t.id, 'ticket.created', actor, logCtx, { detail });
  logAutoRouting(t);
  rt.toTicket(t.id, 'ticket:created', toTicketSummary(t));

  if (input.assigneeId) setAssignee(t, input.assigneeId, actor, logCtx, 'Manual');
  else if (input.assigneeId === undefined) autoAssign(t);
  return toTicket(t);
}

/** Ingestion: an email or WhatsApp message from a client creates a ticket and runs round-robin. */
export function ingestNewTicket(input: { contact: ContactRec; source: Source; subject: string; body: string; priority: Priority }) {
  const t = newTicket({ subject: input.subject, description: input.body, source: input.source, priority: input.priority, requester: input.contact });
  pushConversation(t, {
    kind: 'incoming',
    source: input.source,
    author: contactActor(input.contact),
    from: input.source === 'email' ? contactAddress(input.contact) : null,
    to: input.source === 'email' ? [SUPPORT] : [],
    cc: [],
    bcc: [],
    subject: input.source === 'email' ? input.subject : null,
    body: input.body,
    status: null,
    createdAt: t.createdAt,
  });
  log(t.id, 'ticket.created', contactActor(input.contact), { source: input.source, ipAddress: null }, { detail: `Received by ${input.source}` });
  logAutoRouting(t);
  rt.toTicket(t.id, 'ticket:created', toTicketSummary(t));
  autoAssign(t);
  return t;
}

/** Ingestion: a follow-up from the client threads into the existing ticket and reopens it if needed. */
export function ingestClientReply(ticketId: ID, body: string) {
  const t = record(ticketId);
  const contact = db.contacts.find((c) => c.id === t.requesterId)!;
  const item = pushConversation(t, {
    kind: 'incoming',
    source: t.source,
    author: contactActor(contact),
    from: t.source === 'email' ? contactAddress(contact) : null,
    to: t.source === 'email' ? [SUPPORT] : [],
    cc: [],
    bcc: [],
    subject: t.source === 'email' ? `Re: ${t.subject}` : null,
    body,
    status: null,
    createdAt: nowIso(),
  });
  log(t.id, 'conversation.incoming', contactActor(contact), { source: t.source, ipAddress: null }, { detail: preview(body) });
  const status = statusOf(t.statusId);
  if (status.category !== 'open') {
    t.statusId = 'st_open';
    t.resolvedAt = null;
    log(t.id, 'ticket.updated', SYSTEM, sysLog, { changes: [{ field: 'Status', from: status.name, to: 'Open' }], detail: 'Client replied' });
    syncSlaPause(t);
  }
  rt.toTicket(item.ticketId, 'conversation:created', item);
  touch(t);
}

// ---------------------------------------------------------------------------
// Update (properties panel and bulk)
// ---------------------------------------------------------------------------

/** With `collect`, changes are gathered for the caller to log as one entry instead of being logged here. */
function applyUpdate(ctx: Ctx, t: TicketRec, input: UpdateTicketInput & { addTags?: string[] }, collect?: ActivityChange[]) {
  const changes: ActivityChange[] = [];
  const editing = ['statusId', 'priority', 'categoryId', 'tags', 'requesterId', 'cc', 'addTags'].some((k) => input[k as keyof typeof input] !== undefined);
  if (editing) requirePermission(ctx, 'tickets.edit');

  const wasActive = isActive(t);
  if (input.statusId !== undefined && input.statusId !== t.statusId) {
    const from = statusOf(t.statusId);
    const to = statusOf(input.statusId);
    if (to.category === 'resolved' || to.category === 'closed') assertChildrenDone(t, to.name);
    t.statusId = to.id;
    if (to.category === 'resolved' || to.category === 'closed') {
      t.resolvedAt ??= nowIso();
      for (const [agentId, entryId] of db.runningTimers) {
        if (db.timeEntries.find((e) => e.id === entryId)?.ticketId === t.id) stopTimer(agentId, `Ticket ${to.name.toLowerCase()}`);
      }
    } else {
      t.resolvedAt = null;
    }
    changes.push({ field: 'Status', from: from.name, to: to.name });
    syncSlaPause(t, actorOf(ctx), ctxLog(ctx));
  }
  if (input.priority !== undefined && input.priority !== t.priority) {
    changes.push({ field: 'Priority', from: t.priority, to: input.priority });
    t.priority = input.priority;
  }
  if (input.categoryId !== undefined && input.categoryId !== t.categoryId) {
    const name = (id: ID | null) => (id ? (db.categories.find((c) => c.id === id)?.name ?? null) : null);
    if (input.categoryId && !name(input.categoryId)) throw invalid('Category not found');
    changes.push({ field: 'Category', from: name(t.categoryId), to: name(input.categoryId) });
    t.categoryId = input.categoryId;
  }
  const nextTags = input.tags ?? (input.addTags ? [...new Set([...t.tags, ...input.addTags])] : undefined);
  if (nextTags && nextTags.join('|') !== t.tags.join('|')) {
    ensureTags(nextTags);
    changes.push({ field: 'Tags', from: t.tags.join(', ') || null, to: nextTags.join(', ') || null });
    t.tags = nextTags;
  }
  if (input.requesterId !== undefined && input.requesterId !== t.requesterId) {
    const next = db.contacts.find((c) => c.id === input.requesterId);
    if (!next) throw invalid('Contact not found');
    const prev = db.contacts.find((c) => c.id === t.requesterId);
    changes.push({ field: 'Contact', from: prev?.name ?? null, to: next.name });
    t.requesterId = next.id;
    t.companyId = next.companyId;
  }
  if (input.cc !== undefined && input.cc.join('|') !== t.cc.join('|')) {
    changes.push({ field: 'CC', from: t.cc.join(', ') || null, to: input.cc.join(', ') || null });
    t.cc = input.cc;
  }
  if (input.groupId !== undefined && input.groupId !== t.groupId) {
    requirePermission(ctx, 'tickets.assign');
    const name = (id: ID | null) => (id ? (db.groups.find((g) => g.id === id)?.name ?? null) : null);
    if (input.groupId && !name(input.groupId)) throw invalid('Group not found');
    changes.push({ field: 'Group', from: name(t.groupId), to: name(input.groupId) });
    t.groupId = input.groupId;
  }
  if (changes.length) {
    if (collect) collect.push(...changes);
    else log(t.id, 'ticket.updated', actorOf(ctx), ctxLog(ctx), { changes });
  }
  if (wasActive && !isActive(t)) childFinished(ctx, t);

  if (input.assigneeId !== undefined && input.assigneeId !== t.assigneeId) {
    // Agents may take an unassigned ticket themselves; anything else needs "Assign"
    const selfPick = input.assigneeId === ctx.agent.id && !t.assigneeId;
    if (!selfPick) requirePermission(ctx, 'tickets.assign');
    if (input.assigneeId) {
      const agent = agentById(input.assigneeId);
      if (!agent.active) throw invalid('This agent is deactivated');
    }
    const change = setAssignee(t, input.assigneeId, actorOf(ctx), ctxLog(ctx), selfPick ? 'Picked up' : 'Manual', Boolean(collect));
    if (collect && change) collect.push(change);
  } else if (changes.length) {
    touch(t);
  }
}

export function updateTicket(ctx: Ctx, id: ID, input: UpdateTicketInput) {
  const t = visibleTicket(ctx, id);
  if (t.mergedIntoId) throw conflict('This ticket was merged and can no longer be edited');
  applyUpdate(ctx, t, input);
  return toTicket(t);
}

export function bulkUpdate(ctx: Ctx, input: BulkUpdateInput) {
  requirePermission(ctx, 'tickets.bulk_update');
  const targets = input.ids.map((id) => visibleTicket(ctx, id)).filter((t) => !t.mergedIntoId);
  const target = input.changes.statusId ? statusOf(input.changes.statusId) : null;
  if (target && (target.category === 'resolved' || target.category === 'closed')) {
    // Children in the same request are resolved first, so only children left out can block a parent
    const ids = new Set(targets.map((t) => t.id));
    for (const t of targets) {
      const blocking = childrenOf(t.id).filter((c) => isActive(c) && !ids.has(c.id));
      if (blocking.length)
        throw conflict(
          `${displayId(t.number)} still has ${blocking.length} open child ticket${blocking.length === 1 ? '' : 's'}. Resolve them first or leave it out.`,
        );
    }
    targets.sort((a, b) => Number(Boolean(b.parentId)) - Number(Boolean(a.parentId)));
  }
  for (const t of targets) applyUpdate(ctx, t, input.changes);
  return { updated: targets.length };
}

// ---------------------------------------------------------------------------
// Macros: canned responses with actions
// ---------------------------------------------------------------------------

const MACRO_PERMISSION = {
  set_status: 'tickets.edit',
  set_priority: 'tickets.edit',
  add_tags: 'tickets.edit',
  remove_tags: 'tickets.edit',
  assign_agent: 'tickets.assign',
  assign_group: 'tickets.assign',
  add_note: 'tickets.reply',
} as const satisfies Record<CannedActionType, keyof typeof PERMISSIONS>;

const MACRO_ACTION_NAME: Record<CannedActionType, string> = {
  set_status: 'Changing the status',
  set_priority: 'Changing the priority',
  add_tags: 'Adding tags',
  remove_tags: 'Removing tags',
  assign_agent: 'Assigning an agent',
  assign_group: 'Changing the group',
  add_note: 'Adding a note',
};

/**
 * Runs a macro's actions in order, all or nothing: privileges and references are checked before anything
 * changes. Logged as one "macro.applied" entry. The reply text is not sent here; the agent sends it from
 * the composer after reviewing it.
 */
export function applyMacro(ctx: Ctx, id: ID, cannedId: ID) {
  const t = visibleTicket(ctx, id);
  if (t.mergedIntoId) throw conflict('This ticket was merged and can no longer be edited');
  const macro = db.canned.find((c) => c.id === cannedId && cannedVisible(c, ctx));
  if (!macro) throw notFound('Macro');
  if (!macro.actions.length) throw invalid(`“${macro.title}” has no actions to apply`);

  for (const action of macro.actions) {
    const needed = MACRO_PERMISSION[action.type];
    if (!ctx.permissions.has(needed)) {
      throw forbidden(`“${macro.title}” was not applied. ${MACRO_ACTION_NAME[action.type]} needs the “${PERMISSIONS[needed].label}” privilege.`);
    }
  }

  // Later actions win over earlier ones; tags are added and removed in order
  const input: UpdateTicketInput = {};
  let tags = [...t.tags];
  const notes: string[] = [];
  for (const action of macro.actions) {
    switch (action.type) {
      case 'set_status':
        if (!db.statuses.some((x) => x.id === action.statusId))
          throw invalid(`“${macro.title}” uses a status that no longer exists. Edit the macro and choose another.`);
        input.statusId = action.statusId;
        break;
      case 'set_priority':
        input.priority = action.priority;
        break;
      case 'add_tags':
        tags = [...new Set([...tags, ...action.tags])];
        break;
      case 'remove_tags':
        tags = tags.filter((x) => !action.tags.includes(x));
        break;
      case 'assign_agent':
        if (action.agentId && !db.agents.find((a) => a.id === action.agentId)?.active) {
          throw invalid(`“${macro.title}” assigns an agent who is no longer active. Edit the macro and choose another.`);
        }
        input.assigneeId = action.agentId;
        break;
      case 'assign_group':
        if (!db.groups.some((g) => g.id === action.groupId))
          throw invalid(`“${macro.title}” uses a group that no longer exists. Edit the macro and choose another.`);
        input.groupId = action.groupId;
        break;
      case 'add_note':
        notes.push(action.body);
        break;
    }
  }
  if (tags.join('|') !== t.tags.join('|')) input.tags = tags;
  if (input.statusId && input.statusId !== t.statusId) {
    const to = statusOf(input.statusId);
    if (to.category === 'resolved' || to.category === 'closed') assertChildrenDone(t, to.name);
  }

  const changes: ActivityChange[] = [];
  applyUpdate(ctx, t, input, changes);
  for (const body of notes) {
    const item = pushConversation(t, {
      kind: 'note_private',
      source: t.source,
      author: actorOf(ctx),
      from: null,
      to: [],
      cc: [],
      bcc: [],
      subject: null,
      body,
      status: null,
      createdAt: nowIso(),
    });
    rt.toTicket(item.ticketId, 'conversation:created', item);
    changes.push({ field: 'Private note', from: null, to: preview(body) });
  }
  log(t.id, 'macro.applied', actorOf(ctx), ctxLog(ctx), { changes, detail: macro.title });
  if (notes.length || !changes.length) touch(t);
  return toTicket(t);
}

// ---------------------------------------------------------------------------
// Merge
// ---------------------------------------------------------------------------

/** Secondary tickets are closed and their conversation is copied to the primary as private notes. */
export function mergeTickets(ctx: Ctx, input: MergeInput) {
  requirePermission(ctx, 'tickets.merge');
  const primary = visibleTicket(ctx, input.primaryId);
  if (primary.mergedIntoId) throw conflict('The primary ticket was itself merged');
  const secondaries = [...new Set(input.secondaryIds)].filter((id) => id !== primary.id).map((id) => visibleTicket(ctx, id));
  if (!secondaries.length) throw invalid('Choose at least one other ticket to merge', { secondaryIds: 'Choose at least one other ticket' });
  if (secondaries.some((s) => s.mergedIntoId)) throw conflict('One of the tickets was already merged');
  const linked = [primary, ...secondaries].find((x) => x.parentId || childrenOf(x.id).length);
  if (linked) {
    throw conflict(
      `${displayId(linked.number)} is ${linked.parentId ? 'a child' : 'a parent'} ticket. Parent and child tickets can’t be merged; unlink them first.`,
    );
  }

  for (const s of secondaries) {
    const items = db.conversations.filter((c) => c.ticketId === s.id).sort((a, b) => a.createdAt.localeCompare(b.createdAt));
    const transcript = items.map((c) => `— ${c.author.name}, ${new Date(c.createdAt).toUTCString()}:\n${c.body}`).join('\n\n');
    pushConversation(primary, {
      kind: 'note_private',
      source: primary.source,
      author: actorOf(ctx),
      from: null,
      to: [],
      cc: [],
      bcc: [],
      subject: null,
      body: `Merged from ${displayId(s.number)} “${s.subject}”\n\n${transcript}`,
      status: null,
      createdAt: nowIso(),
    });
    for (const email of s.cc) if (!primary.cc.includes(email)) primary.cc.push(email);
    s.mergedIntoId = primary.id;
    const from = statusOf(s.statusId).name;
    s.statusId = 'st_closed';
    s.resolvedAt ??= nowIso();
    syncSlaPause(s);
    log(s.id, 'ticket.merged', actorOf(ctx), ctxLog(ctx), {
      changes: [{ field: 'Status', from, to: 'Closed' }],
      detail: `Merged into ${displayId(primary.number)}`,
    });
    log(primary.id, 'ticket.merged', actorOf(ctx), ctxLog(ctx), { detail: `${displayId(s.number)} merged into this ticket` });
    touch(s);
  }
  touch(primary);
  return toTicket(primary);
}

// ---------------------------------------------------------------------------
// Child tickets (one level: a ticket is a parent, a child, or neither)
// ---------------------------------------------------------------------------

/** A parent can't be resolved or closed while any child is still open. */
function assertChildrenDone(t: TicketRec, statusName: string) {
  const open = childrenOf(t.id).filter(isActive);
  if (!open.length) return;
  throw conflict(
    `${displayId(t.number)} can’t be marked ${statusName.toLowerCase()} while ${open.length} child ticket${open.length === 1 ? ' is' : 's are'} still open`,
    {
      statusId: `Resolve the open child tickets first: ${open
        .slice(0, 5)
        .map((c) => displayId(c.number))
        .join(', ')}${open.length > 5 ? '…' : ''}`,
    },
  );
}

/** A child was resolved or closed: note it on the parent, and say so when it was the last one. */
function childFinished(ctx: Ctx, child: TicketRec) {
  const parent = child.parentId ? db.tickets.find((x) => x.id === child.parentId) : undefined;
  if (!parent) return;
  log(parent.id, 'ticket.child_resolved', actorOf(ctx), ctxLog(ctx), {
    detail: `${displayId(child.number)} “${child.subject}” is ${statusOf(child.statusId).name.toLowerCase()}`,
  });
  const stats = childStatsOf(parent);
  if (stats && stats.open === 0) {
    log(parent.id, 'ticket.children_resolved', SYSTEM, sysLog, { detail: `All ${stats.total} child tickets are done. This ticket can now be resolved.` });
  }
}

function assertCanBeParent(parent: TicketRec) {
  if (parent.mergedIntoId) throw conflict('This ticket was merged and can’t have child tickets');
  if (parent.parentId) throw conflict('A child ticket can’t have child tickets of its own');
  if (!isActive(parent)) throw conflict('Reopen this ticket before adding child tickets');
}

export function listChildren(ctx: Ctx, id: ID) {
  const parent = visibleTicket(ctx, id);
  return sortTickets(childrenOf(parent.id), 'number', 'asc').map(toTicketSummary);
}

/** Creates every child or none: everything is checked before the first ticket is made. */
export function createChildren(ctx: Ctx, id: ID, input: CreateChildrenInput) {
  requirePermission(ctx, 'tickets.manage_children');
  requirePermission(ctx, 'tickets.create');
  const parent = visibleTicket(ctx, id);
  assertCanBeParent(parent);
  const requester = db.contacts.find((c) => c.id === parent.requesterId)!;

  const pool = [...new Set(input.assignees ?? [])];
  const plan = input.items.map((item, i) => {
    const assigneeId = item.assigneeId !== undefined ? item.assigneeId : pool.length ? pool[i % pool.length]! : null;
    const groupId = item.groupId !== undefined ? item.groupId : parent.groupId;
    const categoryId = item.categoryId !== undefined ? item.categoryId : parent.categoryId;
    if (groupId && !db.groups.some((g) => g.id === groupId)) throw invalid('Group not found', { groupId: 'Group not found' });
    if (categoryId && !db.categories.some((c) => c.id === categoryId)) throw invalid('Category not found', { categoryId: 'Category not found' });
    if (assigneeId) {
      const agent = agentById(assigneeId);
      if (!agent.active) throw invalid(`${agent.name} is deactivated`, { assignees: `${agent.name} is deactivated` });
    }
    return { item, assigneeId, groupId, categoryId, shared: item.assigneeId === undefined && pool.length > 0 };
  });
  if (plan.some((p) => p.assigneeId && p.assigneeId !== ctx.agent.id)) requirePermission(ctx, 'tickets.assign');

  const parentId = displayId(parent.number);
  const created = plan.map(({ item, assigneeId, groupId, categoryId, shared }) => {
    const t = newTicket({
      subject: item.subject,
      description: item.description,
      source: parent.source,
      priority: item.priority ?? parent.priority,
      requester,
      categoryId,
      groupId,
      tags: [...parent.tags],
    });
    t.parentId = parent.id;
    pushConversation(t, {
      kind: 'incoming',
      source: t.source,
      author: contactActor(requester),
      from: contactAddress(requester),
      to: [SUPPORT],
      cc: [],
      bcc: [],
      subject: t.subject,
      body: t.description,
      status: null,
      createdAt: t.createdAt,
    });
    log(t.id, 'ticket.created', actorOf(ctx), ctxLog(ctx), { detail: `Created by ${ctx.agent.name} as a child of ${parentId}` });
    rt.toTicket(t.id, 'ticket:created', toTicketSummary(t));
    if (assigneeId) setAssignee(t, assigneeId, actorOf(ctx), ctxLog(ctx), shared ? 'Shared between agents' : 'Manual');
    return t;
  });

  const first = created[0]!;
  const last = created[created.length - 1]!;
  log(parent.id, 'ticket.child_added', actorOf(ctx), ctxLog(ctx), {
    detail:
      created.length === 1
        ? `${displayId(first.number)} “${first.subject}” added as a child ticket`
        : `${created.length} child tickets added (${displayId(first.number)} to ${displayId(last.number)})`,
  });
  touch(parent);
  return created.map(toTicketSummary);
}

export function linkChild(ctx: Ctx, id: ID, input: LinkChildInput) {
  requirePermission(ctx, 'tickets.manage_children');
  const parent = visibleTicket(ctx, id);
  assertCanBeParent(parent);
  const child = visibleTicket(ctx, input.ticketId);
  const childId = displayId(child.number);
  if (child.id === parent.id) throw invalid('A ticket can’t be its own child', { ticketId: 'Choose another ticket' });
  if (child.mergedIntoId) throw conflict(`${childId} was merged and can’t become a child ticket`);
  if (child.parentId === parent.id) throw conflict(`${childId} is already a child of this ticket`);
  if (child.parentId) throw conflict(`${childId} already belongs to another parent ticket. Unlink it there first.`);
  if (childrenOf(child.id).length) throw conflict(`${childId} has child tickets of its own, so it can’t become a child`);
  if (statusOf(child.statusId).category === 'closed') throw conflict(`${childId} is closed and can’t be linked`);

  child.parentId = parent.id;
  log(parent.id, 'ticket.child_added', actorOf(ctx), ctxLog(ctx), { detail: `${childId} “${child.subject}” linked as a child ticket` });
  log(child.id, 'ticket.child_added', actorOf(ctx), ctxLog(ctx), { detail: `Linked as a child of ${displayId(parent.number)}` });
  touch(child);
  return toTicketSummary(child);
}

/** Detaches a child; the ticket itself is kept as a standalone ticket. */
export function unlinkChild(ctx: Ctx, id: ID, childId: ID) {
  requirePermission(ctx, 'tickets.manage_children');
  const parent = visibleTicket(ctx, id);
  const child = record(childId);
  if (child.parentId !== parent.id) throw notFound('Child ticket');
  child.parentId = null;
  log(parent.id, 'ticket.child_removed', actorOf(ctx), ctxLog(ctx), { detail: `${displayId(child.number)} “${child.subject}” unlinked` });
  log(child.id, 'ticket.child_removed', actorOf(ctx), ctxLog(ctx), { detail: `Unlinked from ${displayId(parent.number)}` });
  touch(child);
  touch(parent);
  return toTicketSummary(child);
}

// ---------------------------------------------------------------------------
// Conversation
// ---------------------------------------------------------------------------

export function conversation(ctx: Ctx, id: ID) {
  visibleTicket(ctx, id);
  return db.conversations.filter((c) => c.ticketId === id).sort((a, b) => a.createdAt.localeCompare(b.createdAt));
}

export function addConversation(ctx: Ctx, id: ID, input: ConversationInput & { body: string }) {
  requirePermission(ctx, 'tickets.reply');
  const t = visibleTicket(ctx, id);
  if (t.mergedIntoId) throw conflict('This ticket was merged. Reply on the primary ticket instead.');
  const isReply = input.kind === 'reply';
  const addr = (list?: string[]) => (list ?? []).map((email) => ({ name: null, email }));
  const attachments = attachmentsFor(ctx, input.attachmentIds);
  // The signature is copied onto the reply, so later profile edits don't change sent mail. Never on notes.
  let signature: SignatureDoc | null = null;
  if (isReply && input.signatureId) {
    const saved = ctx.agent.signatures.find((x) => x.id === input.signatureId);
    if (!saved) throw invalid('That signature no longer exists. Pick another one.', { signatureId: 'Signature not found' });
    if (!isEmptySignature(saved.doc)) signature = resolveSignature(saved.doc);
  }
  const item = pushConversation(t, {
    kind: input.kind,
    source: t.source,
    author: actorOf(ctx),
    from: isReply ? { name: ctx.agent.name, email: CONFIG.supportEmail } : null,
    to: isReply ? addr(input.to) : [],
    cc: isReply ? addr(input.cc) : [],
    bcc: isReply ? addr(input.bcc) : [],
    subject: isReply ? input.subject || `Re: ${t.subject} [${displayId(t.number)}]` : null,
    body: input.body,
    status: isReply ? 'sent' : null,
    attachments,
    signature,
    createdAt: nowIso(),
  });
  const files = attachments.length ? ` · ${attachments.length} attachment${attachments.length === 1 ? '' : 's'}` : '';
  log(t.id, isReply ? 'conversation.reply' : 'conversation.note', actorOf(ctx), ctxLog(ctx), {
    detail: `${isReply ? `To ${input.to?.join(', ')}` : input.kind === 'note_public' ? 'Public note' : 'Private note'} · ${preview(input.body)}${files}`,
  });

  if (isReply) {
    t.firstRespondedAt ??= item.createdAt;
    setTimeout(() => {
      item.status = 'delivered';
      rt.toTicket(item.ticketId, 'conversation:created', item);
    }, 1500);
  }
  // Business rule: working on an assigned ticket starts the agent's timer
  if (t.assigneeId === ctx.agent.id && isActive(t)) startTimer(ctx, t.id, 'auto');
  rt.toTicket(item.ticketId, 'conversation:created', item);
  touch(t);
  return item;
}

// ---------------------------------------------------------------------------
// Timer and time entries
// ---------------------------------------------------------------------------

function runningEntry(agentId: ID) {
  const id = db.runningTimers.get(agentId);
  return id ? db.timeEntries.find((e) => e.id === id) : undefined;
}

const liveSeconds = (e: TimeEntry) => (e.endedAt ? e.durationSeconds : Math.floor((Date.now() - new Date(e.startedAt).getTime()) / 1000));

export function timerState(agentId: ID): TimerState {
  const e = runningEntry(agentId);
  if (!e) return { running: null };
  const t = record(e.ticketId);
  return { running: { entryId: e.id, ticketId: t.id, displayId: displayId(t.number), ticketSubject: t.subject, startedAt: e.startedAt } };
}

export function stopTimer(agentId: ID, reason?: string) {
  const e = runningEntry(agentId);
  if (!e) return;
  e.durationSeconds = liveSeconds(e);
  e.endedAt = nowIso();
  db.runningTimers.delete(agentId);
  const mins = Math.max(1, Math.round(e.durationSeconds / 60));
  log(e.ticketId, 'timer.paused', { type: 'agent', id: agentId, name: agentById(agentId).name }, sysLog, {
    detail: reason ? `${reason} · ${mins}m logged` : `${mins}m logged`,
  });
  rt.toAgent(agentId, 'timer:updated', timerState(agentId));
}

/** One timer per agent: starting a new one pauses the previous ticket. */
export function startTimer(ctx: Ctx, ticketId: ID, mode: 'manual' | 'auto' = 'manual') {
  const t = visibleTicket(ctx, ticketId);
  if (!isActive(t)) {
    if (mode === 'auto') return timerState(ctx.agent.id);
    throw conflict('Reopen the ticket before starting a timer');
  }
  const current = runningEntry(ctx.agent.id);
  if (current?.ticketId === ticketId) return timerState(ctx.agent.id);
  if (current) stopTimer(ctx.agent.id, `Switched to ${displayId(t.number)}`);
  const entry: TimeEntry = {
    id: `te_${randomUUID()}`,
    ticketId,
    agent: { id: ctx.agent.id, name: ctx.agent.name },
    startedAt: nowIso(),
    endedAt: null,
    durationSeconds: 0,
    source: 'timer',
    billable: true,
    note: null,
  };
  db.timeEntries.push(entry);
  db.runningTimers.set(ctx.agent.id, entry.id);
  log(ticketId, 'timer.started', actorOf(ctx), ctxLog(ctx), { detail: mode === 'auto' ? 'Started automatically' : 'Started manually' });
  const state = timerState(ctx.agent.id);
  rt.toAgent(ctx.agent.id, 'timer:updated', state);
  return state;
}

export function ticketOpened(ctx: Ctx, id: ID) {
  const t = visibleTicket(ctx, id);
  if (t.assigneeId === ctx.agent.id && isActive(t) && !t.mergedIntoId) return startTimer(ctx, id, 'auto');
  return timerState(ctx.agent.id);
}

export function ticketTime(ctx: Ctx, id: ID): TicketTime {
  visibleTicket(ctx, id);
  const entries = db.timeEntries
    .filter((e) => e.ticketId === id)
    .map((e) => ({ ...e, durationSeconds: liveSeconds(e) }))
    .sort((a, b) => b.startedAt.localeCompare(a.startedAt));
  const billable = entries.filter((e) => e.billable).reduce((s, e) => s + e.durationSeconds, 0);
  const total = entries.reduce((s, e) => s + e.durationSeconds, 0);
  return { entries, totals: { totalSeconds: total, billableSeconds: billable, nonBillableSeconds: total - billable } };
}

export function addManualTime(ctx: Ctx, id: ID, input: ManualTimeInput) {
  visibleTicket(ctx, id);
  const started = input.startedAt ? new Date(input.startedAt).getTime() : Date.now() - input.durationSeconds * 1000;
  if (started > Date.now()) throw invalid('Start time cannot be in the future', { startedAt: 'Start time cannot be in the future' });
  const entry: TimeEntry = {
    id: `te_${randomUUID()}`,
    ticketId: id,
    agent: { id: ctx.agent.id, name: ctx.agent.name },
    startedAt: iso(started),
    endedAt: iso(started + input.durationSeconds * 1000),
    durationSeconds: input.durationSeconds,
    source: 'manual',
    billable: input.billable,
    note: input.note,
  };
  db.timeEntries.push(entry);
  log(id, 'time.manual_added', actorOf(ctx), ctxLog(ctx), {
    detail: `${Math.round(input.durationSeconds / 60)}m ${input.billable ? 'billable' : 'non-billable'} · ${input.note}`,
  });
  return entry;
}

// ---------------------------------------------------------------------------
// Background jobs and seed
// ---------------------------------------------------------------------------

const breachLogged = new Set<string>();

export function checkSlaBreaches() {
  for (const t of db.tickets) {
    if (t.mergedIntoId || !isActive(t)) continue;
    const { sla } = toTicketSummary(t);
    for (const [kind, timer] of [
      ['First response', sla.firstResponse],
      ['Resolution', sla.resolution],
    ] as const) {
      const key = `${t.id}:${kind}`;
      if (timer.state === 'breached' && !timer.completedAt && !breachLogged.has(key)) {
        breachLogged.add(key);
        log(t.id, 'sla.breached', SYSTEM, sysLog, { detail: `${sla.policyName} ${kind.toLowerCase()} target missed` });
        touch(t);
      }
    }
  }
}

/**
 * Sixty days of resolved and closed tickets before the live seed, so reports and dashboard trends have history.
 * Deterministic (seeded random), on business hours, lighter at weekends; most SLA targets are met.
 */
function seedHistory() {
  let state = 20261214;
  const rand = () => {
    state = (state * 1664525 + 1013904223) % 4294967296;
    return state / 4294967296;
  };
  const pick = <T>(items: readonly T[]): T => items[Math.floor(rand() * items.length)]!;
  const agents = db.agents.filter((a) => a.active && a.roleId !== 'role_super_admin');
  const contacts = db.contacts.filter((c) => c.companyId);
  const shift: Record<Priority, Priority[]> = {
    low: ['low', 'low', 'medium'],
    medium: ['medium', 'medium', 'low', 'high'],
    high: ['high', 'high', 'medium', 'urgent'],
    urgent: ['urgent', 'high'],
  };
  const midnight = new Date();
  midnight.setHours(0, 0, 0, 0);

  for (let daysAgo = 60; daysAgo >= 1; daysAgo--) {
    const day = new Date(midnight);
    day.setDate(day.getDate() - daysAgo);
    const weekend = day.getDay() === 0 || day.getDay() === 6;
    const count = weekend ? Math.floor(rand() * 3) : 3 + Math.floor(rand() * 5);
    for (let i = 0; i < count; i++) {
      const template = pick(seedTickets);
      const requester = rand() < 0.5 ? db.contacts.find((c) => c.id === template.requesterId)! : pick(contacts);
      const created = day.getTime() + (8 + rand() * 11) * 3_600_000;
      const t = newTicket({
        subject: template.subject,
        description: template.body,
        source: template.source,
        priority: pick(shift[template.priority]),
        requester,
        categoryId: template.categoryId,
        groupId: template.groupId,
        tags: template.tags,
        createdAt: created,
      });
      const pool = agents.filter((a) => a.groupIds.includes(template.groupId));
      const agent = pick(pool.length ? pool : agents);
      t.assigneeId = agent.id;
      const frWindow = new Date(t.firstResponseDueAt).getTime() - created;
      const resWindow = new Date(t.resolutionDueAt).getTime() - created;
      const responded = created + frWindow * (rand() < 0.88 ? 0.15 + rand() * 0.7 : 1.1 + rand());
      const resolved = Math.max(responded + 10 * 60_000, created + resWindow * (rand() < 0.84 ? 0.2 + rand() * 0.7 : 1.05 + rand() * 0.8));
      pushConversation(t, {
        kind: 'incoming',
        source: t.source,
        author: contactActor(requester),
        from: t.source === 'email' ? contactAddress(requester) : null,
        to: t.source === 'email' ? [SUPPORT] : [],
        cc: [],
        bcc: [],
        subject: t.source === 'email' ? t.subject : null,
        body: t.description,
        status: null,
        createdAt: t.createdAt,
      });
      pushConversation(t, {
        kind: 'reply',
        source: t.source,
        author: { type: 'agent', id: agent.id, name: agent.name },
        from: { name: agent.name, email: CONFIG.supportEmail },
        to: requester.email ? [{ name: requester.name, email: requester.email }] : [],
        cc: [],
        bcc: [],
        subject: `Re: ${t.subject} [${displayId(t.number)}]`,
        body: 'This is sorted now. Please let us know if anything else comes up.',
        status: 'read',
        createdAt: iso(resolved),
      });
      t.firstRespondedAt = iso(responded);
      t.resolvedAt = iso(resolved);
      t.statusId = daysAgo > 3 ? 'st_closed' : 'st_resolved';
      t.updatedAt = t.lastActivityAt;
      log(t.id, 'ticket.created', contactActor(requester), { source: t.source, ipAddress: null }, { detail: `Received by ${t.source}`, at: t.createdAt });
      log(
        t.id,
        'ticket.updated',
        { type: 'agent', id: agent.id, name: agent.name },
        { source: 'web', ipAddress: '10.0.4.21' },
        {
          changes: [{ field: 'Status', from: 'Open', to: statusOf(t.statusId).name }],
          at: t.resolvedAt,
        },
      );
    }
  }
}

export function seedTicketData() {
  seedHistory();
  for (const s of [...seedTickets].sort((a, b) => b.minutesAgo - a.minutesAgo)) {
    const requester = db.contacts.find((c) => c.id === s.requesterId)!;
    const created = Date.now() - s.minutesAgo * 60_000;
    const t = newTicket({
      subject: s.subject,
      description: s.body,
      source: s.source,
      priority: s.priority,
      requester,
      categoryId: s.categoryId,
      groupId: s.groupId,
      tags: s.tags,
      createdAt: created,
    });
    pushConversation(t, {
      kind: 'incoming',
      source: s.source,
      author: contactActor(requester),
      from: s.source === 'email' ? contactAddress(requester) : null,
      to: s.source === 'email' ? [SUPPORT] : [],
      cc: [],
      bcc: [],
      subject: s.source === 'email' ? s.subject : null,
      body: s.body,
      status: null,
      createdAt: t.createdAt,
    });
    log(t.id, 'ticket.created', contactActor(requester), { source: s.source, ipAddress: null }, { detail: `Received by ${s.source}`, at: t.createdAt });
    if (s.assigneeId) {
      t.assigneeId = s.assigneeId;
      log(t.id, 'ticket.assigned', SYSTEM, sysLog, {
        changes: [{ field: 'Agent', from: null, to: agentById(s.assigneeId).name }],
        detail: 'Round-robin',
        at: iso(created + 1000),
      });
    }
    const agentId = s.assigneeId ?? 'agt_lead1';
    const agent = agentById(agentId);
    for (const [who, text, after] of s.thread ?? []) {
      const at = iso(created + after * 60_000);
      if (who === 'contact') {
        pushConversation(t, {
          kind: 'incoming',
          source: s.source,
          author: contactActor(requester),
          from: s.source === 'email' ? contactAddress(requester) : null,
          to: s.source === 'email' ? [SUPPORT] : [],
          cc: [],
          bcc: [],
          subject: null,
          body: text,
          status: null,
          createdAt: at,
        });
        log(t.id, 'conversation.incoming', contactActor(requester), { source: s.source, ipAddress: null }, { detail: preview(text), at });
        continue;
      }
      const kind = who === 'agent' ? 'reply' : who === 'private' ? 'note_private' : 'note_public';
      const saved = agent.signatures.find((x) => x.isDefault);
      const signature = kind === 'reply' && agent.signatureOnReply && saved ? resolveSignature(saved.doc) : null;
      pushConversation(t, {
        kind,
        source: s.source,
        author: { type: 'agent', id: agent.id, name: agent.name },
        from: kind === 'reply' ? { name: agent.name, email: CONFIG.supportEmail } : null,
        to: kind === 'reply' && requester.email ? [{ name: requester.name, email: requester.email }] : [],
        cc: [],
        bcc: [],
        subject: kind === 'reply' ? `Re: ${s.subject} [${displayId(t.number)}]` : null,
        body: text,
        status: kind === 'reply' ? 'read' : null,
        signature,
        createdAt: at,
      });
      log(
        t.id,
        kind === 'reply' ? 'conversation.reply' : 'conversation.note',
        { type: 'agent', id: agent.id, name: agent.name },
        { source: 'web', ipAddress: '10.0.4.21' },
        { detail: preview(text), at },
      );
      if (kind === 'reply') {
        t.firstRespondedAt ??= at;
        db.timeEntries.push({
          id: `te_${randomUUID()}`,
          ticketId: t.id,
          agent: { id: agent.id, name: agent.name },
          startedAt: iso(created + (after - 12) * 60_000),
          endedAt: at,
          durationSeconds: 12 * 60,
          source: 'timer',
          billable: true,
          note: null,
        });
      }
    }
    if (s.statusId !== 'st_open') {
      t.statusId = s.statusId;
      const st = statusOf(s.statusId);
      if (st.category === 'resolved' || st.category === 'closed') t.resolvedAt = t.lastActivityAt;
      log(
        t.id,
        'ticket.updated',
        { type: 'agent', id: agent.id, name: agent.name },
        { source: 'web', ipAddress: '10.0.4.21' },
        {
          changes: [{ field: 'Status', from: 'Open', to: st.name }],
          at: t.lastActivityAt,
        },
      );
    }
    t.updatedAt = t.lastActivityAt;
  }
  seedChildTickets();
  // Tickets seeded in a Pending-type status have been paused since their last activity
  for (const t of db.tickets) {
    if (!t.mergedIntoId && !t.resolvedAt && statusOf(t.statusId).category === 'pending') t.slaPauses.push({ from: t.lastActivityAt, to: null });
  }
  seedAttachments();
  seedUnassignedAlerts();
  checkSeedViews();
  // Seeded tickets keep their own history; nothing to log for their automatic routing
  autoRouted.clear();
}

/** The newest unassigned Network tickets waited for an agent, so supervisors have notifications to see. */
function seedUnassignedAlerts() {
  db.tickets
    .filter((t) => !t.assigneeId && t.groupId === 'grp_network' && isActive(t) && !t.parentId)
    .slice(-2)
    .forEach((t) => {
      const at = iso(new Date(t.createdAt).getTime() + 60_000);
      const reason = 'All agents at capacity';
      log(t.id, 'routing.no_agent', SYSTEM, sysLog, { detail: `${reason}. The ticket is waiting in the unassigned queue and supervisors were notified.`, at });
      alertUnassigned(t, reason, at);
    });
}

/** A photo from a client and a PDF quote from an agent, so attachments show in the demo. */
function seedAttachments() {
  // Ajmal also signs AMC contract mail with the GS logo
  const ajmal = agentById('agt_lead1');
  const logo = seedFile('gs-logo.png', 'image/png', gsLogoPng(), ajmal.id);
  ajmal.signatures.push({
    id: 'sig_amc',
    name: 'AMC clients',
    isDefault: false,
    updatedAt: new Date(Date.now() - 1000 * 60 * 60 * 24 * 7).toISOString(),
    doc: {
      lines: [
        { children: [{ type: 'text', text: 'Kind regards,' }] },
        { children: [{ type: 'text', text: 'Ajmal', bold: true, color: '#1a2756', size: 'lg' }] },
        { children: [{ type: 'text', text: 'AMC Lead · Annual Maintenance Contracts', color: '#64748b' }] },
        { children: [] },
        { children: [{ type: 'image', fileId: logo.id, alt: 'GS IT Remote Support', width: 110 }] },
        {
          children: [
            { type: 'text', text: 'AMC hotline (24/7 for high priority): ', color: '#64748b' },
            { type: 'text', text: '+971 50 100 0002', href: 'tel:+971501000002', color: '#2563eb', bold: true },
          ],
        },
        { children: [{ type: 'text', text: 'Remote response in 0–10 minutes for every priority.', italic: true, color: '#0f766e', size: 'sm' }] },
      ],
    },
  });
  const first = (subject: string, kind: ConversationItem['kind'], body?: string) => {
    const t = db.tickets.find((x) => x.subject === subject);
    return db.conversations.find((c) => c.ticketId === t?.id && c.kind === kind && (!body || c.body.startsWith(body)));
  };
  const outage = first('Whole warehouse office lost internet connection', 'incoming');
  if (outage) outage.attachments = [seedFile('router-jebel-ali.png', 'image/png', routerPhotoPng(), 'agt_admin')];
  const quote = first('Request quote for 5 new laptops', 'reply', 'Quote attached');
  if (quote) {
    const pdf = quotePdf([
      'Quotation Q-2291',
      'GS IT Remote Support - for Bluewave Architects',
      '',
      '5 x Dell Latitude 7450, 32 GB RAM, 1 TB SSD',
      '5 x Microsoft 365 Business Premium setup and Intune enrolment',
      'Delivery and on-site configuration included',
      '',
      'Valid for 14 days.',
    ]);
    quote.attachments = [seedFile('Quote-Q-2291.pdf', 'application/pdf', pdf, quote.author.id ?? 'agt_admin')];
  }
}

/** Fail fast if a seeded saved view would be rejected by the views API. */
function checkSeedViews() {
  for (const v of db.views) {
    const result = savedViewSchema.safeParse(v);
    if (!result.success) throw new Error(`Seed view "${v.id}" is invalid: ${result.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ')}`);
  }
}

/** Demo parent ticket: an Azure / Intune rollout split into one child ticket per laptop. */
function seedChildTickets() {
  const requester = db.contacts.find((c) => c.id === 'con_1')!;
  const lead = agentById('agt_lead2');
  const leadActor: Actor = { type: 'agent', id: lead.id, name: lead.name };
  const web = { source: 'web' as const, ipAddress: '10.0.4.21' };
  const created = Date.now() - 5 * 60 * 60_000;

  const parent = newTicket({
    subject: 'Configure Azure for 30 laptops – Atlas Logistics',
    description:
      'We are moving the whole office to Azure AD and Intune. Please join all 30 staff laptops to Azure AD, enrol them in Intune and apply the standard compliance policies. The first batch of 8 laptops is ready at reception.',
    source: 'email',
    priority: 'high',
    requester,
    categoryId: 'cat_hardware',
    groupId: 'grp_desktop',
    tags: ['onboarding'],
    createdAt: created,
  });
  pushConversation(parent, {
    kind: 'incoming',
    source: 'email',
    author: contactActor(requester),
    from: contactAddress(requester),
    to: [SUPPORT],
    cc: [],
    bcc: [],
    subject: parent.subject,
    body: parent.description,
    status: null,
    createdAt: parent.createdAt,
  });
  log(parent.id, 'ticket.created', contactActor(requester), { source: 'email', ipAddress: null }, { detail: 'Received by email', at: parent.createdAt });
  parent.assigneeId = lead.id;
  log(parent.id, 'ticket.assigned', SYSTEM, sysLog, {
    changes: [{ field: 'Agent', from: null, to: lead.name }],
    detail: 'Round-robin',
    at: iso(created + 1000),
  });
  parent.statusId = 'st_in_progress';
  parent.firstRespondedAt = iso(created + 15 * 60_000);

  // [laptop, assignee, status, minutes after the parent]
  const laptops: [string, ID, ID, number][] = [
    ['ATL-LT-01', 'agt_eng1', 'st_resolved', 30],
    ['ATL-LT-02', 'agt_eng1', 'st_resolved', 30],
    ['ATL-LT-03', 'agt_eng3', 'st_resolved', 30],
    ['ATL-LT-04', 'agt_eng3', 'st_in_progress', 30],
    ['ATL-LT-05', 'agt_lead2', 'st_in_progress', 30],
    ['ATL-LT-06', 'agt_eng1', 'st_open', 30],
    ['ATL-LT-07', 'agt_eng3', 'st_awaiting_client', 30],
    ['ATL-LT-08', 'agt_lead2', 'st_open', 30],
  ];
  for (const [tag, assigneeId, statusId, after] of laptops) {
    const at = created + after * 60_000;
    const child = newTicket({
      subject: `Configure Azure – ${tag}`,
      description: `Join ${tag} to Azure AD, enrol it in Intune and confirm the compliance policies apply. Part of ${displayId(parent.number)}.`,
      source: 'email',
      priority: 'medium',
      requester,
      categoryId: 'cat_hardware',
      groupId: 'grp_desktop',
      tags: ['onboarding'],
      createdAt: at,
    });
    child.parentId = parent.id;
    pushConversation(child, {
      kind: 'incoming',
      source: 'email',
      author: contactActor(requester),
      from: contactAddress(requester),
      to: [SUPPORT],
      cc: [],
      bcc: [],
      subject: child.subject,
      body: child.description,
      status: null,
      createdAt: child.createdAt,
    });
    log(child.id, 'ticket.created', leadActor, web, { detail: `Created by ${lead.name} as a child of ${displayId(parent.number)}`, at: child.createdAt });
    child.assigneeId = assigneeId;
    log(child.id, 'ticket.assigned', leadActor, web, {
      changes: [{ field: 'Agent', from: null, to: agentById(assigneeId).name }],
      detail: 'Shared between agents',
      at: child.createdAt,
    });
    if (statusId !== 'st_open') {
      const st = statusOf(statusId);
      const doneAt = iso(at + 90 * 60_000);
      child.statusId = statusId;
      child.firstRespondedAt = iso(at + 20 * 60_000);
      if (st.category === 'resolved' || st.category === 'closed') child.resolvedAt = doneAt;
      child.lastActivityAt = doneAt;
      child.updatedAt = doneAt;
      log(child.id, 'ticket.updated', { type: 'agent', id: assigneeId, name: agentById(assigneeId).name }, web, {
        changes: [{ field: 'Status', from: 'Open', to: st.name }],
        at: doneAt,
      });
      if (st.category === 'resolved') {
        log(parent.id, 'ticket.child_resolved', { type: 'agent', id: assigneeId, name: agentById(assigneeId).name }, web, {
          detail: `${displayId(child.number)} “${child.subject}” is resolved`,
          at: doneAt,
        });
      }
    }
  }
  log(parent.id, 'ticket.child_added', leadActor, web, {
    detail: `${laptops.length} child tickets added (${displayId(parent.number + 1)} to ${displayId(parent.number + laptops.length)})`,
    at: iso(created + 30 * 60_000),
  });
  parent.lastActivityAt = iso(Date.now() - 40 * 60_000);
  parent.lastActivityPreview = 'Batch 1 of 8 laptops in progress: 3 done, 5 to go.';
  parent.updatedAt = parent.lastActivityAt;
}

// ---------------------------------------------------------------------------
// SLA recalculation when a company's policy changes
// ---------------------------------------------------------------------------

/**
 * Gives a company's open tickets the due times of its current policy, hours and time zone, counted from
 * when each ticket was raised. Only targets not yet met change: a first response already sent keeps its
 * result. Returns how many tickets changed.
 */
export function recalculateCompanySla(company: CompanyRec, from: { policy: SlaPolicyRec; timeZone?: string }, by?: Ctx) {
  const actor = by ? actorOf(by) : SYSTEM;
  const ctx = by ? ctxLog(by) : sysLog;
  const policy = effectivePolicy(company);
  const changes: ActivityChange[] = [];
  if (from.policy.id !== policy.id) changes.push({ field: 'SLA policy', from: from.policy.name, to: policy.name });
  if (from.timeZone && from.timeZone !== company.timeZone)
    changes.push({ field: 'Time zone', from: timeZoneLabel(from.timeZone), to: timeZoneLabel(company.timeZone) });
  const reason =
    changes.length === 1 && changes[0]!.field === 'Time zone'
      ? `${company.name} now counts in ${timeZoneLabel(company.timeZone)}`
      : `${company.name} moved to ${policy.name}`;
  let changed = 0;
  for (const t of db.tickets) {
    if (t.companyId !== company.id || t.mergedIntoId || !isActive(t)) continue;
    const due = dueTimes(t);
    const next = {
      firstResponseDueAt: t.firstRespondedAt ? t.firstResponseDueAt : due.firstResponseDueAt,
      resolutionDueAt: due.resolutionDueAt,
    };
    if (next.firstResponseDueAt === t.firstResponseDueAt && next.resolutionDueAt === t.resolutionDueAt) continue;
    Object.assign(t, next);
    changed++;
    log(t.id, 'sla.recalculated', actor, ctx, { changes, detail: `${reason}; due times recalculated` });
    rt.toTicket(t.id, 'ticket:updated', toTicketSummary(t));
  }
  return changed;
}

/**
 * Pauses or resumes the resolution clock to match the ticket's status: a Pending-type status pauses it;
 * leaving one pushes the due time back by the working time the pause lasted. Resolving a paused ticket
 * just closes the pause. Safe to call after any change.
 */
export function syncSlaPause(t: TicketRec, actor: Actor = SYSTEM, logCtx: Pick<ActivityEvent, 'source' | 'ipAddress'> = sysLog) {
  const open = openPause(t);
  const status = statusOf(t.statusId);
  const shouldPause = status.category === 'pending' && !t.resolvedAt && !t.mergedIntoId;
  if (shouldPause && !open) {
    t.slaPauses.push({ from: nowIso(), to: null });
    log(t.id, 'sla.paused', actor, logCtx, { detail: `Resolution clock paused while the ticket is ${status.name}` });
  } else if (!shouldPause && open) {
    open.to = nowIso();
    if (t.resolvedAt) return;
    const clock = slaClock(t);
    const paused = pausedWorkingMs(open.from, open.to, clock);
    t.resolutionDueAt = extendDue(t.resolutionDueAt, paused, clock);
    const lasted = paused >= 60_000 ? `${formatMinutes(Math.round(paused / 60_000))} of working time` : 'under a minute of working time';
    log(t.id, 'sla.resumed', actor, logCtx, { detail: `Resolution clock resumed after ${lasted}. Now due ${formatDue(t.resolutionDueAt, clock)}` });
  }
}

/** After a status changes category, tickets in it pause or resume to match. */
export function syncAllSlaPauses() {
  for (const t of db.tickets) if (!t.mergedIntoId) syncSlaPause(t);
}
