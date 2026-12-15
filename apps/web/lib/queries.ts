'use client';

/**
 * Read hooks for every API resource. Components never call fetch directly: they use these hooks
 * (reads) or `useApiMutation` (writes), so caching and invalidation stay consistent.
 * Real-time events (lib/realtime.tsx) invalidate the same query keys.
 */
import {
  ApiError,
  queryKeys,
  type PerformanceQuery,
  type ClientUpdateRequestStatus,
  type CompanyStatus,
  type DashboardQuery,
  type ID,
  type OnboardingSubmissionStatus,
  type TicketListQuery,
} from '@helpdesk/api';
import { keepPreviousData, useMutation, useQuery, useQueryClient, type QueryKey } from '@tanstack/react-query';
import { useToast } from '@helpdesk/ui';
import { api } from './api';
import { useAuth } from './auth';
import { errorMessage } from './errors';

/** Queries only run with a session (avoids 401 storms during sign-out). */
function useSignedIn() {
  return Boolean(useAuth().token);
}

const LONG = 5 * 60_000;

export function useConfig() {
  return useQuery({ queryKey: queryKeys.config, queryFn: api.config, staleTime: Infinity, enabled: useSignedIn() });
}

export function useStatuses() {
  return useQuery({ queryKey: queryKeys.fields.statuses, queryFn: api.fields.statuses, staleTime: LONG, enabled: useSignedIn() });
}

export function useCategories() {
  return useQuery({ queryKey: queryKeys.fields.categories, queryFn: api.fields.categories, staleTime: LONG, enabled: useSignedIn() });
}

export function useTags() {
  return useQuery({ queryKey: queryKeys.fields.tags, queryFn: api.fields.tags, staleTime: LONG, enabled: useSignedIn() });
}

export function useAgents() {
  return useQuery({ queryKey: queryKeys.agents, queryFn: api.agents.list, staleTime: 60_000, enabled: useSignedIn() });
}

export function useGroups() {
  return useQuery({ queryKey: queryKeys.groups, queryFn: api.groups.list, staleTime: LONG, enabled: useSignedIn() });
}

export function useRoles() {
  return useQuery({ queryKey: queryKeys.roles, queryFn: api.roles.list, staleTime: LONG, enabled: useSignedIn() });
}

export function useRouting(enabled = true) {
  return useQuery({ queryKey: queryKeys.routing, queryFn: api.routing.list, enabled: useSignedIn() && enabled });
}

export function useViews() {
  return useQuery({ queryKey: queryKeys.views, queryFn: api.views.list, staleTime: LONG, enabled: useSignedIn() });
}

export function useCanned() {
  return useQuery({ queryKey: queryKeys.canned, queryFn: api.canned.list, staleTime: LONG, enabled: useSignedIn() });
}

export function useSlaPolicies() {
  return useQuery({ queryKey: queryKeys.slaPolicies, queryFn: api.slaPolicies.list, staleTime: LONG, enabled: useSignedIn() });
}

export function useGsChatIntegration() {
  return useQuery({ queryKey: queryKeys.gschatIntegration, queryFn: api.integrations.gschat, enabled: useSignedIn() });
}

export function usePlans() {
  return useQuery({ queryKey: queryKeys.plans, queryFn: api.plans.list, staleTime: LONG, enabled: useSignedIn() });
}

export function useCompanies(query: { q?: string; vipOnly?: boolean; planId?: string; status?: CompanyStatus } = {}) {
  return useQuery({
    queryKey: queryKeys.companies.list(query),
    queryFn: () => api.companies.list(query),
    placeholderData: keepPreviousData,
    enabled: useSignedIn(),
  });
}

export function useCompany(id: ID | null) {
  return useQuery({ queryKey: queryKeys.companies.detail(id ?? ''), queryFn: () => api.companies.get(id!), enabled: useSignedIn() && !!id });
}

export function useContacts(query: { q?: string; companyId?: ID; vipOnly?: boolean } = {}, enabled = true) {
  return useQuery({
    queryKey: queryKeys.contacts.list(query),
    queryFn: () => api.contacts.list(query),
    placeholderData: keepPreviousData,
    enabled: useSignedIn() && enabled,
  });
}

export function useContact(id: ID | null) {
  return useQuery({ queryKey: queryKeys.contacts.detail(id ?? ''), queryFn: () => api.contacts.get(id!), enabled: useSignedIn() && !!id });
}

/**
 * Dashboard summary. Socket events refresh it (throttled in lib/realtime.tsx); a slow poll also catches
 * SLA states that change with time alone (on track → at risk → overdue).
 */
export function useDashboard(query: DashboardQuery) {
  return useQuery({
    queryKey: queryKeys.dashboard.summary(query),
    queryFn: () => api.dashboard(query),
    placeholderData: keepPreviousData,
    refetchInterval: 60_000,
    enabled: useSignedIn(),
  });
}

/** Agents' figures for a range; refreshes every 15 s while the viewer can see who is working now */
export function usePerformanceOverview(query: PerformanceQuery, enabled = true, live = false) {
  return useQuery({
    queryKey: queryKeys.performance.overview(query),
    queryFn: () => api.performance.overview(query),
    placeholderData: keepPreviousData,
    refetchInterval: live ? 15_000 : 60_000,
    enabled: useSignedIn() && enabled,
  });
}

export function usePerformanceAgent(id: ID | null, query: PerformanceQuery, live = false) {
  return useQuery({
    queryKey: queryKeys.performance.agent(id ?? '', query),
    queryFn: () => api.performance.agent(id!, query),
    placeholderData: keepPreviousData,
    refetchInterval: live ? 15_000 : 60_000,
    enabled: useSignedIn() && !!id,
    retry: (count, error) => !(error instanceof ApiError && error.status === 404) && count < 2,
  });
}

export function useTicketList(query: TicketListQuery, enabled = true) {
  return useQuery({
    queryKey: queryKeys.tickets.list(query),
    queryFn: () => api.tickets.list(query),
    placeholderData: keepPreviousData,
    enabled: useSignedIn() && enabled,
  });
}

export function useTicket(id: ID) {
  return useQuery({ queryKey: queryKeys.tickets.detail(id), queryFn: () => api.tickets.get(id), enabled: useSignedIn() });
}

export function useConversation(id: ID) {
  return useQuery({ queryKey: queryKeys.tickets.conversation(id), queryFn: () => api.tickets.conversation(id), enabled: useSignedIn() });
}

export function useActivity(id: ID, enabled = true) {
  return useQuery({ queryKey: queryKeys.tickets.activity(id), queryFn: () => api.tickets.activity(id), enabled: useSignedIn() && enabled });
}

export function useTicketChildren(id: ID, enabled = true) {
  return useQuery({ queryKey: queryKeys.tickets.children(id), queryFn: () => api.tickets.children(id), enabled: useSignedIn() && enabled });
}

export function useTicketTime(id: ID) {
  return useQuery({ queryKey: queryKeys.tickets.time(id), queryFn: () => api.tickets.time(id), enabled: useSignedIn() });
}

/** The signed-in agent's notifications (newest first) and how many still need attention. */
export function useOnboardingLinks() {
  return useQuery({ queryKey: queryKeys.onboarding.links, queryFn: api.onboarding.links, enabled: useSignedIn() });
}

export function useOnboardingSubmissions(query: { status?: OnboardingSubmissionStatus } = {}) {
  return useQuery({
    queryKey: queryKeys.onboarding.submissions(query),
    queryFn: () => api.onboarding.submissions(query),
    placeholderData: keepPreviousData,
    enabled: useSignedIn(),
  });
}

export function useOnboardingSubmission(id: ID | null) {
  return useQuery({ queryKey: queryKeys.onboarding.submission(id ?? ''), queryFn: () => api.onboarding.submission(id!), enabled: useSignedIn() && !!id });
}

/** Requests waiting for review, for the badge on the Onboarding tab. Pass false for agents who can't review. */
export function useOnboardingPendingCount(enabled: boolean) {
  const query = useQuery({
    queryKey: queryKeys.onboarding.submissions({ status: 'pending' }),
    queryFn: () => api.onboarding.submissions({ status: 'pending' }),
    staleTime: 60_000,
    enabled: useSignedIn() && enabled,
  });
  return enabled ? (query.data?.pendingCount ?? 0) : 0;
}

export function useClientUpdateLinks(query: { companyId?: ID } = {}) {
  return useQuery({ queryKey: queryKeys.clientUpdates.links(query), queryFn: () => api.clientUpdates.links(query), enabled: useSignedIn() });
}

export function useClientUpdateRequests(query: { status?: ClientUpdateRequestStatus; companyId?: ID } = {}, enabled = true) {
  return useQuery({
    queryKey: queryKeys.clientUpdates.requests(query),
    queryFn: () => api.clientUpdates.requests(query),
    placeholderData: keepPreviousData,
    enabled: useSignedIn() && enabled,
  });
}

export function useClientUpdateRequest(id: ID | null) {
  return useQuery({ queryKey: queryKeys.clientUpdates.request(id ?? ''), queryFn: () => api.clientUpdates.request(id!), enabled: useSignedIn() && !!id });
}

/** Client changes waiting for review, for the badge on the Client updates tab */
export function useClientUpdatePendingCount(enabled: boolean) {
  const query = useQuery({
    queryKey: queryKeys.clientUpdates.requests({ status: 'pending' }),
    queryFn: () => api.clientUpdates.requests({ status: 'pending' }),
    staleTime: 60_000,
    enabled: useSignedIn() && enabled,
  });
  return enabled ? (query.data?.pendingCount ?? 0) : 0;
}

export function useNotifications() {
  return useQuery({ queryKey: queryKeys.notifications.list({}), queryFn: () => api.notifications.list(), staleTime: 30_000, enabled: useSignedIn() });
}

export function useTimer() {
  return useQuery({ queryKey: queryKeys.timer, queryFn: api.me.timer, enabled: useSignedIn() });
}

/**
 * Write helper: runs an API call, invalidates the given keys, toasts success or the API's error message.
 * Forms that show field errors pass `toastErrors: false` and read `error` themselves.
 */
export function useApiMutation<TInput, TResult>(
  fn: (input: TInput) => Promise<TResult>,
  options: {
    invalidate?: QueryKey[];
    success?: string | ((result: TResult, input: TInput) => string);
    toastErrors?: boolean;
    onSuccess?: (result: TResult, input: TInput) => void;
  } = {},
) {
  const queryClient = useQueryClient();
  const toast = useToast();
  return useMutation({
    mutationFn: fn,
    onSuccess: async (result, input) => {
      await Promise.all((options.invalidate ?? []).map((queryKey) => queryClient.invalidateQueries({ queryKey })));
      if (options.success) toast.success(typeof options.success === 'function' ? options.success(result, input) : options.success);
      options.onSuccess?.(result, input);
    },
    onError: (error) => {
      if (options.toastErrors !== false) toast.error(errorMessage(error));
    },
  });
}
