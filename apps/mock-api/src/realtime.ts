import type { ID, ServerEvents } from '@helpdesk/api';

/** Bridge from the store to Socket.IO, bound in server.ts. */
export interface Realtime {
  toAgents<E extends keyof ServerEvents>(event: E, ...args: Parameters<ServerEvents[E]>): void;
  toAgent<E extends keyof ServerEvents>(agentId: ID, event: E, ...args: Parameters<ServerEvents[E]>): void;
  /** Only to agents who can open the ticket. Ticket changes also reach agents who could open it until now, so their lists drop it. */
  toTicket<E extends keyof ServerEvents>(ticketId: ID, event: E, ...args: Parameters<ServerEvents[E]>): void;
  /** Disconnects live connections whose sign-in has ended (sign-out, deactivation, expiry). */
  dropRevokedSockets(): void;
}

export const rt: Realtime = { toAgents() {}, toAgent() {}, toTicket() {}, dropRevokedSockets() {} };

export function bindRealtime(impl: Realtime) {
  Object.assign(rt, impl);
}
