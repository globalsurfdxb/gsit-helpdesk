/** Agents, roles, groups, clients, ticket fields, saved views, canned responses and profile. */
import { randomUUID } from 'node:crypto';
import {
  AVAILABILITY_LABELS,
  companyStatusOf,
  deleteCompanyPhrase,
  PERMISSIONS,
  signatureFromText,
  supportedUsersCheck,
  supportedUsersMessage,
  timeZoneForCountry,
  type SupportedUsersTerms,
  type CompanyActiveInput,
  type CompanyStatus,
  type Permission,
} from '@helpdesk/api';
import type {
  AgentInput,
  Availability,
  CannedAction,
  CannedResponseInput,
  CategoryInput,
  CompanyInput,
  ContactInput,
  GroupInput,
  ID,
  ProfileInput,
  RoleInput,
  RoutingRuleInput,
  SavedViewInput,
  StatusInput,
  TagInput,
} from '@helpdesk/api';
import { endSessions, isSuperAdmin, requirePermission, SUPER_ADMIN_ROLE, type Ctx } from './access';
import { db, type AgentRec, type CannedRec, type CompanyRec, type ContactRec, type ViewRec } from './db';
import { conflict, forbidden, HttpError, invalid, notFound } from './errors';
import { rt } from './realtime';
import { cannedVisible, canEditCanned, toAgent, toCanned, toCompany, toContact, toMe, toRole, toRoutingRule, toTag, toView } from './serialize';
import { drainUnassigned, recalculateCompanySla, stopTimer, syncAllSlaPauses } from './tickets';
import { checkPlanExpiry } from './notifications';
import { effectivePolicy, findPlan, findPolicy } from './plans';

const nowIso = () => new Date().toISOString();
const newId = (prefix: string) => `${prefix}_${randomUUID().slice(0, 8)}`;
const sameName = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

// ---------------------------------------------------------------------------
// Profile
// ---------------------------------------------------------------------------

export function updateProfile(ctx: Ctx, input: ProfileInput) {
  Object.assign(ctx.agent, {
    name: input.name,
    phone: input.phone ?? null,
    jobTitle: input.jobTitle ?? null,
    signatureOnReply: input.signatureOnReply,
  });
  rt.toAgents('agent:updated', toAgent(ctx.agent));
  return toMe(ctx.agent);
}

type AvailabilityChange = { availability: Availability; leaveUntil?: string | null };

/** Round-robin only picks online agents, so away, on leave and offline agents are skipped without extra rules. */
function applyAvailability(agent: AgentRec, input: AvailabilityChange) {
  agent.availability = input.availability;
  agent.leaveUntil = input.availability === 'on_leave' ? (input.leaveUntil ?? null) : null;
  if (input.availability !== 'online') stopTimer(agent.id, `Status set to ${AVAILABILITY_LABELS[input.availability].toLowerCase()}`);
  rt.toAgents('agent:updated', toAgent(agent));
  if (input.availability === 'online') drainUnassigned();
}

export function setAvailability(ctx: Ctx, input: AvailabilityChange) {
  applyAvailability(ctx.agent, input);
  return toMe(ctx.agent);
}

/** An admin sets another agent's availability, e.g. puts them on leave. */
export function setAgentAvailability(ctx: Ctx, id: ID, input: AvailabilityChange) {
  requirePermission(ctx, 'admin.agents');
  const agent = db.agents.find((a) => a.id === id);
  if (!agent) throw notFound('Agent');
  if (!agent.active) throw invalid('This agent is deactivated');
  applyAvailability(agent, input);
  return toAgent(agent);
}

/** Leave with a return date ends by itself: the agent goes offline and signs in to go online again. */
export function expireLeave(now = Date.now()) {
  for (const agent of db.agents) {
    if (agent.availability === 'on_leave' && agent.leaveUntil && new Date(agent.leaveUntil).getTime() <= now) {
      applyAvailability(agent, { availability: 'offline' });
    }
  }
}

// ---------------------------------------------------------------------------
// Agents, roles, groups, routing
// ---------------------------------------------------------------------------

/**
 * Nobody can hand out more than they have: outside Super Admin, an agent manager or role editor can only give
 * privileges they hold themselves. Without this, "Manage agents" or "Manage roles" would lead to every privilege.
 */
function assertCanGive(ctx: Ctx, permissions: readonly Permission[]) {
  if (isSuperAdmin(ctx.agent)) return;
  const missing = permissions.filter((p) => !ctx.permissions.has(p));
  if (missing.length) throw forbidden(`You can only give privileges you have yourself (${missing.map((p) => PERMISSIONS[p].label).join(', ')})`);
}

const rolePermissions = (roleId: ID) => db.roles.find((r) => r.id === roleId)?.permissions ?? [];

function assertCanGiveRole(ctx: Ctx, roleId: ID) {
  if (roleId === SUPER_ADMIN_ROLE && !isSuperAdmin(ctx.agent)) throw forbidden('Only a Super Admin can make someone a Super Admin');
  assertCanGive(ctx, rolePermissions(roleId));
}

function checkAgentRefs(input: AgentInput) {
  if (!db.roles.some((r) => r.id === input.roleId)) throw invalid('Role not found', { roleId: 'Role not found' });
  if (input.groupIds?.some((g) => !db.groups.some((x) => x.id === g))) throw invalid('Group not found', { groupIds: 'Group not found' });
}

export function createAgent(ctx: Ctx, input: AgentInput & { email: string; name: string }) {
  requirePermission(ctx, 'admin.agents');
  checkAgentRefs(input);
  assertCanGiveRole(ctx, input.roleId);
  assertCanGive(ctx, input.permissionOverrides?.grant ?? []);
  if (db.agents.some((a) => a.email === input.email)) throw conflict('An agent with this email already exists', { email: 'Already in use' });
  const agent = {
    id: newId('agt'),
    name: input.name,
    email: input.email,
    phone: input.phone ?? null,
    jobTitle: input.jobTitle ?? null,
    roleId: input.roleId,
    groupIds: input.groupIds,
    availability: 'offline' as const,
    active: input.active,
    overrides: input.permissionOverrides,
    maxOpenTickets: input.maxOpenTickets,
    signatures: [
      { id: newId('sig'), name: 'Formal', doc: signatureFromText(`Best regards,\n${input.name}`), isDefault: true, updatedAt: new Date().toISOString() },
    ],
    signatureOnReply: true,
  };
  db.agents.push(agent);
  rt.toAgents('config:changed', 'agents');
  return toAgent(agent);
}

export function updateAgent(ctx: Ctx, id: ID, input: AgentInput & { email: string; name: string }) {
  requirePermission(ctx, 'admin.agents');
  const agent = db.agents.find((a) => a.id === id);
  if (!agent) throw notFound('Agent');
  checkAgentRefs(input);
  if (db.agents.some((a) => a.id !== id && a.email === input.email)) throw conflict('An agent with this email already exists', { email: 'Already in use' });
  if (id === ctx.agent.id && (!input.active || input.roleId !== agent.roleId)) {
    throw invalid('You cannot deactivate yourself or change your own role');
  }
  const grants = input.permissionOverrides?.grant ?? [];
  const denies = input.permissionOverrides?.deny ?? [];
  const sameList = (a: readonly string[], b: readonly string[]) => [...a].sort().join('|') === [...b].sort().join('|');
  if (id === ctx.agent.id && (!sameList(grants, agent.overrides.grant) || !sameList(denies, agent.overrides.deny))) {
    throw invalid('You cannot change your own privileges. Ask another administrator.');
  }
  if (isSuperAdmin(agent) && !isSuperAdmin(ctx.agent)) throw forbidden('Only a Super Admin can change a Super Admin');
  if (input.roleId !== agent.roleId) assertCanGiveRole(ctx, input.roleId);
  assertCanGive(
    ctx,
    grants.filter((p) => !agent.overrides.grant.includes(p)),
  );
  const superAdmins = db.agents.filter((a) => a.roleId === 'role_super_admin' && a.active);
  if (agent.roleId === 'role_super_admin' && superAdmins.length === 1 && (input.roleId !== 'role_super_admin' || !input.active)) {
    throw invalid('At least one active Super Admin is required');
  }
  Object.assign(agent, {
    name: input.name,
    email: input.email,
    phone: input.phone ?? null,
    jobTitle: input.jobTitle ?? null,
    roleId: input.roleId,
    groupIds: input.groupIds,
    active: input.active,
    overrides: input.permissionOverrides,
    maxOpenTickets: input.maxOpenTickets,
  });
  if (!agent.active) {
    stopTimer(agent.id, 'Agent deactivated');
    // Signed out everywhere, open tabs included
    endSessions(agent.id);
  }
  rt.toAgents('agent:updated', toAgent(agent));
  drainUnassigned();
  return toAgent(agent);
}

export function createRole(ctx: Ctx, input: RoleInput) {
  requirePermission(ctx, 'admin.roles');
  assertCanGive(ctx, input.permissions);
  if (db.roles.some((r) => sameName(r.name, input.name))) throw conflict('A role with this name exists', { name: 'Already in use' });
  const role = { id: newId('role'), name: input.name, description: input.description, system: false, permissions: input.permissions };
  db.roles.push(role);
  return toRole(role.id);
}

export function updateRole(ctx: Ctx, id: ID, input: RoleInput) {
  requirePermission(ctx, 'admin.roles');
  const role = db.roles.find((r) => r.id === id);
  if (!role) throw notFound('Role');
  if (role.id === SUPER_ADMIN_ROLE) throw forbidden('The Super Admin role always has every privilege');
  assertCanGive(
    ctx,
    input.permissions.filter((p) => !role.permissions.includes(p)),
  );
  if (db.roles.some((r) => r.id !== id && sameName(r.name, input.name))) throw conflict('A role with this name exists', { name: 'Already in use' });
  Object.assign(role, { name: role.system ? role.name : input.name, description: input.description, permissions: input.permissions });
  rt.toAgents('config:changed', 'agents');
  return toRole(id);
}

export function deleteRole(ctx: Ctx, id: ID) {
  requirePermission(ctx, 'admin.roles');
  const role = db.roles.find((r) => r.id === id);
  if (!role) throw notFound('Role');
  if (role.system) throw forbidden('Built-in roles cannot be deleted');
  if (db.agents.some((a) => a.roleId === id)) throw conflict('Move the agents in this role to another role first');
  db.roles.splice(db.roles.indexOf(role), 1);
}

export function listGroups() {
  return db.groups.map((g) => ({ ...g, agentIds: db.agents.filter((a) => a.groupIds.includes(g.id)).map((a) => a.id) }));
}

function setGroupMembers(groupId: ID, agentIds: ID[]) {
  for (const a of db.agents) {
    const member = agentIds.includes(a.id);
    if (member && !a.groupIds.includes(groupId)) a.groupIds.push(groupId);
    if (!member) a.groupIds = a.groupIds.filter((g) => g !== groupId);
  }
}

export function createGroup(ctx: Ctx, input: GroupInput & { name: string }) {
  requirePermission(ctx, 'admin.groups');
  if (db.groups.some((g) => sameName(g.name, input.name))) throw conflict('A group with this name exists', { name: 'Already in use' });
  const group = { id: newId('grp'), name: input.name, description: input.description ?? null };
  db.groups.push(group);
  db.routing.push({ groupId: group.id, enabled: true, respectCapacity: true, pointer: null });
  setGroupMembers(group.id, input.agentIds);
  rt.toAgents('config:changed', 'agents');
  return listGroups().find((g) => g.id === group.id)!;
}

export function updateGroup(ctx: Ctx, id: ID, input: GroupInput & { name: string }) {
  requirePermission(ctx, 'admin.groups');
  const group = db.groups.find((g) => g.id === id);
  if (!group) throw notFound('Group');
  if (db.groups.some((g) => g.id !== id && sameName(g.name, input.name))) throw conflict('A group with this name exists', { name: 'Already in use' });
  group.name = input.name;
  group.description = input.description ?? null;
  setGroupMembers(id, input.agentIds);
  rt.toAgents('config:changed', 'agents');
  drainUnassigned();
  return listGroups().find((g) => g.id === id)!;
}

export function updateRouting(ctx: Ctx, groupId: ID, input: RoutingRuleInput) {
  requirePermission(ctx, 'admin.groups');
  const rule = db.routing.find((r) => r.groupId === groupId);
  if (!rule) throw notFound('Group');
  if (input.enabled !== undefined) rule.enabled = input.enabled;
  if (input.respectCapacity !== undefined) rule.respectCapacity = input.respectCapacity;
  drainUnassigned();
  return toRoutingRule(rule);
}

// ---------------------------------------------------------------------------
// Clients
// ---------------------------------------------------------------------------

/** planId filters by plan; "none" lists companies without one. status: active, inactive or expired. */
export function listCompanies(query: { q?: string; vipOnly?: boolean; planId?: string; status?: CompanyStatus }) {
  const q = query.q?.trim().toLowerCase();
  const plan = query.planId === 'none' ? null : query.planId;
  return db.companies
    .filter((c) => (!query.vipOnly || c.vip) && (query.planId === undefined || c.planId === plan))
    .filter((c) => !query.status || companyStatusOf(c) === query.status)
    .filter((c) => !q || `${c.name} ${c.domains.join(' ')}`.toLowerCase().includes(q))
    .sort((a, b) => a.name.localeCompare(b.name))
    .map(toCompany);
}

export function getCompany(id: ID) {
  const c = db.companies.find((x) => x.id === id);
  if (!c) throw notFound('Company');
  return toCompany(c);
}

export type CompanyData = Omit<CompanyInput, 'supportedUsers'> & { name: string; planId: ID | null; slaPolicyId: ID | null; supportedUsers?: number | null };

export function checkCompany(input: CompanyData, existing?: CompanyRec) {
  const id = existing?.id;
  if (db.companies.some((c) => c.id !== id && sameName(c.name, input.name))) throw conflict('A company with this name exists', { name: 'Already in use' });
  for (const d of input.domains) {
    const owner = db.companies.find((c) => c.id !== id && c.domains.includes(d));
    if (owner) throw conflict(`${d} already belongs to ${owner.name}`, { domains: `${d} already belongs to ${owner.name}` });
  }
  const plan = findPlan(input.planId);
  if (input.planId && !plan) throw invalid('Plan not found', { planId: 'Not found' });
  // Companies already on an archived plan keep it; nobody new can join one
  if (plan?.archived && existing?.planId !== plan.id) throw invalid(`${plan.name} is archived`, { planId: 'This plan is archived' });
  if (input.slaPolicyId && !findPolicy(input.slaPolicyId)) throw invalid('SLA policy not found', { slaPolicyId: 'Not found' });
}

/** The fields an edit sets. Active / inactive is changed only through setCompanyActive. */
export const companyFields = (input: CompanyData): Omit<CompanyRec, 'id' | 'createdAt' | 'planHistory' | 'active' | 'statusChange'> => ({
  name: input.name,
  domains: input.domains,
  phone: input.phone ?? null,
  website: input.website ?? null,
  address: input.address,
  timeZone: input.timeZone ?? timeZoneForCountry(input.address.country),
  vip: input.vip,
  planId: input.planId,
  planNotes: input.planId ? (input.planNotes ?? null) : null,
  // A term belongs to a plan: without one there is nothing to expire
  planStartsOn: input.planId ? (input.planStartsOn ?? null) : null,
  planExpiresOn: input.planId ? (input.planExpiresOn ?? null) : null,
  slaPolicyId: input.slaPolicyId,
  notes: input.notes ?? null,
  supportedUsers: input.supportedUsers ?? null,
  // Enforcing needs a number to enforce
  enforceSupportedUsers: input.supportedUsers ? Boolean(input.enforceSupportedUsers) : false,
});

/**
 * Refuses contacts that would take an enforcing company over its supported users. Contacts already
 * there are never removed, and a company that allows going over only gets a warning in the forms.
 * `removing` counts contacts leaving the company in the same step; `terms` replaces the company's own.
 */
export function assertSupportedUsers(
  company: Pick<CompanyRec, 'id' | 'name'>,
  terms: SupportedUsersTerms,
  adding: number,
  opts: { removing?: number; fields?: Record<string, string> } = {},
) {
  if (adding <= 0) return;
  const current = db.contacts.filter((c) => c.companyId === company.id).length - (opts.removing ?? 0);
  if (supportedUsersCheck(terms, current + adding) === 'blocked') {
    throw new HttpError(409, 'supported_users_exceeded', supportedUsersMessage(company.name, terms, current, adding), opts.fields);
  }
}

/** Contacts joining a company: a new contact, or one moved from elsewhere */
function checkContactLimit(input: ContactData, previousCompanyId: ID | null) {
  if (!input.companyId || input.companyId === previousCompanyId) return;
  const company = db.companies.find((c) => c.id === input.companyId);
  if (company) assertSupportedUsers(company, company, 1, { fields: { companyId: 'Over this company’s supported users' } });
}

export const planChange = (ctx: Ctx, from: ID | null, to: ID | null) => ({
  at: nowIso(),
  byName: ctx.agent.name,
  fromName: findPlan(from)?.name ?? null,
  toName: findPlan(to)?.name ?? null,
});

export function createCompany(ctx: Ctx, input: CompanyData) {
  requirePermission(ctx, 'clients.manage');
  checkCompany(input);
  const company: CompanyRec = {
    id: newId('cmp'),
    ...companyFields(input),
    active: true,
    statusChange: null,
    planHistory: input.planId ? [planChange(ctx, null, input.planId)] : [],
    createdAt: nowIso(),
  };
  db.companies.push(company);
  checkPlanExpiry();
  rt.toAgents('config:changed', 'clients');
  return toCompany(company);
}

/** A new plan, policy or time zone recalculates the SLA due times of the company's open tickets. */
export function updateCompany(ctx: Ctx, id: ID, input: CompanyData) {
  requirePermission(ctx, 'clients.manage');
  const company = db.companies.find((c) => c.id === id);
  if (!company) throw notFound('Company');
  checkCompany(input, company);
  const fromPlan = company.planId;
  const fromPolicy = effectivePolicy(company);
  const fromTimeZone = company.timeZone;
  Object.assign(company, companyFields(input));
  if (fromPlan !== company.planId) company.planHistory.unshift(planChange(ctx, fromPlan, company.planId));
  const clockChanged = fromPolicy.id !== effectivePolicy(company).id || fromTimeZone !== company.timeZone;
  const recalculatedTickets = clockChanged ? recalculateCompanySla(company, { policy: fromPolicy, timeZone: fromTimeZone }, ctx) : 0;
  checkPlanExpiry();
  rt.toAgents('config:changed', 'clients');
  return { ...toCompany(company), recalculatedTickets };
}

/** Switches a company on or off. While off (or after its plan expires) it and its contacts can't raise new tickets. */
export function setCompanyActive(ctx: Ctx, id: ID, input: CompanyActiveInput & { active: boolean }) {
  requirePermission(ctx, 'clients.manage');
  const company = db.companies.find((c) => c.id === id);
  if (!company) throw notFound('Company');
  if (company.active !== input.active) {
    company.active = input.active;
    company.statusChange = { active: input.active, at: nowIso(), byName: ctx.agent.name, reason: input.reason ?? null };
    checkPlanExpiry();
    rt.toAgents('config:changed', 'clients');
  }
  return toCompany(company);
}

/**
 * Deletes a company. Only a Super Admin, and only with the typed phrase "sudo delete <name>".
 * Contacts stay, without a company. Tickets stay with their full history, no longer linked to a company.
 * Canned responses written for this company only are removed; saved filters stop filtering by it.
 */
export function deleteCompany(ctx: Ctx, id: ID, input: { confirm: string }) {
  if (!isSuperAdmin(ctx.agent)) throw forbidden('Only a Super Admin can delete a company');
  const company = db.companies.find((c) => c.id === id);
  if (!company) throw notFound('Company');
  const phrase = deleteCompanyPhrase(company.name);
  if (input.confirm.trim() !== phrase) throw invalid(`Type “${phrase}” to confirm`, { confirm: `Type “${phrase}” exactly` });

  let contactsUnlinked = 0;
  for (const c of db.contacts) if (c.companyId === id) ((c.companyId = null), contactsUnlinked++);
  let ticketsKept = 0;
  for (const t of db.tickets) if (t.companyId === id) ((t.companyId = null), ticketsKept++);
  const cannedBefore = db.canned.length;
  db.canned = db.canned.filter((r) => r.companyId !== id);
  for (const v of db.views) if (v.filters.companyIds?.includes(id)) v.filters.companyIds = v.filters.companyIds.filter((x) => x !== id);
  db.companies = db.companies.filter((c) => c.id !== id);
  checkPlanExpiry();
  rt.toAgents('config:changed', 'clients');
  rt.toAgents('config:changed', 'canned');
  rt.toAgents('config:changed', 'views');
  return { contactsUnlinked, ticketsKept, cannedRemoved: cannedBefore - db.canned.length };
}

export function listContacts(query: { q?: string; companyId?: ID; vipOnly?: boolean }) {
  const q = query.q?.trim().toLowerCase();
  return db.contacts
    .map(toContact)
    .filter(
      (c) =>
        (!query.companyId || c.companyId === query.companyId) &&
        (!query.vipOnly || c.effectiveVip) &&
        (!q || `${c.name} ${c.email ?? ''} ${c.phone ?? ''} ${c.whatsapp ?? ''} ${c.companyName ?? ''}`.toLowerCase().includes(q)),
    )
    .sort((a, b) => a.name.localeCompare(b.name));
}

export function getContact(id: ID) {
  const c = db.contacts.find((x) => x.id === id);
  if (!c) throw notFound('Contact');
  return toContact(c);
}

/** Contacts made by the admin form always have an email; ones from an approved onboarding may not. */
export type ContactData = Omit<ContactInput, 'email'> & { email?: string | null };

export function checkContact(input: ContactData, id?: ID) {
  if (input.companyId && !db.companies.some((c) => c.id === input.companyId)) throw invalid('Company not found', { companyId: 'Not found' });
  for (const e of [input.email, ...input.otherEmails].filter((x): x is string => Boolean(x))) {
    const owner = db.contacts.find((c) => c.id !== id && (c.email === e || c.otherEmails.includes(e)));
    if (owner)
      throw conflict(`${e} already belongs to ${owner.name}`, { [e === input.email ? 'email' : 'otherEmails']: `${e} is already used by ${owner.name}` });
  }
}

export const contactFields = (input: ContactData & { name: string }): Omit<ContactRec, 'id' | 'createdAt'> => ({
  name: input.name,
  email: input.email ?? null,
  otherEmails: input.otherEmails,
  phone: input.phone ?? null,
  whatsapp: input.whatsapp ?? null,
  jobTitle: input.jobTitle ?? null,
  companyId: input.companyId,
  vip: input.vip,
});

export function createContact(ctx: Ctx, input: ContactInput & { name: string }) {
  requirePermission(ctx, 'clients.manage');
  checkContact(input);
  checkContactLimit(input, null);
  const contact: ContactRec = { id: newId('con'), ...contactFields(input), createdAt: nowIso() };
  db.contacts.push(contact);
  rt.toAgents('config:changed', 'clients');
  return toContact(contact);
}

export function updateContact(ctx: Ctx, id: ID, input: ContactInput & { name: string }) {
  requirePermission(ctx, 'clients.manage');
  const contact = db.contacts.find((c) => c.id === id);
  if (!contact) throw notFound('Contact');
  checkContact(input, id);
  checkContactLimit(input, contact.companyId);
  Object.assign(contact, contactFields(input));
  // Open tickets follow the contact's company
  for (const t of db.tickets) if (t.requesterId === id) t.companyId = contact.companyId;
  rt.toAgents('config:changed', 'clients');
  return toContact(contact);
}

// ---------------------------------------------------------------------------
// Ticket fields
// ---------------------------------------------------------------------------

const fieldsChanged = () => rt.toAgents('config:changed', 'fields');

export const listStatuses = () => [...db.statuses].sort((a, b) => a.order - b.order);

export function createStatus(ctx: Ctx, input: StatusInput) {
  requirePermission(ctx, 'admin.fields');
  if (db.statuses.some((s) => sameName(s.name, input.name))) throw conflict('A status with this name exists', { name: 'Already in use' });
  const status = { id: newId('st'), ...input, system: false, order: Math.max(...db.statuses.map((s) => s.order)) + 1 };
  db.statuses.push(status);
  fieldsChanged();
  return status;
}

export function updateStatus(ctx: Ctx, id: ID, input: StatusInput) {
  requirePermission(ctx, 'admin.fields');
  const status = db.statuses.find((s) => s.id === id);
  if (!status) throw notFound('Status');
  if (db.statuses.some((s) => s.id !== id && sameName(s.name, input.name))) throw conflict('A status with this name exists', { name: 'Already in use' });
  // Built-in statuses keep their behaviour so the core workflow cannot break
  Object.assign(status, { name: input.name, tone: input.tone, category: status.system ? status.category : input.category });
  // Moving a status in or out of the Pending category pauses or resumes its tickets' resolution clocks
  syncAllSlaPauses();
  fieldsChanged();
  return status;
}

export function deleteStatus(ctx: Ctx, id: ID) {
  requirePermission(ctx, 'admin.fields');
  const status = db.statuses.find((s) => s.id === id);
  if (!status) throw notFound('Status');
  if (status.system) throw forbidden('Built-in statuses cannot be deleted');
  const inUse = db.tickets.filter((t) => t.statusId === id).length;
  if (inUse) throw conflict(`${inUse} ticket(s) use this status. Change them first.`);
  db.statuses.splice(db.statuses.indexOf(status), 1);
  fieldsChanged();
}

export const listCategories = () => [...db.categories].sort((a, b) => a.order - b.order);

export function createCategory(ctx: Ctx, input: CategoryInput & { name: string }) {
  requirePermission(ctx, 'admin.fields');
  if (db.categories.some((c) => sameName(c.name, input.name))) throw conflict('A category with this name exists', { name: 'Already in use' });
  const category = { id: newId('cat'), name: input.name, description: input.description ?? null, order: db.categories.length + 1 };
  db.categories.push(category);
  fieldsChanged();
  return category;
}

export function updateCategory(ctx: Ctx, id: ID, input: CategoryInput & { name: string }) {
  requirePermission(ctx, 'admin.fields');
  const category = db.categories.find((c) => c.id === id);
  if (!category) throw notFound('Category');
  if (db.categories.some((c) => c.id !== id && sameName(c.name, input.name))) throw conflict('A category with this name exists', { name: 'Already in use' });
  Object.assign(category, { name: input.name, description: input.description ?? null });
  fieldsChanged();
  return category;
}

export function deleteCategory(ctx: Ctx, id: ID) {
  requirePermission(ctx, 'admin.fields');
  const category = db.categories.find((c) => c.id === id);
  if (!category) throw notFound('Category');
  for (const t of db.tickets) if (t.categoryId === id) t.categoryId = null;
  db.categories.splice(db.categories.indexOf(category), 1);
  fieldsChanged();
}

export const listTags = () => [...db.tags].sort((a, b) => a.name.localeCompare(b.name)).map(toTag);

export function createTag(ctx: Ctx, input: TagInput) {
  requirePermission(ctx, 'admin.fields');
  if (db.tags.some((t) => sameName(t.name, input.name))) throw conflict('This tag exists', { name: 'Already in use' });
  const tag = { id: newId('tag'), ...input };
  db.tags.push(tag);
  fieldsChanged();
  return toTag(tag);
}

export function updateTag(ctx: Ctx, id: ID, input: TagInput) {
  requirePermission(ctx, 'admin.fields');
  const tag = db.tags.find((t) => t.id === id);
  if (!tag) throw notFound('Tag');
  if (db.tags.some((t) => t.id !== id && sameName(t.name, input.name))) throw conflict('This tag exists', { name: 'Already in use' });
  // Renaming a tag renames it on every ticket
  for (const t of db.tickets) t.tags = t.tags.map((x) => (x === tag.name ? input.name : x));
  Object.assign(tag, input);
  fieldsChanged();
  return toTag(tag);
}

export function deleteTag(ctx: Ctx, id: ID) {
  requirePermission(ctx, 'admin.fields');
  const tag = db.tags.find((t) => t.id === id);
  if (!tag) throw notFound('Tag');
  for (const t of db.tickets) t.tags = t.tags.filter((x) => x !== tag.name);
  db.tags.splice(db.tags.indexOf(tag), 1);
  fieldsChanged();
}

// ---------------------------------------------------------------------------
// Saved views
// ---------------------------------------------------------------------------

function viewVisible(v: ViewRec, ctx: Ctx) {
  return v.visibility === 'everyone' || v.ownerId === ctx.agent.id || (v.visibility === 'groups' && v.groupIds.some((g) => ctx.agent.groupIds.includes(g)));
}

export function listViews(ctx: Ctx) {
  return db.views.filter((v) => viewVisible(v, ctx)).map((v) => toView(v, ctx));
}

function checkSharing(ctx: Ctx, input: SavedViewInput) {
  if (input.visibility !== 'private') requirePermission(ctx, 'views.share');
  if (input.groupIds.some((g) => !db.groups.some((x) => x.id === g))) throw invalid('Group not found');
}

export function createView(ctx: Ctx, input: SavedViewInput) {
  checkSharing(ctx, input);
  const view: ViewRec = { id: newId('view'), ...input, groupIds: input.visibility === 'groups' ? input.groupIds : [], ownerId: ctx.agent.id, system: false };
  db.views.push(view);
  if (view.visibility !== 'private') rt.toAgents('config:changed', 'views');
  return toView(view, ctx);
}

function editableView(ctx: Ctx, id: ID) {
  const view = db.views.find((v) => v.id === id);
  if (!view || !viewVisible(view, ctx)) throw notFound('View');
  if (!toView(view, ctx).editable) throw forbidden('Only the owner can change this view');
  return view;
}

export function updateView(ctx: Ctx, id: ID, input: SavedViewInput) {
  const view = editableView(ctx, id);
  checkSharing(ctx, input);
  Object.assign(view, { ...input, groupIds: input.visibility === 'groups' ? input.groupIds : [] });
  rt.toAgents('config:changed', 'views');
  return toView(view, ctx);
}

export function deleteView(ctx: Ctx, id: ID) {
  const view = editableView(ctx, id);
  db.views.splice(db.views.indexOf(view), 1);
  rt.toAgents('config:changed', 'views');
}

// ---------------------------------------------------------------------------
// Canned responses
// ---------------------------------------------------------------------------

/** Agents see their own, global, their groups' and every company-scoped response. */
export function listCanned(ctx: Ctx) {
  return db.canned
    .filter((c) => cannedVisible(c, ctx))
    .sort((a, b) => a.title.localeCompare(b.title))
    .map((c) => toCanned(c, ctx));
}

function checkCanned(ctx: Ctx, input: CannedResponseInput & { shortcut: string }, id?: ID) {
  if (input.scope !== 'personal') requirePermission(ctx, 'canned.manage_shared');
  if (input.scope === 'group' && !db.groups.some((g) => g.id === input.groupId)) throw invalid('Group not found', { groupId: 'Not found' });
  if (input.scope === 'company' && !db.companies.some((c) => c.id === input.companyId)) throw invalid('Company not found', { companyId: 'Not found' });
  checkActions(input.actions ?? []);
  const clash = db.canned.find((c) => c.id !== id && c.shortcut === input.shortcut && (c.scope !== 'personal' || c.ownerId === ctx.agent.id));
  if (clash) throw conflict(`/${input.shortcut} is already used by “${clash.title}”`, { shortcut: `Already used by “${clash.title}”` });
}

/** Every status, agent and group a macro names must exist (agents must also be active). */
function checkActions(actions: CannedAction[]) {
  actions.forEach((a, i) => {
    const fail = (field: string, message: string) => {
      throw invalid(`Action ${i + 1}: ${message}`, { [`actions.${i}.${field}`]: message });
    };
    if (a.type === 'set_status' && !db.statuses.some((x) => x.id === a.statusId)) fail('statusId', 'Status not found');
    if (a.type === 'assign_group' && !db.groups.some((g) => g.id === a.groupId)) fail('groupId', 'Group not found');
    if (a.type === 'assign_agent' && a.agentId && !db.agents.find((x) => x.id === a.agentId)?.active) fail('agentId', 'Agent not found or deactivated');
  });
}

const cannedFields = (input: CannedResponseInput & { shortcut: string; title: string; body: string }) => ({
  title: input.title,
  shortcut: input.shortcut,
  body: input.body,
  actions: input.actions ?? [],
  scope: input.scope,
  groupId: input.scope === 'group' ? (input.groupId ?? null) : null,
  companyId: input.scope === 'company' ? (input.companyId ?? null) : null,
  updatedAt: nowIso(),
});

export function createCanned(ctx: Ctx, input: CannedResponseInput & { shortcut: string; title: string; body: string }) {
  checkCanned(ctx, input);
  const canned: CannedRec = { id: newId('cr'), ownerId: ctx.agent.id, ...cannedFields(input) };
  db.canned.push(canned);
  rt.toAgents('config:changed', 'canned');
  return toCanned(canned, ctx);
}

function editableCanned(ctx: Ctx, id: ID) {
  const canned = db.canned.find((c) => c.id === id);
  if (!canned) throw notFound('Canned response');
  if (!canEditCanned(canned, ctx)) throw forbidden('You cannot edit this canned response');
  return canned;
}

export function updateCanned(ctx: Ctx, id: ID, input: CannedResponseInput & { shortcut: string; title: string; body: string }) {
  const canned = editableCanned(ctx, id);
  checkCanned(ctx, input, id);
  Object.assign(canned, cannedFields(input));
  rt.toAgents('config:changed', 'canned');
  return toCanned(canned, ctx);
}

export function deleteCanned(ctx: Ctx, id: ID) {
  const canned = editableCanned(ctx, id);
  db.canned.splice(db.canned.indexOf(canned), 1);
  rt.toAgents('config:changed', 'canned');
}
