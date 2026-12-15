import type {
  AgentInput,
  AvailabilityInput,
  BulkUpdateInput,
  CannedResponseInput,
  CategoryInput,
  CompanyInput,
  CompanyActiveInput,
  DeleteCompanyInput,
  ContactInput,
  ConversationInput,
  CreateChildrenInput,
  CreateTicketInput,
  ExportInput,
  GroupInput,
  LinkChildInput,
  LoginInput,
  ManualTimeInput,
  MergeInput,
  ClientUpdateApproveInput,
  ClientUpdateLinkInput,
  ClientUpdateSubmissionInput,
  OnboardingApproveInput,
  OnboardingLinkInput,
  OnboardingRejectInput,
  OnboardingSubmissionInput,
  ProfileInput,
  RoleInput,
  RoutingRuleInput,
  SavedViewInput,
  StatusInput,
  TagInput,
  UpdateTicketInput,
} from './schemas';
import type { CreateSignatureInput, SavedSignature, UpdateSignatureInput } from './signature';
import type { PlanInput, ServicePlan, SlaPolicy, SlaPolicyInput } from './plans';
import type { DashboardQuery, DashboardSummary } from './dashboard';
import type { PerformanceDetail, PerformanceExportInput, PerformanceLive, PerformanceOverview, PerformanceQuery } from './performance';
import type { CompanyStatus } from './companies';
import type {
  Attachment,
  ActivityEvent,
  Agent,
  ApiErrorBody,
  CannedResponse,
  Category,
  Company,
  Contact,
  ConversationItem,
  DemoAccount,
  Group,
  HelpdeskConfig,
  ID,
  Me,
  NotificationList,
  AppNotification,
  ClientUpdateLink,
  ClientUpdateLinkCreated,
  ClientUpdateRequest,
  ClientUpdateRequestList,
  ClientUpdateRequestStatus,
  PublicClientUpdateLink,
  OnboardingLink,
  OnboardingLinkCreated,
  OnboardingSubmission,
  OnboardingSubmissionList,
  OnboardingSubmissionStatus,
  PublicOnboardingLink,
  PublicOnboardingReceipt,
  Page,
  Role,
  RoutingRule,
  SavedView,
  Session,
  Tag,
  Ticket,
  TicketListQuery,
  TicketStatusDef,
  TicketSummary,
  TicketTime,
  TimeEntry,
  TimerState,
  GsChatIntegrationStatus,
} from './types';

export class ApiError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
    /** Field-level validation messages */
    public readonly fields: Record<string, string> = {},
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

type QueryValue = string | number | boolean | readonly string[] | undefined | null;

export interface HttpOptions {
  /** API origin, e.g. "http://localhost:4000". "/api/v1" is added here. */
  baseUrl: string;
  getToken?: () => string | null | undefined;
  /** Called on 401 so the app can sign the user out */
  onUnauthorized?: () => void;
  fetch?: typeof fetch;
}

function toSearchParams(query: Record<string, QueryValue>) {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (value === undefined || value === null || value === '') continue;
    if (Array.isArray(value)) {
      if (value.length) params.set(key, value.join(','));
    } else {
      params.set(key, String(value));
    }
  }
  return params;
}

function createHttp({ baseUrl, getToken, onUnauthorized, fetch: fetchImpl }: HttpOptions) {
  const root = `${baseUrl.replace(/\/$/, '')}/api/v1`;

  async function send(method: string, path: string, options: { query?: object; body?: unknown; raw?: { data: Blob; headers: Record<string, string> } } = {}) {
    const qs = options.query ? toSearchParams(options.query as Record<string, QueryValue>).toString() : '';
    const headers: Record<string, string> = { Accept: 'application/json', ...options.raw?.headers };
    if (options.body !== undefined) headers['Content-Type'] = 'application/json';
    const token = getToken?.();
    if (token) headers.Authorization = `Bearer ${token}`;

    let res: Response;
    try {
      res = await (fetchImpl ?? fetch)(`${root}${path}${qs ? `?${qs}` : ''}`, {
        method,
        headers,
        body: options.raw ? options.raw.data : options.body === undefined ? undefined : JSON.stringify(options.body),
      });
    } catch {
      throw new ApiError(0, 'network_error', 'Cannot reach the server. Check your connection and try again.');
    }

    if (!res.ok) {
      const err = ((await res.json().catch(() => null)) ?? {}) as Partial<ApiErrorBody>;
      if (res.status === 401) onUnauthorized?.();
      throw new ApiError(res.status, err.code ?? 'http_error', err.message ?? `Request failed (${res.status})`, err.fields);
    }
    return res;
  }

  async function request<T>(method: string, path: string, options?: { query?: object; body?: unknown }): Promise<T> {
    const res = await send(method, path, options);
    if (res.status === 204) return undefined as T;
    return (await res.json()) as T;
  }

  async function download(path: string, body: unknown): Promise<{ blob: Blob; fileName: string }> {
    const res = await send('POST', path, { body });
    const disposition = res.headers.get('Content-Disposition') ?? '';
    const fileName = /filename="?([^";]+)"?/.exec(disposition)?.[1] ?? 'export';
    return { blob: await res.blob(), fileName };
  }

  /**
   * Upload one file as the raw request body. The real type travels in X-File-Type so a JSON
   * or text file is never parsed by the server's body parsers.
   */
  async function upload<T>(path: string, file: Blob, name: string): Promise<T> {
    const res = await send('POST', path, {
      raw: {
        data: file,
        headers: {
          'Content-Type': 'application/octet-stream',
          'X-File-Name': encodeURIComponent(name),
          'X-File-Type': file.type || 'application/octet-stream',
        },
      },
    });
    return (await res.json()) as T;
  }

  return { request, download, upload };
}

/** REST client for agents (web dashboard and mobile app). */
export function createApiClient(options: HttpOptions) {
  const { request, download, upload } = createHttp(options);

  return {
    auth: {
      demoAccounts: () => request<DemoAccount[]>('GET', '/auth/demo-accounts'),
      login: (input: LoginInput) => request<Session>('POST', '/auth/login', { body: input }),
      /** Mock of the Microsoft 365 SSO round trip */
      microsoft: (email: string) => request<Session>('POST', '/auth/microsoft', { body: { email } }),
      logout: () => request<void>('POST', '/auth/logout'),
    },

    config: () => request<HelpdeskConfig>('GET', '/config'),

    /** Aggregated figures for the dashboard (counts, trends, SLA health, team load) */
    dashboard: (query: DashboardQuery) => request<DashboardSummary>('GET', '/dashboard', { query }),
    /** Agents' work for a range. Each agent sees only the agents their privileges allow; the server enforces it. */
    performance: {
      overview: (query: PerformanceQuery) => request<PerformanceOverview>('GET', '/performance', { query }),
      agent: (id: ID, query: PerformanceQuery) => request<PerformanceDetail>('GET', `/performance/agents/${id}`, { query }),
      /** Needs "See who is working now" */
      live: () => request<PerformanceLive>('GET', '/performance/live'),
      /** Needs "Export performance"; covers only agents the caller can view */
      export: (input: PerformanceExportInput) => download('/performance/export', input),
    },

    files: {
      /** Upload an attachment or signature image; send the returned id with the message or profile. */
      upload: (file: Blob, name: string) => upload<Attachment>('/files', file, name),
    },

    me: {
      get: () => request<Me>('GET', '/me'),
      update: (input: ProfileInput) => request<Me>('PATCH', '/me', { body: input }),
      setAvailability: (input: AvailabilityInput) => request<Me>('PATCH', '/me/availability', { body: input }),
      signatures: {
        list: () => request<SavedSignature[]>('GET', '/me/signatures'),
        create: (input: CreateSignatureInput) => request<SavedSignature>('POST', '/me/signatures', { body: input }),
        update: (id: ID, input: UpdateSignatureInput) => request<SavedSignature>('PATCH', `/me/signatures/${id}`, { body: input }),
        duplicate: (id: ID) => request<SavedSignature>('POST', `/me/signatures/${id}/duplicate`),
        remove: (id: ID) => request<void>('DELETE', `/me/signatures/${id}`),
      },
      timer: () => request<TimerState>('GET', '/me/timer'),
      pauseTimer: () => request<TimerState>('POST', '/me/timer/pause'),
    },

    tickets: {
      list: (query: TicketListQuery) => request<Page<TicketSummary>>('GET', '/tickets', { query }),
      get: (id: ID) => request<Ticket>('GET', `/tickets/${id}`),
      create: (input: CreateTicketInput) => request<Ticket>('POST', '/tickets', { body: input }),
      update: (id: ID, input: UpdateTicketInput) => request<Ticket>('PATCH', `/tickets/${id}`, { body: input }),
      bulkUpdate: (input: BulkUpdateInput) => request<{ updated: number }>('POST', '/tickets/bulk', { body: input }),
      merge: (input: MergeInput) => request<Ticket>('POST', '/tickets/merge', { body: input }),
      children: (id: ID) => request<TicketSummary[]>('GET', `/tickets/${id}/children`),
      createChildren: (id: ID, input: CreateChildrenInput) => request<TicketSummary[]>('POST', `/tickets/${id}/children`, { body: input }),
      linkChild: (id: ID, input: LinkChildInput) => request<TicketSummary>('POST', `/tickets/${id}/children/link`, { body: input }),
      unlinkChild: (id: ID, childId: ID) => request<TicketSummary>('DELETE', `/tickets/${id}/children/${childId}`),
      export: (input: ExportInput) => download('/tickets/export', input),
      /** Tells the backend the agent opened the ticket (it may auto-start the timer) */
      opened: (id: ID) => request<TimerState>('POST', `/tickets/${id}/opened`),
      conversation: (id: ID) => request<ConversationItem[]>('GET', `/tickets/${id}/conversation`),
      addConversation: (id: ID, input: ConversationInput) => request<ConversationItem>('POST', `/tickets/${id}/conversation`, { body: input }),
      activity: (id: ID) => request<ActivityEvent[]>('GET', `/tickets/${id}/activity`),
      time: (id: ID) => request<TicketTime>('GET', `/tickets/${id}/time`),
      addTime: (id: ID, input: ManualTimeInput) => request<TimeEntry>('POST', `/tickets/${id}/time`, { body: input }),
      startTimer: (id: ID) => request<TimerState>('POST', `/tickets/${id}/timer`),
      /** Runs a macro's actions on the ticket. The reply text is not sent: the composer inserts it for review. */
      applyMacro: (id: ID, cannedId: ID) => request<Ticket>('POST', `/tickets/${id}/macros/${cannedId}/apply`),
    },

    notifications: {
      list: (query: { unread?: boolean } = {}) => request<NotificationList>('GET', '/notifications', { query: { unread: query.unread ? 1 : undefined } }),
      read: (id: ID) => request<AppNotification>('POST', `/notifications/${id}/read`),
      readAll: () => request<NotificationList>('POST', '/notifications/read-all'),
    },

    views: {
      list: () => request<SavedView[]>('GET', '/views'),
      create: (input: SavedViewInput) => request<SavedView>('POST', '/views', { body: input }),
      update: (id: ID, input: SavedViewInput) => request<SavedView>('PUT', `/views/${id}`, { body: input }),
      remove: (id: ID) => request<void>('DELETE', `/views/${id}`),
    },

    companies: {
      list: (query: { q?: string; vipOnly?: boolean; planId?: string; status?: CompanyStatus } = {}) => request<Company[]>('GET', '/companies', { query }),
      get: (id: ID) => request<Company>('GET', `/companies/${id}`),
      create: (input: CompanyInput) => request<Company>('POST', '/companies', { body: input }),
      update: (id: ID, input: CompanyInput) => request<Company>('PUT', `/companies/${id}`, { body: input }),
      setActive: (id: ID, input: CompanyActiveInput) => request<Company>('POST', `/companies/${id}/active`, { body: input }),
      remove: (id: ID, input: DeleteCompanyInput) =>
        request<{ contactsUnlinked: number; ticketsKept: number; cannedRemoved: number }>('DELETE', `/companies/${id}`, { body: input }),
    },

    /** Client onboarding: single-use links to the public form, and the requests clients submit */
    onboarding: {
      links: () => request<OnboardingLink[]>('GET', '/onboarding/links'),
      createLink: (input: OnboardingLinkInput) => request<OnboardingLinkCreated>('POST', '/onboarding/links', { body: input }),
      revokeLink: (id: ID) => request<OnboardingLink>('POST', `/onboarding/links/${id}/revoke`),
      /** Issues a new token (the old one stops working) and restarts the expiry */
      regenerateLink: (id: ID) => request<OnboardingLinkCreated>('POST', `/onboarding/links/${id}/regenerate`),
      submissions: (query: { status?: OnboardingSubmissionStatus } = {}) => request<OnboardingSubmissionList>('GET', '/onboarding/submissions', { query }),
      submission: (id: ID) => request<OnboardingSubmission>('GET', `/onboarding/submissions/${id}`),
      approve: (id: ID, input: OnboardingApproveInput) => request<OnboardingSubmission>('POST', `/onboarding/submissions/${id}/approve`, { body: input }),
      reject: (id: ID, input: OnboardingRejectInput) => request<OnboardingSubmission>('POST', `/onboarding/submissions/${id}/reject`, { body: input }),
    },
    /** Client details updates: links that show an existing client their details to correct, and the changes they send */
    clientUpdates: {
      links: (query: { companyId?: ID } = {}) => request<ClientUpdateLink[]>('GET', '/client-updates/links', { query }),
      createLink: (input: ClientUpdateLinkInput) => request<ClientUpdateLinkCreated>('POST', '/client-updates/links', { body: input }),
      revokeLink: (id: ID) => request<ClientUpdateLink>('POST', `/client-updates/links/${id}/revoke`),
      /** A new URL for an unused link: the old one stops working and the expiry starts again */
      regenerateLink: (id: ID) => request<ClientUpdateLinkCreated>('POST', `/client-updates/links/${id}/regenerate`),
      requests: (query: { status?: ClientUpdateRequestStatus; companyId?: ID } = {}) =>
        request<ClientUpdateRequestList>('GET', '/client-updates/requests', { query }),
      request: (id: ID) => request<ClientUpdateRequest>('GET', `/client-updates/requests/${id}`),
      approve: (id: ID, input: ClientUpdateApproveInput) => request<ClientUpdateRequest>('POST', `/client-updates/requests/${id}/approve`, { body: input }),
      reject: (id: ID, input: OnboardingRejectInput) => request<ClientUpdateRequest>('POST', `/client-updates/requests/${id}/reject`, { body: input }),
    },

    integrations: {
      gschat: () => request<GsChatIntegrationStatus>('GET', '/integrations/gschat'),
    },

    contacts: {
      list: (query: { q?: string; companyId?: ID; vipOnly?: boolean } = {}) => request<Contact[]>('GET', '/contacts', { query }),
      get: (id: ID) => request<Contact>('GET', `/contacts/${id}`),
      create: (input: ContactInput) => request<Contact>('POST', '/contacts', { body: input }),
      update: (id: ID, input: ContactInput) => request<Contact>('PUT', `/contacts/${id}`, { body: input }),
    },

    canned: {
      list: () => request<CannedResponse[]>('GET', '/canned-responses'),
      create: (input: CannedResponseInput) => request<CannedResponse>('POST', '/canned-responses', { body: input }),
      update: (id: ID, input: CannedResponseInput) => request<CannedResponse>('PUT', `/canned-responses/${id}`, { body: input }),
      remove: (id: ID) => request<void>('DELETE', `/canned-responses/${id}`),
    },

    fields: {
      statuses: () => request<TicketStatusDef[]>('GET', '/statuses'),
      createStatus: (input: StatusInput) => request<TicketStatusDef>('POST', '/statuses', { body: input }),
      updateStatus: (id: ID, input: StatusInput) => request<TicketStatusDef>('PUT', `/statuses/${id}`, { body: input }),
      removeStatus: (id: ID) => request<void>('DELETE', `/statuses/${id}`),
      categories: () => request<Category[]>('GET', '/categories'),
      createCategory: (input: CategoryInput) => request<Category>('POST', '/categories', { body: input }),
      updateCategory: (id: ID, input: CategoryInput) => request<Category>('PUT', `/categories/${id}`, { body: input }),
      removeCategory: (id: ID) => request<void>('DELETE', `/categories/${id}`),
      tags: () => request<Tag[]>('GET', '/tags'),
      createTag: (input: TagInput) => request<Tag>('POST', '/tags', { body: input }),
      updateTag: (id: ID, input: TagInput) => request<Tag>('PUT', `/tags/${id}`, { body: input }),
      removeTag: (id: ID) => request<void>('DELETE', `/tags/${id}`),
    },

    agents: {
      list: () => request<Agent[]>('GET', '/agents'),
      create: (input: AgentInput) => request<Agent>('POST', '/agents', { body: input }),
      update: (id: ID, input: AgentInput) => request<Agent>('PUT', `/agents/${id}`, { body: input }),
      /** Admins set another agent's availability, e.g. on leave */
      setAvailability: (id: ID, input: AvailabilityInput) => request<Agent>('PATCH', `/agents/${id}/availability`, { body: input }),
    },

    roles: {
      list: () => request<Role[]>('GET', '/roles'),
      create: (input: RoleInput) => request<Role>('POST', '/roles', { body: input }),
      update: (id: ID, input: RoleInput) => request<Role>('PUT', `/roles/${id}`, { body: input }),
      remove: (id: ID) => request<void>('DELETE', `/roles/${id}`),
    },

    slaPolicies: {
      list: () => request<SlaPolicy[]>('GET', '/sla-policies'),
      create: (input: SlaPolicyInput) => request<SlaPolicy>('POST', '/sla-policies', { body: input }),
      update: (id: ID, input: SlaPolicyInput) => request<SlaPolicy>('PUT', `/sla-policies/${id}`, { body: input }),
      remove: (id: ID) => request<void>('DELETE', `/sla-policies/${id}`),
    },

    plans: {
      list: () => request<ServicePlan[]>('GET', '/plans'),
      create: (input: PlanInput) => request<ServicePlan>('POST', '/plans', { body: input }),
      update: (id: ID, input: PlanInput) => request<ServicePlan>('PUT', `/plans/${id}`, { body: input }),
      duplicate: (id: ID) => request<ServicePlan>('POST', `/plans/${id}/duplicate`),
      remove: (id: ID) => request<void>('DELETE', `/plans/${id}`),
      /** Saves the display order of all plans */
      reorder: (ids: ID[]) => request<ServicePlan[]>('PUT', '/plans/order', { body: { ids } }),
    },

    groups: {
      list: () => request<Group[]>('GET', '/groups'),
      create: (input: GroupInput) => request<Group>('POST', '/groups', { body: input }),
      update: (id: ID, input: GroupInput) => request<Group>('PUT', `/groups/${id}`, { body: input }),
    },

    routing: {
      list: () => request<RoutingRule[]>('GET', '/routing-rules'),
      update: (groupId: ID, input: RoutingRuleInput) => request<RoutingRule>('PATCH', `/routing-rules/${groupId}`, { body: input }),
    },
  };
}

export type ApiClient = ReturnType<typeof createApiClient>;

/**
 * Client for the public onboarding form. It never sends a session token: the link's token in the
 * path is the only credential, and it opens nothing but this form.
 */
export function createPublicOnboardingClient(options: { baseUrl: string; fetch?: typeof fetch }) {
  const { request } = createHttp({ baseUrl: options.baseUrl, fetch: options.fetch });
  const path = (token: string) => `/public/onboarding/${encodeURIComponent(token)}`;
  return {
    get: (token: string) => request<PublicOnboardingLink>('GET', path(token)),
    submit: (token: string, input: OnboardingSubmissionInput) => request<PublicOnboardingReceipt>('POST', path(token), { body: input }),
  };
}

export type PublicOnboardingClient = ReturnType<typeof createPublicOnboardingClient>;

/** Client for the public details-update form. Like the onboarding form, the token in the path is the only credential. */
export function createPublicClientUpdateClient(options: { baseUrl: string; fetch?: typeof fetch }) {
  const { request } = createHttp({ baseUrl: options.baseUrl, fetch: options.fetch });
  const path = (token: string) => `/public/client-updates/${encodeURIComponent(token)}`;
  return {
    get: (token: string) => request<PublicClientUpdateLink>('GET', path(token)),
    submit: (token: string, input: ClientUpdateSubmissionInput) => request<PublicOnboardingReceipt>('POST', path(token), { body: input }),
  };
}
