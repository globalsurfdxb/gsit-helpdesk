import type { ActivityEvent, Agent, AppNotification, ConversationItem, ID, TicketSummary, TicketViewer, TimerState } from './types';

/** Events the server pushes to agents. */
export interface ServerEvents {
  'ticket:created': (ticket: TicketSummary) => void;
  'ticket:updated': (ticket: TicketSummary) => void;
  'ticket:assigned': (payload: { ticket: TicketSummary; agentId: ID | null; previousAgentId: ID | null }) => void;
  'conversation:created': (item: ConversationItem) => void;
  'activity:created': (event: ActivityEvent) => void;
  /** Sent only to the agent who owns the timer */
  'timer:updated': (state: TimerState) => void;
  'agent:updated': (agent: Agent) => void;
  /** Field definitions, views or canned responses changed: refetch them */
  'config:changed': (what: 'fields' | 'views' | 'canned' | 'agents' | 'clients' | 'plans') => void;
  /** Sent only to the recipient */
  'notification:created': (notification: AppNotification) => void;
  /** A recipient's notification was read or resolved (sent only to the recipient) */
  'notification:updated': (notification: AppNotification) => void;
  /** Onboarding links or requests changed (sent to agents who manage clients) */
  'onboarding:changed': () => void;
  /** Client details-update links or requests changed (sent to agents who manage clients) */
  'client-updates:changed': () => void;
  /** Who is viewing or typing on a ticket (collision detection) */
  'presence:update': (payload: { ticketId: ID; viewers: TicketViewer[] }) => void;
}

/** Events agents send to the server. */
export interface ClientEvents {
  'presence:join': (ticketId: ID) => void;
  'presence:leave': (ticketId: ID) => void;
  'presence:typing': (payload: { ticketId: ID; typing: boolean }) => void;
}
