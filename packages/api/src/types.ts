/**
 * Shared API contract for the helpdesk (Freshservice replacement).
 * Mirrors the REST and Socket.IO payloads of the backend. Used by the web app, the mock API,
 * the future chat app integration and (later) the React Native app.
 */

import type { SavedSignature, SignatureDoc } from './signature';
import type { Permission } from './permissions';
import type { PlanChange } from './plans';
import type { CompanyStatus, PlanExpiryStage } from './companies';

export type ID = string;
/** ISO-8601 timestamp */
export type ISODate = string;

// ---------------------------------------------------------------------------
// Fixed enumerations
// ---------------------------------------------------------------------------

export const PRIORITIES = ['low', 'medium', 'high', 'urgent'] as const;
export type Priority = (typeof PRIORITIES)[number];

/** Where the ticket came from. "chat" = website bot / chat app, "whatsapp" = WhatsApp via the chat app. */
export const SOURCES = ['email', 'whatsapp', 'chat', 'phone', 'portal', 'walk_in'] as const;
export type Source = (typeof SOURCES)[number];

/** Behaviour of a status. Custom statuses map onto one of these. */
export const STATUS_CATEGORIES = ['open', 'pending', 'resolved', 'closed'] as const;
export type StatusCategory = (typeof STATUS_CATEGORIES)[number];

/** "on_leave" works like offline for round-robin, with an optional return date (Agent.leaveUntil). */
export const AVAILABILITIES = ['online', 'away', 'on_leave', 'offline'] as const;
export type Availability = (typeof AVAILABILITIES)[number];

/** Colour names understood by the UI Badge component. */
export const TONES = ['blue', 'green', 'amber', 'orange', 'red', 'purple', 'teal', 'gray'] as const;
export type Tone = (typeof TONES)[number];

/** Computed by the backend SLA service; the front end only displays it. */
export type SlaState = 'on_track' | 'at_risk' | 'breached' | 'met' | 'paused';

// ---------------------------------------------------------------------------
// Agents, roles, groups
// ---------------------------------------------------------------------------

export interface Role {
  id: ID;
  name: string;
  description: string;
  /** Built-in roles cannot be deleted; Super Admin cannot be edited. */
  system: boolean;
  permissions: Permission[];
  agentCount: number;
}

export interface AgentRef {
  id: ID;
  name: string;
}

export interface Agent extends AgentRef {
  email: string;
  phone: string | null;
  jobTitle: string | null;
  roleId: ID;
  roleName: string;
  groupIds: ID[];
  availability: Availability;
  /** Set while on leave with a return date: availability goes back to offline after it */
  leaveUntil: ISODate | null;
  active: boolean;
  /** Privileges granted or denied on top of the role */
  permissionOverrides: { grant: Permission[]; deny: Permission[] };
  /** Role privileges + overrides, computed by the backend */
  permissions: Permission[];
  maxOpenTickets: number;
  openTicketCount: number;
}

/** The signed-in agent, with personal settings. */
export interface Me extends Agent {
  /** Named email signatures, default first */
  signatures: SavedSignature[];
  /** Add the default signature to new replies */
  signatureOnReply: boolean;
}

export interface Group {
  id: ID;
  name: string;
  description: string | null;
  agentIds: ID[];
}

// ---------------------------------------------------------------------------
// Clients
// ---------------------------------------------------------------------------

export interface Address {
  line1: string;
  line2: string;
  city: string;
  state: string;
  country: string;
  postalCode: string;
}

export interface Company {
  id: ID;
  name: string;
  domains: string[];
  phone: string | null;
  website: string | null;
  address: Address;
  /** IANA zone the SLA clocks count business hours in, e.g. "Europe/London" */
  timeZone: string;
  vip: boolean;
  /** Service plan, e.g. "Business 360 AMC"; null for pay-as-you-go clients */
  planId: ID | null;
  planName: string | null;
  planArchived: boolean;
  /** e.g. "Includes 2 extra sites" */
  planNotes: string | null;
  /** Plan term, YYYY-MM-DD; null when open-ended */
  planStartsOn: string | null;
  planExpiresOn: string | null;
  /** Switched on or off by an agent. Expiry is separate: see status. */
  active: boolean;
  /** Only an active company, and its contacts, can raise new tickets */
  status: CompanyStatus;
  /** The latest manual activation or deactivation */
  statusChange: { active: boolean; at: ISODate; byName: string; reason: string | null } | null;
  /** Chosen policy: required without a plan; with a plan, set only to override the plan's policy */
  slaPolicyId: ID | null;
  /** The policy that sets this company's ticket timers */
  effectiveSlaPolicyId: ID;
  slaPolicyName: string;
  /** Where the policy comes from */
  slaSource: 'plan' | 'override' | 'manual';
  planHistory: PlanChange[];
  /** Set on an update response: open tickets whose SLA due times were recalculated */
  recalculatedTickets?: number;
  notes: string | null;
  /** How many people at the company we support; null when no number was agreed */
  supportedUsers: number | null;
  /** Over supportedUsers: true refuses new contacts, false allows them after a warning */
  enforceSupportedUsers: boolean;
  contactCount: number;
  openTicketCount: number;
  /** Set when the company was created by approving a client's onboarding request */
  onboarding: { submissionId: ID; reference: string; approvedBy: string; approvedAt: ISODate } | null;
  createdAt: ISODate;
}

export interface Contact {
  id: ID;
  name: string;
  email: string | null;
  otherEmails: string[];
  phone: string | null;
  /** WhatsApp number in international format */
  whatsapp: string | null;
  jobTitle: string | null;
  companyId: ID | null;
  companyName: string | null;
  /** The company's status: tickets can only be raised while it is active */
  companyStatus: CompanyStatus | null;
  vip: boolean;
  /** True when the contact or their company is VIP */
  effectiveVip: boolean;
  openTicketCount: number;
  createdAt: ISODate;
}

export interface SlaTarget {
  firstResponseMinutes: number;
  resolutionMinutes: number;
}

// ---------------------------------------------------------------------------
// Ticket fields (customisable)
// ---------------------------------------------------------------------------

export interface TicketStatusDef {
  id: ID;
  name: string;
  category: StatusCategory;
  tone: Tone;
  /** Built-in statuses (Open, Pending, Resolved, Closed) cannot be deleted */
  system: boolean;
  order: number;
}

export interface Category {
  id: ID;
  name: string;
  description: string | null;
  order: number;
}

export interface Tag {
  id: ID;
  name: string;
  tone: Tone;
  usageCount: number;
}

// ---------------------------------------------------------------------------
// Tickets
// ---------------------------------------------------------------------------

export interface SlaTimer {
  dueAt: ISODate;
  completedAt: ISODate | null;
  state: SlaState;
  /** Set while the clock is paused (resolution only: the ticket is in a Pending-type status) */
  pausedAt: ISODate | null;
}

export interface TicketSla {
  policyName: string;
  /** When the clocks run, e.g. "Mon–Fri, 09:00–18:00 · London time" or "24/7" */
  hoursLabel: string;
  firstResponse: SlaTimer;
  resolution: SlaTimer;
}

/** Link back to the system the ticket came from, e.g. a chat conversation. */
export interface ExternalRef {
  source: 'chat' | 'monitoring' | 'other';
  id: string;
  url?: string;
}

/** A short reference to another ticket (parent, child or merge target). */
export interface TicketRef {
  id: ID;
  displayId: string;
  subject: string;
}

/** Progress of a parent ticket's child tickets. "open" counts every child not yet resolved or closed. */
export interface ChildStats {
  total: number;
  open: number;
  resolved: number;
}

export const HIERARCHIES = ['parents', 'children', 'standalone'] as const;
export type Hierarchy = (typeof HIERARCHIES)[number];

export interface TicketSummary {
  id: ID;
  number: number;
  /** e.g. "TKT-10421" */
  displayId: string;
  subject: string;
  status: TicketStatusDef;
  priority: Priority;
  source: Source;
  category: { id: ID; name: string } | null;
  tags: string[];
  requester: { id: ID; name: string; email: string | null; vip: boolean };
  company: { id: ID; name: string; vip: boolean } | null;
  assignee: AgentRef | null;
  group: { id: ID; name: string } | null;
  sla: TicketSla;
  conversationCount: number;
  lastActivityAt: ISODate;
  lastActivityPreview: string;
  createdAt: ISODate;
  updatedAt: ISODate;
  /** Set on a child ticket: the ticket it belongs to */
  parent: TicketRef | null;
  /** Set on a parent ticket (one with at least one child) */
  childStats: ChildStats | null;
}

export interface Ticket extends TicketSummary {
  description: string;
  requesterDetail: Contact;
  companyDetail: Company | null;
  cc: string[];
  externalRef: ExternalRef | null;
  mergedInto: { id: ID; displayId: string } | null;
  mergedFrom: { id: ID; displayId: string }[];
}

export const SORT_FIELDS = ['lastActivityAt', 'createdAt', 'dueAt', 'priority', 'number'] as const;
export type SortField = (typeof SORT_FIELDS)[number];

export interface TicketFilters {
  q?: string;
  statusIds?: ID[];
  /** Every status in these categories */
  statusCategories?: StatusCategory[];
  priorities?: Priority[];
  sources?: Source[];
  /** Agent IDs, or "me" / "unassigned" */
  assignees?: string[];
  groupIds?: ID[];
  companyIds?: ID[];
  categoryIds?: ID[];
  tags?: string[];
  vipOnly?: boolean;
  sla?: 'breached' | 'at_risk' | 'due_today';
  createdWithin?: 'today' | '7d' | '30d' | '90d';
  /** Parent tickets, child tickets or tickets with neither; omit for all */
  hierarchy?: Hierarchy;
  /** Only the children of this ticket */
  parentId?: ID;
}

export interface TicketListQuery extends TicketFilters {
  sort?: SortField;
  order?: 'asc' | 'desc';
  page?: number;
  pageSize?: number;
}

export interface Page<T> {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
}

// ---------------------------------------------------------------------------
// Conversation
// ---------------------------------------------------------------------------

export type ConversationKind = 'incoming' | 'reply' | 'note_private' | 'note_public';

export interface EmailAddress {
  name: string | null;
  email: string;
}

export interface Actor {
  type: 'agent' | 'contact' | 'system';
  id: ID | null;
  name: string;
}

export interface ConversationItem {
  id: ID;
  ticketId: ID;
  kind: ConversationKind;
  source: Source;
  author: Actor;
  from: EmailAddress | null;
  to: EmailAddress[];
  cc: EmailAddress[];
  bcc: EmailAddress[];
  subject: string | null;
  body: string;
  /** Delivery state of outgoing replies */
  status: 'sent' | 'delivered' | 'read' | 'failed' | null;
  /** Files sent with the message */
  attachments: Attachment[];
  /** Files sent in GS Chat that could not be copied to the ticket (see the chat for them) */
  missingAttachments: MissingAttachment[];
  /** The sender's formatted signature as it was when the reply was sent */
  signature: SignatureDoc | null;
  createdAt: ISODate;
}

// ---------------------------------------------------------------------------
// Files: message attachments and signature images
// ---------------------------------------------------------------------------

/** A chat file that is not on the ticket, and why */
export interface MissingAttachment {
  name: string;
  reason: string;
}

export interface Attachment {
  id: ID;
  name: string;
  mimeType: string;
  /** Bytes */
  size: number;
  /** Path on the API origin, e.g. /api/v1/files/<id>/<name>. Prefix it with the API URL. */
  url: string;
  /** PNG, JPEG, GIF or WebP: can be shown as a thumbnail */
  isImage: boolean;
}

/** Image types that are shown inline (thumbnails, signatures). SVG is excluded on purpose: it can carry script. */
export const INLINE_IMAGE_TYPES = ['image/png', 'image/jpeg', 'image/gif', 'image/webp'] as const;

export const ATTACHMENT_LIMITS = {
  maxFiles: 10,
  maxFileBytes: 10 * 1024 * 1024,
  maxTotalBytes: 25 * 1024 * 1024,
  /** Executables and scripts are refused, as most mail servers do */
  blockedExtensions: ['exe', 'bat', 'cmd', 'com', 'msi', 'scr', 'pif', 'vbs', 'vbe', 'js', 'jse', 'wsf', 'ps1', 'jar', 'sh', 'app', 'dll', 'hta', 'lnk'],
} as const;

/** Files copied from a GS Chat transcript onto one new ticket; the rest stay in the chat */
export const CHAT_TRANSCRIPT_FILE_LIMITS = {
  maxFiles: 50,
  maxTotalBytes: 100 * 1024 * 1024,
} as const;

/** The reason a file cannot be attached, or null when it is fine. Shared by the composer and the API. */
export function attachmentProblem(name: string, size: number): string | null {
  const ext = name.includes('.') ? name.split('.').pop()!.toLowerCase() : '';
  if ((ATTACHMENT_LIMITS.blockedExtensions as readonly string[]).includes(ext)) return `${name}: .${ext} files can’t be sent for security reasons`;
  if (size === 0) return `${name} is empty`;
  if (size > ATTACHMENT_LIMITS.maxFileBytes) return `${name} is larger than ${formatBytes(ATTACHMENT_LIMITS.maxFileBytes)}`;
  return null;
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(bytes < 10 * 1024 * 1024 ? 1 : 0).replace(/\.0$/, '')} MB`;
}

// ---------------------------------------------------------------------------
// Time tracking
// ---------------------------------------------------------------------------

export interface TimeEntry {
  id: ID;
  ticketId: ID;
  agent: AgentRef;
  startedAt: ISODate;
  endedAt: ISODate | null;
  durationSeconds: number;
  source: 'timer' | 'manual';
  billable: boolean;
  note: string | null;
}

export interface TicketTime {
  entries: TimeEntry[];
  totals: {
    totalSeconds: number;
    billableSeconds: number;
    nonBillableSeconds: number;
  };
}

export interface RunningTimer {
  entryId: ID;
  ticketId: ID;
  displayId: string;
  ticketSubject: string;
  startedAt: ISODate;
}

export interface TimerState {
  running: RunningTimer | null;
}

// ---------------------------------------------------------------------------
// Activity log (append-only)
// ---------------------------------------------------------------------------

export type ActivityAction =
  | 'ticket.created'
  | 'routing.classified'
  | 'ticket.updated'
  | 'ticket.assigned'
  | 'ticket.merged'
  | 'ticket.child_added'
  | 'ticket.child_removed'
  | 'ticket.child_resolved'
  | 'ticket.children_resolved'
  | 'conversation.incoming'
  | 'conversation.reply'
  | 'conversation.note'
  | 'timer.started'
  | 'timer.paused'
  | 'time.manual_added'
  | 'sla.breached'
  | 'sla.recalculated'
  | 'sla.paused'
  | 'sla.resumed'
  | 'routing.no_agent'
  | 'macro.applied';

export interface ActivityChange {
  field: string;
  from: string | null;
  to: string | null;
}

export interface ActivityEvent {
  id: ID;
  ticketId: ID;
  action: ActivityAction;
  actor: Actor;
  changes: ActivityChange[];
  detail: string | null;
  source: 'web' | 'mobile' | 'api' | 'system' | Source;
  ipAddress: string | null;
  createdAt: ISODate;
}

// ---------------------------------------------------------------------------
// Saved views (ticket filters)
// ---------------------------------------------------------------------------

export const VIEW_VISIBILITIES = ['private', 'groups', 'everyone'] as const;
export type ViewVisibility = (typeof VIEW_VISIBILITIES)[number];

export interface SavedView {
  id: ID;
  name: string;
  filters: TicketFilters;
  sort: SortField;
  order: 'asc' | 'desc';
  visibility: ViewVisibility;
  groupIds: ID[];
  owner: AgentRef | null;
  /** Built-in views cannot be edited or deleted */
  system: boolean;
  /** The current agent can edit it */
  editable: boolean;
}

// ---------------------------------------------------------------------------
// Canned responses
// ---------------------------------------------------------------------------

export const CANNED_SCOPES = ['personal', 'group', 'company', 'global'] as const;
export type CannedScope = (typeof CANNED_SCOPES)[number];

/** Ticket changes a canned response can make. A response with at least one action is a macro. */
export const CANNED_ACTION_TYPES = ['set_status', 'set_priority', 'add_tags', 'remove_tags', 'assign_agent', 'assign_group', 'add_note'] as const;
export type CannedActionType = (typeof CANNED_ACTION_TYPES)[number];

export type CannedAction =
  | { type: 'set_status'; statusId: ID }
  | { type: 'set_priority'; priority: Priority }
  | { type: 'add_tags'; tags: string[] }
  | { type: 'remove_tags'; tags: string[] }
  /** null unassigns the ticket */
  | { type: 'assign_agent'; agentId: ID | null }
  | { type: 'assign_group'; groupId: ID }
  /** Adds a private note */
  | { type: 'add_note'; body: string };

export const MAX_CANNED_ACTIONS = 10;

export interface CannedResponse {
  id: ID;
  title: string;
  /** Typed after "/" in the reply editor, e.g. "vpn-reset" */
  shortcut: string;
  /** Reply text; may be empty on a macro that only runs actions */
  body: string;
  /** Run in order by POST /tickets/:id/macros/:cannedId/apply */
  actions: CannedAction[];
  scope: CannedScope;
  owner: AgentRef | null;
  groupId: ID | null;
  companyId: ID | null;
  /** Name of the group or company it is scoped to */
  scopeLabel: string | null;
  editable: boolean;
  updatedAt: ISODate;
}

// ---------------------------------------------------------------------------
// Round-robin
// ---------------------------------------------------------------------------

export interface RoutingRule {
  groupId: ID;
  groupName: string;
  enabled: boolean;
  respectCapacity: boolean;
  lastAssignedAgent: AgentRef | null;
  eligibleAgentCount: number;
}

// ---------------------------------------------------------------------------
// In-app notifications
// ---------------------------------------------------------------------------

export const NOTIFICATION_KINDS = ['unassigned_ticket', 'onboarding_submitted', 'client_update_submitted', 'plan_expiry'] as const;
export type NotificationKind = (typeof NOTIFICATION_KINDS)[number];

interface NotificationBase {
  id: ID;
  kind: NotificationKind;
  createdAt: ISODate;
  readAt: ISODate | null;
  /** Set once the notification no longer needs action (ticket assigned, request approved or rejected) */
  resolvedAt: ISODate | null;
}

/**
 * Sent to supervisors when round-robin finds no agent for a ticket, which then waits in the
 * unassigned queue. Resolved automatically once the ticket has an agent.
 */
export interface UnassignedTicketNotification extends NotificationBase {
  kind: 'unassigned_ticket';
  ticket: TicketRef & { priority: Priority };
  group: { id: ID; name: string };
  /** e.g. "No agents online" */
  reason: string;
  assignedTo: AgentRef | null;
}

/** Sent to agents who manage clients when a client submits the onboarding form. Resolved by approval or rejection. */
export interface OnboardingNotification extends NotificationBase {
  kind: 'onboarding_submitted';
  submission: { id: ID; reference: string; companyName: string; contactName: string };
  /** The submission matches an existing company or contact */
  possibleDuplicate: boolean;
  outcome: 'approved' | 'rejected' | null;
  decidedBy: AgentRef | null;
}

/** Sent to agents who manage clients when a client sends corrections to their details. Resolved by approval or rejection. */
export interface ClientUpdateNotification extends NotificationBase {
  kind: 'client_update_submitted';
  request: { id: ID; reference: string; companyName: string; changeCount: number };
  outcome: 'approved' | 'rejected' | null;
  decidedBy: AgentRef | null;
}

/**
 * Sent to agents who manage clients 30, 7 and 1 day before a company's plan expires, and once it has expired.
 * A later reminder replaces the earlier one. Resolved when the plan is renewed or no longer applies.
 */
export interface PlanExpiryNotification extends NotificationBase {
  kind: 'plan_expiry';
  company: { id: ID; name: string; planName: string | null };
  /** The expiry date the reminder is about, YYYY-MM-DD */
  expiresOn: string;
  stage: PlanExpiryStage;
  /** Days from today to expiresOn in the company's time zone (negative once expired) */
  daysLeft: number;
  /** renewed: moved later; changed: moved earlier; deactivated: company switched off; removed: plan, expiry or company removed */
  outcome: 'renewed' | 'changed' | 'deactivated' | 'removed' | null;
}

export type AppNotification = UnassignedTicketNotification | OnboardingNotification | ClientUpdateNotification | PlanExpiryNotification;

export interface NotificationList {
  items: AppNotification[];
  unreadCount: number;
}

// ---------------------------------------------------------------------------
// Client onboarding (public form, admin review)
// ---------------------------------------------------------------------------

export const ONBOARDING_LINK_STATUSES = ['active', 'submitted', 'expired', 'revoked'] as const;
export type OnboardingLinkStatus = (typeof ONBOARDING_LINK_STATUSES)[number];
export const ONBOARDING_EXPIRY_DAYS = [3, 7, 14] as const;
/** Other contacts on one onboarding request (a spreadsheet import makes long lists easy) */
export const MAX_ONBOARDING_CONTACTS = 100;

/** A single-use link to the public onboarding form. Only a hash of its token is stored. */
export interface OnboardingLink {
  id: ID;
  /** The company the link was made for (created by an agent first); null on older links or once deleted */
  company: { id: ID; name: string } | null;
  /** The company's name when the link was made; older links made without a company keep the name typed then */
  clientName: string | null;
  /** Who the link was sent to (reference only; nothing is emailed) */
  email: string | null;
  /** Internal note, never shown to the client */
  note: string | null;
  status: OnboardingLinkStatus;
  expiryDays: number;
  createdBy: AgentRef;
  createdAt: ISODate;
  expiresAt: ISODate;
  submittedAt: ISODate | null;
  revokedAt: ISODate | null;
  /** The request it produced, once submitted */
  submission: { id: ID; reference: string } | null;
}

/** Returned once, when a link is created or regenerated. The token is not stored and cannot be shown again. */
export interface OnboardingLinkCreated {
  link: OnboardingLink;
  token: string;
  /** Earlier unused links for the same company that stopped working */
  replaced?: number;
}

export interface OnboardingContactData {
  name: string;
  email: string | null;
  phone: string | null;
  whatsapp: string | null;
  jobTitle: string | null;
}

/** What the client entered on the public form */
/** Company details a client fills in on a public form */
export interface ClientCompanyData {
  name: string;
  website: string | null;
  phone: string | null;
  domains: string[];
  address: Address;
}

export interface OnboardingData {
  /** supportedUsers: how many people the client says we support (null on requests sent before it was asked) */
  company: ClientCompanyData & { supportedUsers: number | null };
  primaryContact: OnboardingContactData;
  contacts: OnboardingContactData[];
  notes: string | null;
}

export const ONBOARDING_SUBMISSION_STATUSES = ['pending', 'approved', 'rejected'] as const;
export type OnboardingSubmissionStatus = (typeof ONBOARDING_SUBMISSION_STATUSES)[number];

/** Existing records the submission may duplicate */
export interface OnboardingDuplicates {
  companies: { id: ID; name: string; matchedOn: 'name' | 'domain'; value: string }[];
  contacts: { id: ID; name: string; email: string; companyName: string | null }[];
}

export interface OnboardingSubmission {
  id: ID;
  /** e.g. ONB-1004, quoted to the client */
  reference: string;
  status: OnboardingSubmissionStatus;
  data: OnboardingData;
  link: { id: ID; clientName: string | null; createdBy: AgentRef; company: { id: ID; name: string } | null };
  submittedAt: ISODate;
  ip: string | null;
  userAgent: string | null;
  duplicates: OnboardingDuplicates;
  decidedAt: ISODate | null;
  decidedBy: AgentRef | null;
  /** Internal only */
  rejectReason: string | null;
  /** Company created or extended on approval */
  company: { id: ID; name: string } | null;
  /** On approval: a new company, or contacts added to an existing one */
  approvedAs: 'new_company' | 'existing_company' | null;
}

export interface OnboardingSubmissionList {
  items: OnboardingSubmission[];
  pendingCount: number;
}

/** What the public form may know about its link */
export interface PublicOnboardingLink {
  status: 'active';
  prefillName: string | null;
  /** What the agent already entered for the company, to fill in the form */
  company: OnboardingData['company'] | null;
  expiresAt: ISODate;
  organisationName: string;
}

export interface PublicOnboardingReceipt {
  reference: string;
}

// ---------------------------------------------------------------------------
// Client details updates (an existing client checks and corrects their details; an agent reviews)
// ---------------------------------------------------------------------------

/** A single-use link that shows a client their company's current details to correct. Only a hash of its token is stored. */
export interface ClientUpdateLink {
  id: ID;
  company: { id: ID; name: string } | null;
  /** Who the link was sent to (reference only; nothing is emailed) */
  email: string | null;
  /** Internal note, never shown to the client */
  note: string | null;
  status: OnboardingLinkStatus;
  expiryDays: number;
  createdBy: AgentRef;
  createdAt: ISODate;
  expiresAt: ISODate;
  /** When the client last opened the form */
  openedAt: ISODate | null;
  submittedAt: ISODate | null;
  revokedAt: ISODate | null;
  request: { id: ID; reference: string } | null;
}

export interface ClientUpdateLinkCreated {
  link: ClientUpdateLink;
  token: string;
  /** Earlier unused links for the same company that stopped working */
  replaced: number;
}

/** A contact on the update form. ref marks one the company already has; new contacts have none. */
export interface ClientUpdateContactData extends OnboardingContactData {
  ref: string | null;
}

/** The company and contacts as the client sees them on the form, and as they send them back */
export interface ClientUpdateData {
  company: ClientCompanyData;
  contacts: ClientUpdateContactData[];
}

/** What the public update form may know about its link: the company's current details */
export interface PublicClientUpdateLink extends ClientUpdateData {
  status: 'active';
  /** The number of users the client's support covers (read-only on the form), or null */
  supportedUsers: number | null;
  expiresAt: ISODate;
  organisationName: string;
}

export const CLIENT_UPDATE_COMPANY_FIELDS = ['name', 'website', 'phone', 'domains', 'address'] as const;
export type ClientUpdateCompanyField = (typeof CLIENT_UPDATE_COMPANY_FIELDS)[number];
export const CLIENT_UPDATE_CONTACT_FIELDS = ['name', 'email', 'phone', 'whatsapp', 'jobTitle'] as const;
export type ClientUpdateContactField = (typeof CLIENT_UPDATE_CONTACT_FIELDS)[number];

/** One value, before and after, as display text ("" when empty) */
export interface ClientUpdateValueChange<F extends string = string> {
  field: F;
  label: string;
  /** In the helpdesk now */
  current: string;
  /** What the client sent */
  proposed: string;
  /** Edited in the helpdesk after the client opened the form, so the client did not see the current value */
  changedSince: boolean;
}

/**
 * One change the reviewer can apply or leave out. key identifies it in the approval.
 * - company: one company field
 * - add: a new contact for the company
 * - update: an existing contact's fields
 * - remove: unlink a contact from the company (the contact and their tickets are kept)
 */
export type ClientUpdateChange =
  | ({ key: string; kind: 'company' } & ClientUpdateValueChange<ClientUpdateCompanyField>)
  | {
      key: string;
      kind: 'add';
      contact: OnboardingContactData;
      /** Why it can't be applied as sent, e.g. the email belongs to another contact */
      problem: string | null;
    }
  | {
      key: string;
      kind: 'update';
      contactId: ID;
      /** The contact's name in the helpdesk now */
      name: string;
      fields: ClientUpdateValueChange<ClientUpdateContactField>[];
      problem: string | null;
    }
  | { key: string; kind: 'remove'; contactId: ID; contact: OnboardingContactData; openTicketCount: number };

export type ClientUpdateRequestStatus = OnboardingSubmissionStatus;

export interface ClientUpdateRequest {
  id: ID;
  /** e.g. UPD-1004, quoted to the client */
  reference: string;
  status: ClientUpdateRequestStatus;
  /** null once the company was deleted */
  company: { id: ID; name: string } | null;
  /** The name the company had when the client sent the request */
  companyName: string;
  link: { id: ID; email: string | null; createdBy: AgentRef };
  notes: string | null;
  submittedAt: ISODate;
  ip: string | null;
  userAgent: string | null;
  /** Pending: what would change now. Decided: what was applied (approved) or proposed (rejected). */
  changes: ClientUpdateChange[];
  /** Approved: keys of the changes that were applied */
  applied: string[];
  decidedAt: ISODate | null;
  decidedBy: AgentRef | null;
  /** Internal only */
  rejectReason: string | null;
}

export interface ClientUpdateRequestList {
  items: ClientUpdateRequest[];
  pendingCount: number;
}

// ---------------------------------------------------------------------------
// Presence (collision detection)
// ---------------------------------------------------------------------------

export interface TicketViewer {
  agent: AgentRef;
  typing: boolean;
  since: ISODate;
}

// ---------------------------------------------------------------------------
// Auth and app config
// ---------------------------------------------------------------------------

export interface Session {
  token: string;
  me: Me;
}

export interface DemoAccount {
  email: string;
  name: string;
  roleName: string;
}

export interface HelpdeskConfig {
  /** Mailbox clients write to; each email creates or updates a ticket */
  supportEmail: string;
  ticketPrefix: string;
  organisationName: string;
}

export interface ApiErrorBody {
  code: string;
  message: string;
  /** Field-level messages for forms */
  fields?: Record<string, string>;
}

export type { Permission } from './permissions';

/** GS Chat integration health, for admins. Secrets are masked. */
export interface GsChatIntegrationStatus {
  serviceKey: string;
  webhookSecret: string;
  webhookUrl: string;
  chatOrigin: string;
  /** True while either secret is still the development default */
  usingDevDefaults: boolean;
  allowedRoutes: string[];
  ticketsCreated: number;
  lastRequestAt: string | null;
  lastWebhook: { at: string; ok: boolean; status: number; ticket: string } | null;
}
