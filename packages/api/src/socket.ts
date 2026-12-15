import { io, type Socket } from 'socket.io-client';
import type { ClientEvents, ServerEvents } from './events';

export type AgentSocket = Socket<ServerEvents, ClientEvents>;

/** Real-time connection for agents (web and mobile). */
export function connectAgentSocket(baseUrl: string, token: string): AgentSocket {
  return io(baseUrl, { auth: { token }, transports: ['websocket'] });
}
