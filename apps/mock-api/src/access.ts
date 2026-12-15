/** Sessions and privilege checks. The real backend enforces the same rules. */
import { randomBytes } from 'node:crypto';
import { ALL_PERMISSIONS, type Actor, type ActivityEvent, type ID, type Permission } from '@helpdesk/api';
import { db, type AgentRec, type TicketRec } from './db';
import { forbidden, HttpError, notFound } from './errors';
import { rt } from './realtime';

export interface Ctx {
  agent: AgentRec;
  permissions: Set<Permission>;
  source: ActivityEvent['source'];
  ip: string | null;
}

export const SUPER_ADMIN_ROLE = 'role_super_admin';
export const isSuperAdmin = (agent: AgentRec) => agent.roleId === SUPER_ADMIN_ROLE;

export function agentById(id: ID): AgentRec {
  const agent = db.agents.find((a) => a.id === id);
  if (!agent) throw notFound('Agent');
  return agent;
}

/** Role privileges, plus individual grants, minus individual denials. A Super Admin always has every privilege. */
export function effectivePermissions(agent: AgentRec): Permission[] {
  if (isSuperAdmin(agent)) return [...ALL_PERMISSIONS];
  const role = db.roles.find((r) => r.id === agent.roleId);
  const set = new Set<Permission>(role?.permissions ?? []);
  for (const p of agent.overrides.grant) set.add(p);
  for (const p of agent.overrides.deny) set.delete(p);
  return [...set];
}

/** A sign-in ends after 12 hours without use, and after 14 days at most */
export const SESSION_IDLE_MS = 12 * 60 * 60_000;
export const SESSION_MAX_MS = 14 * 24 * 60 * 60_000;

export function createSession(agent: AgentRec): string {
  if (!agent.active) throw new HttpError(403, 'inactive', 'This account is deactivated. Contact your administrator.');
  const token = `sess_${randomBytes(24).toString('base64url')}`;
  const now = Date.now();
  db.sessions.set(token, { agentId: agent.id, createdAt: now, lastSeenAt: now });
  return token;
}

export function agentForToken(token: string | undefined): AgentRec | null {
  const session = token ? db.sessions.get(token) : undefined;
  if (!session) return null;
  const now = Date.now();
  if (now - session.lastSeenAt > SESSION_IDLE_MS || now - session.createdAt > SESSION_MAX_MS) {
    db.sessions.delete(token!);
    return null;
  }
  const agent = db.agents.find((a) => a.id === session.agentId);
  if (!agent?.active) return null;
  session.lastSeenAt = now;
  return agent;
}

/** Signs an agent out everywhere, live connections included. */
export function endSessions(agentId: ID) {
  for (const [token, s] of db.sessions) if (s.agentId === agentId) db.sessions.delete(token);
  rt.dropRevokedSockets();
}

/** Clears expired sign-ins (and their live connections); runs every few minutes. */
export function sweepSessions() {
  for (const token of db.sessions.keys()) agentForToken(token);
  rt.dropRevokedSockets();
}

export function contextFor(token: string | undefined, ip: string | null, client?: string): Ctx {
  const agent = agentForToken(token);
  if (!agent) throw new HttpError(401, 'unauthorized', 'Your session has expired. Please sign in again.');
  return { agent, permissions: new Set(effectivePermissions(agent)), source: client === 'mobile' ? 'mobile' : 'web', ip };
}

export function requirePermission(ctx: Ctx, permission: Permission) {
  if (!ctx.permissions.has(permission)) throw forbidden();
}

export function actorOf(ctx: Ctx): Actor {
  return { type: 'agent', id: ctx.agent.id, name: ctx.agent.name };
}

/** Agents without "View all tickets" see tickets in their groups or assigned to them. */
export function agentCanSeeTicket(agent: AgentRec, permissions: { has(p: Permission): boolean }, t: TicketRec): boolean {
  if (permissions.has('tickets.view_all')) return true;
  return t.assigneeId === agent.id || (t.groupId !== null && agent.groupIds.includes(t.groupId));
}

export const canSeeTicket = (ctx: Ctx, t: TicketRec) => agentCanSeeTicket(ctx.agent, ctx.permissions, t);

/** Active agents who can open the ticket: the only ones who receive its live updates. */
export function ticketAudience(t: TicketRec): ID[] {
  return db.agents.filter((a) => a.active && agentCanSeeTicket(a, new Set(effectivePermissions(a)), t)).map((a) => a.id);
}
