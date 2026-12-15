import type { DashboardQuery } from './dashboard';
import type { ID, TicketListQuery } from './types';

/** TanStack Query keys, shared so web and mobile cache and invalidate the same way. */
export const queryKeys = {
  config: ['config'] as const,
  me: ['me'] as const,
  timer: ['me', 'timer'] as const,
  agents: ['agents'] as const,
  roles: ['roles'] as const,
  groups: ['groups'] as const,
  routing: ['routing'] as const,
  views: ['views'] as const,
  canned: ['canned'] as const,
  slaPolicies: ['sla-policies'] as const,
  plans: ['plans'] as const,
  gschatIntegration: ['integrations', 'gschat'] as const,
  notifications: {
    all: ['notifications'] as const,
    list: (query: { unread?: boolean }) => ['notifications', query] as const,
  },
  dashboard: {
    all: ['dashboard'] as const,
    summary: (query: DashboardQuery) => ['dashboard', query] as const,
  },
  fields: {
    all: ['fields'] as const,
    statuses: ['fields', 'statuses'] as const,
    categories: ['fields', 'categories'] as const,
    tags: ['fields', 'tags'] as const,
  },
  companies: {
    all: ['companies'] as const,
    list: (q: object) => ['companies', 'list', q] as const,
    detail: (id: ID) => ['companies', 'detail', id] as const,
  },
  onboarding: {
    all: ['onboarding'] as const,
    links: ['onboarding', 'links'] as const,
    submissions: (query: { status?: string }) => ['onboarding', 'submissions', query] as const,
    submission: (id: ID) => ['onboarding', 'submission', id] as const,
  },
  contacts: {
    all: ['contacts'] as const,
    list: (q: object) => ['contacts', 'list', q] as const,
    detail: (id: ID) => ['contacts', 'detail', id] as const,
  },
  tickets: {
    all: ['tickets'] as const,
    lists: () => ['tickets', 'list'] as const,
    list: (query: TicketListQuery) => ['tickets', 'list', query] as const,
    detail: (id: ID) => ['tickets', 'detail', id] as const,
    conversation: (id: ID) => ['tickets', 'detail', id, 'conversation'] as const,
    activity: (id: ID) => ['tickets', 'detail', id, 'activity'] as const,
    time: (id: ID) => ['tickets', 'detail', id, 'time'] as const,
    children: (id: ID) => ['tickets', 'detail', id, 'children'] as const,
  },
};
