/** Who is viewing or typing on each ticket (collision detection). */
import type { ID, TicketViewer } from '@helpdesk/api';
import { rt } from './realtime';

interface Entry {
  agent: { id: ID; name: string };
  typing: boolean;
  since: string;
  /** Socket IDs of this agent on this ticket (several tabs count once) */
  sockets: Set<string>;
}

const tickets = new Map<ID, Map<ID, Entry>>();

function broadcast(ticketId: ID) {
  const viewers: TicketViewer[] = [...(tickets.get(ticketId)?.values() ?? [])].map(({ agent, typing, since }) => ({ agent, typing, since }));
  rt.toTicket(ticketId, 'presence:update', { ticketId, viewers });
}

export function join(ticketId: ID, agent: { id: ID; name: string }, socketId: string) {
  const viewers = tickets.get(ticketId) ?? new Map<ID, Entry>();
  tickets.set(ticketId, viewers);
  const entry = viewers.get(agent.id) ?? { agent, typing: false, since: new Date().toISOString(), sockets: new Set() };
  entry.sockets.add(socketId);
  viewers.set(agent.id, entry);
  broadcast(ticketId);
}

export function leave(ticketId: ID, agentId: ID, socketId: string) {
  const viewers = tickets.get(ticketId);
  const entry = viewers?.get(agentId);
  if (!viewers || !entry) return;
  entry.sockets.delete(socketId);
  if (!entry.sockets.size) viewers.delete(agentId);
  if (!viewers.size) tickets.delete(ticketId);
  broadcast(ticketId);
}

export function typing(ticketId: ID, agentId: ID, value: boolean) {
  const entry = tickets.get(ticketId)?.get(agentId);
  if (!entry || entry.typing === value) return;
  entry.typing = value;
  broadcast(ticketId);
}

/** A disconnected socket leaves every ticket it was on. */
export function disconnect(agentId: ID, socketId: string) {
  for (const [ticketId, viewers] of tickets) {
    if (viewers.get(agentId)?.sockets.has(socketId)) leave(ticketId, agentId, socketId);
  }
}

export function viewersOf(ticketId: ID): TicketViewer[] {
  return [...(tickets.get(ticketId)?.values() ?? [])].map(({ agent, typing: t, since }) => ({ agent, typing: t, since }));
}

/** Every agent on every ticket page now (for "who is working now") */
export function allViewers(): { ticketId: ID; viewer: TicketViewer }[] {
  return [...tickets].flatMap(([ticketId, viewers]) =>
    [...viewers.values()].map(({ agent, typing: t, since }) => ({ ticketId, viewer: { agent, typing: t, since } })),
  );
}
