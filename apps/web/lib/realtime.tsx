'use client';

import { formatPlanDate, planExpiryPhrase, queryKeys, type ID, type TicketViewer } from '@helpdesk/api';
import { connectAgentSocket, type AgentSocket } from '@helpdesk/api/socket';
import { useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import { useToast } from '@helpdesk/ui';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { API_URL } from './api';
import { useAuth } from './auth';
import { clientUpdateHref, onboardingRequestHref } from './nav';

interface RealtimeValue {
  connected: boolean;
  viewers: Record<ID, TicketViewer[]>;
  joinTicket: (ticketId: ID) => void;
  leaveTicket: (ticketId: ID) => void;
  setTyping: (ticketId: ID, typing: boolean) => void;
}

const RealtimeContext = createContext<RealtimeValue | null>(null);

/**
 * One Socket.IO connection per signed-in tab. Server events invalidate the matching TanStack Query keys,
 * so screens refresh themselves; presence (viewers/typing) is kept here.
 */
export function RealtimeProvider({ children }: { children: ReactNode }) {
  const { token, me } = useAuth();
  const queryClient = useQueryClient();
  const toast = useToast();
  const router = useRouter();
  const socketRef = useRef<AgentSocket | null>(null);
  const joined = useRef(new Set<ID>());
  const [connected, setConnected] = useState(false);
  const [viewers, setViewers] = useState<Record<ID, TicketViewer[]>>({});
  const meId = me?.id;

  useEffect(() => {
    if (!token) return;
    const socket = connectAgentSocket(API_URL, token);
    socketRef.current = socket;
    const invalidate = (queryKey: readonly unknown[]) => void queryClient.invalidateQueries({ queryKey });
    // Dashboard figures change with every ticket event; refresh at most once every 5 s
    let dashboardTimer: number | null = null;
    let dashboardLast = 0;
    const refreshDashboard = () => {
      if (dashboardTimer !== null) return;
      const wait = Math.max(0, dashboardLast + 5000 - Date.now());
      dashboardTimer = window.setTimeout(() => {
        dashboardTimer = null;
        dashboardLast = Date.now();
        invalidate(queryKeys.dashboard.all);
      }, wait);
    };

    socket.on('connect', () => {
      setConnected(true);
      // Re-announce open tickets after a reconnect
      joined.current.forEach((id) => socket.emit('presence:join', id));
    });
    socket.on('disconnect', () => setConnected(false));

    socket.on('ticket:created', () => {
      invalidate(queryKeys.tickets.lists());
      refreshDashboard();
    });
    socket.on('ticket:updated', (t) => {
      invalidate(queryKeys.tickets.lists());
      refreshDashboard();
      invalidate(queryKeys.tickets.detail(t.id));
    });
    socket.on('ticket:assigned', ({ ticket, agentId }) => {
      invalidate(queryKeys.tickets.lists());
      refreshDashboard();
      invalidate(queryKeys.tickets.detail(ticket.id));
      if (agentId && agentId === meId) toast.info(`${ticket.displayId} was assigned to you: ${ticket.subject}`);
    });
    socket.on('conversation:created', (item) => invalidate(queryKeys.tickets.conversation(item.ticketId)));
    socket.on('activity:created', (event) => invalidate(queryKeys.tickets.activity(event.ticketId)));
    socket.on('timer:updated', (state) => {
      queryClient.setQueryData(queryKeys.timer, state);
      if (state.running) invalidate(queryKeys.tickets.time(state.running.ticketId));
      invalidate(['tickets', 'detail']);
    });
    socket.on('agent:updated', (agent) => {
      invalidate(queryKeys.agents);
      refreshDashboard();
      if (agent.id === meId) invalidate(queryKeys.me);
    });
    socket.on('config:changed', (what) => {
      if (what === 'fields') invalidate(queryKeys.fields.all);
      if (what === 'views') invalidate(queryKeys.views);
      if (what === 'canned') invalidate(queryKeys.canned);
      if (what === 'agents') {
        invalidate(queryKeys.agents);
        invalidate(queryKeys.groups);
        invalidate(queryKeys.roles);
        invalidate(queryKeys.me);
      }
      if (what === 'clients') {
        invalidate(queryKeys.companies.all);
        invalidate(queryKeys.contacts.all);
      }
      if (what === 'plans') {
        invalidate(queryKeys.slaPolicies);
        invalidate(queryKeys.plans);
        invalidate(queryKeys.companies.all);
      }
    });
    socket.on('notification:created', (n) => {
      invalidate(queryKeys.notifications.all);
      if (n.kind === 'onboarding_submitted') {
        toast.info(`${n.submission.companyName} sent their onboarding details (${n.submission.reference})`, {
          action: { label: 'Review', onClick: () => router.push(onboardingRequestHref(n.submission.id)) },
        });
      } else if (n.kind === 'plan_expiry') {
        const message = `${n.company.name}: plan ${planExpiryPhrase(n.daysLeft).toLowerCase()} (${formatPlanDate(n.expiresOn)})`;
        const action = { label: 'Open company', onClick: () => router.push(`/companies/${n.company.id}`) };
        if (n.stage === 'expired' || n.stage === 'd1') toast.error(message, { action });
        else toast.info(message, { action });
      } else if (n.kind === 'client_update_submitted') {
        toast.info(`${n.request.companyName} sent changes to their details (${n.request.reference})`, {
          action: { label: 'Review', onClick: () => router.push(clientUpdateHref(n.request.id)) },
        });
      } else {
        toast.info(`${n.ticket.displayId} is unassigned in ${n.group.name}: ${n.reason.toLowerCase()}`, {
          action: { label: 'Open', onClick: () => router.push(`/tickets/${n.ticket.id}`) },
        });
      }
    });
    socket.on('onboarding:changed', () => invalidate(queryKeys.onboarding.all));
    socket.on('client-updates:changed', () => invalidate(queryKeys.clientUpdates.all));
    socket.on('notification:updated', () => invalidate(queryKeys.notifications.all));
    socket.on('presence:update', ({ ticketId, viewers: list }) => setViewers((prev) => ({ ...prev, [ticketId]: list })));

    return () => {
      if (dashboardTimer !== null) window.clearTimeout(dashboardTimer);
      socket.removeAllListeners();
      socket.disconnect();
      socketRef.current = null;
      setConnected(false);
    };
  }, [token, meId, queryClient, toast, router]);

  const joinTicket = useCallback((ticketId: ID) => {
    joined.current.add(ticketId);
    socketRef.current?.emit('presence:join', ticketId);
  }, []);
  const leaveTicket = useCallback((ticketId: ID) => {
    joined.current.delete(ticketId);
    socketRef.current?.emit('presence:leave', ticketId);
  }, []);
  const setTyping = useCallback((ticketId: ID, typing: boolean) => {
    socketRef.current?.emit('presence:typing', { ticketId, typing });
  }, []);

  const value = useMemo(() => ({ connected, viewers, joinTicket, leaveTicket, setTyping }), [connected, viewers, joinTicket, leaveTicket, setTyping]);
  return <RealtimeContext.Provider value={value}>{children}</RealtimeContext.Provider>;
}

export function useRealtime(): RealtimeValue {
  const ctx = useContext(RealtimeContext);
  if (!ctx) throw new Error('useRealtime must be used inside <RealtimeProvider>');
  return ctx;
}

/**
 * Joins a ticket's presence room while mounted. Returns the other agents viewing it
 * and a typing reporter that stops automatically after a pause.
 */
export function useTicketPresence(ticketId: ID) {
  const { viewers, joinTicket, leaveTicket, setTyping, connected } = useRealtime();
  const { me } = useAuth();
  const typingTimer = useRef<number | null>(null);
  const isTyping = useRef(false);

  useEffect(() => {
    if (!connected) return;
    joinTicket(ticketId);
    return () => leaveTicket(ticketId);
  }, [ticketId, connected, joinTicket, leaveTicket]);

  const stop = useCallback(() => {
    if (typingTimer.current) window.clearTimeout(typingTimer.current);
    if (isTyping.current) {
      isTyping.current = false;
      setTyping(ticketId, false);
    }
  }, [setTyping, ticketId]);

  useEffect(() => stop, [stop]);

  const reportTyping = useCallback(() => {
    if (!isTyping.current) {
      isTyping.current = true;
      setTyping(ticketId, true);
    }
    if (typingTimer.current) window.clearTimeout(typingTimer.current);
    typingTimer.current = window.setTimeout(stop, 3000);
  }, [setTyping, stop, ticketId]);

  const others = (viewers[ticketId] ?? []).filter((v) => v.agent.id !== me?.id);
  return { others, reportTyping, stopTyping: stop };
}
