/**
 * In-memory database for the mock API: record types and seed data.
 * Records hold only stored fields; computed fields are added when serialising (see serialize.ts).
 */
import { DEV_DEMO_PASSWORD } from './config';
import {
  ALWAYS_OPEN,
  DEFAULT_ROLE_PERMISSIONS,
  OFFICE_HOURS,
  type ActivityEvent,
  type BusinessHours,
  type Address,
  type Availability,
  type CannedAction,
  type CannedScope,
  type NotificationKind,
  type PlanExpiryNotification,
  type PlanExpiryStage,
  type OnboardingData,
  type ClientUpdateChange,
  type ClientUpdateData,
  type Category,
  type ConversationItem,
  type ExternalRef,
  type ID,
  type Permission,
  type SignatureDocInput,
  type Priority,
  type CoverageArea,
  type PlanChange,
  type PlanFeature,
  type SlaPriorityTerms,
  type SortField,
  type Source,
  type TicketFilters,
  type TicketStatusDef,
  type TimeEntry,
  type Tone,
  type ViewVisibility,
} from '@helpdesk/api';

// ---------------------------------------------------------------------------
// Record types
// ---------------------------------------------------------------------------

export interface RoleRec {
  id: ID;
  name: string;
  description: string;
  system: boolean;
  permissions: Permission[];
}

/** A sign-in: who it belongs to, when it started and when it was last used */
export interface SessionRec {
  agentId: ID;
  createdAt: number;
  lastSeenAt: number;
}

export interface AgentRec {
  id: ID;
  name: string;
  email: string;
  phone: string | null;
  jobTitle: string | null;
  roleId: ID;
  groupIds: ID[];
  availability: Availability;
  /** Return date while on leave */
  leaveUntil?: string | null;
  active: boolean;
  overrides: { grant: Permission[]; deny: Permission[] };
  maxOpenTickets: number;
  signatures: SignatureRec[];
  signatureOnReply: boolean;
}

/** One of an agent's named signatures; images hold only file ids (URLs are added when serialising) */
export interface SignatureRec {
  id: ID;
  name: string;
  doc: SignatureDocInput;
  isDefault: boolean;
  updatedAt: string;
}

/** An uploaded file, held in memory. Served at /api/v1/files/<id>/<name>. */
export interface FileRec {
  id: ID;
  name: string;
  mimeType: string;
  size: number;
  /** The bytes, or null once they are in Dropbox (see file-store.ts) */
  data: Buffer | null;
  /** An agent, or GSCHAT_FILE_OWNER for files copied from a GS Chat transcript */
  ownerId: ID;
  /** GS Chat files: "<ticket request key>|<chat file id>", so a retried upload returns the same file */
  sourceKey?: string;
  /** GS Chat files: the ticket they were attached to (each can be used once) */
  ticketId?: ID;
  createdAt: string;
}

export interface GroupRec {
  id: ID;
  name: string;
  description: string | null;
}

export interface CompanyRec {
  id: ID;
  name: string;
  domains: string[];
  phone: string | null;
  website: string | null;
  address: Address;
  /** IANA zone for the SLA clocks' business hours */
  timeZone: string;
  vip: boolean;
  planId: ID | null;
  planNotes: string | null;
  /** Plan term, YYYY-MM-DD (null when open-ended). After the expiry date the company can't raise tickets until renewed. */
  planStartsOn: string | null;
  planExpiresOn: string | null;
  /** Switched off by an agent: no new tickets for the company or its contacts */
  active: boolean;
  statusChange: { active: boolean; at: string; byName: string; reason: string | null } | null;
  /** Required without a plan; with a plan it overrides the plan's policy */
  slaPolicyId: ID | null;
  planHistory: PlanChange[];
  notes: string | null;
  /** How many people at the company we support; null when no number was agreed */
  supportedUsers: number | null;
  /** Refuse contacts beyond supportedUsers (otherwise allowed after a warning) */
  enforceSupportedUsers: boolean;
  /** The onboarding request whose approval created the company */
  onboardingSubmissionId?: ID;
  createdAt: string;
}

export interface SlaPolicyRec {
  id: ID;
  name: string;
  description: string | null;
  /** When the clocks run; counted in each company's time zone */
  hours: BusinessHours;
  terms: Record<Priority, SlaPriorityTerms>;
  updatedAt: string;
}

export interface PlanRec {
  id: ID;
  name: string;
  tagline: string | null;
  slaPolicyId: ID;
  archived: boolean;
  features: PlanFeature[];
  coverage: CoverageArea[];
  costFactors: string[];
  updatedAt: string;
}

export interface ContactRec {
  id: ID;
  name: string;
  email: string | null;
  otherEmails: string[];
  phone: string | null;
  whatsapp: string | null;
  jobTitle: string | null;
  companyId: ID | null;
  vip: boolean;
  createdAt: string;
}

export interface TagRec {
  id: ID;
  name: string;
  tone: Tone;
}

export interface TicketRec {
  id: ID;
  number: number;
  subject: string;
  description: string;
  statusId: ID;
  priority: Priority;
  source: Source;
  categoryId: ID | null;
  tags: string[];
  requesterId: ID;
  companyId: ID | null;
  assigneeId: ID | null;
  groupId: ID | null;
  cc: string[];
  externalRef: ExternalRef | null;
  mergedIntoId: ID | null;
  /** Set on a child ticket */
  parentId: ID | null;
  createdAt: string;
  updatedAt: string;
  firstRespondedAt: string | null;
  resolvedAt: string | null;
  firstResponseDueAt: string;
  /** Includes the working time the resolution clock spent paused */
  resolutionDueAt: string;
  /** Spells in a Pending-type status; the open one has `to: null` */
  slaPauses: { from: string; to: string | null }[];
  lastActivityAt: string;
  lastActivityPreview: string;
  /** Supervisors were told round-robin found no agent; cleared when the ticket is assigned */
  unassignedAlerted?: boolean;
}

export interface ViewRec {
  id: ID;
  name: string;
  filters: TicketFilters;
  sort: SortField;
  order: 'asc' | 'desc';
  visibility: ViewVisibility;
  groupIds: ID[];
  ownerId: ID | null;
  system: boolean;
}

export interface CannedRec {
  id: ID;
  title: string;
  shortcut: string;
  body: string;
  actions: CannedAction[];
  scope: CannedScope;
  ownerId: ID | null;
  groupId: ID | null;
  companyId: ID | null;
  updatedAt: string;
}

export interface NotificationRec {
  id: ID;
  recipientId: ID;
  kind: NotificationKind;
  createdAt: string;
  readAt: string | null;
  resolvedAt: string | null;
  // unassigned_ticket
  ticketId?: ID;
  groupId?: ID;
  reason?: string;
  assignedToId?: ID | null;
  // onboarding_submitted
  submissionId?: ID;
  possibleDuplicate?: boolean;
  // client_update_submitted
  requestId?: ID;
  changeCount?: number;
  // plan_expiry
  companyId?: ID;
  expiresOn?: string;
  stage?: PlanExpiryStage;
  outcome?: PlanExpiryNotification['outcome'];
}

/** A single-use link to the public onboarding form. The token itself is never stored, only its SHA-256 hash. */
export interface OnboardingLinkRec {
  id: ID;
  tokenHash: string;
  /** The company an agent created first; null on older links */
  companyId: ID | null;
  clientName: string | null;
  email: string | null;
  note: string | null;
  expiryDays: number;
  createdById: ID;
  createdAt: string;
  expiresAt: string;
  submittedAt: string | null;
  revokedAt: string | null;
  submissionId: ID | null;
}

export interface OnboardingSubmissionRec {
  id: ID;
  number: number;
  linkId: ID;
  data: OnboardingData;
  submittedAt: string;
  ip: string | null;
  userAgent: string | null;
  status: 'pending' | 'approved' | 'rejected';
  decidedAt: string | null;
  decidedById: ID | null;
  rejectReason: string | null;
  companyId: ID | null;
  approvedAs: 'new_company' | 'existing_company' | null;
}

/** What the client saw on the update form: the company's details and contacts, each contact with its ref */
export interface ClientUpdateSnapshot extends ClientUpdateData {
  /** ref -> contact id */
  refs: Record<string, ID>;
}

/** A single-use link that shows a client their company's details to correct. Only the token's SHA-256 hash is stored. */
export interface ClientUpdateLinkRec {
  id: ID;
  tokenHash: string;
  companyId: ID;
  email: string | null;
  note: string | null;
  expiryDays: number;
  createdById: ID;
  createdAt: string;
  expiresAt: string;
  openedAt: string | null;
  submittedAt: string | null;
  revokedAt: string | null;
  requestId: ID | null;
  /** Taken each time the client opens the form; the base the changes are compared with */
  snapshot: ClientUpdateSnapshot | null;
  /** Every contact ever shown on this link keeps its ref (ref -> contact id) */
  refs: Record<string, ID>;
  nextRef: number;
}

export interface ClientUpdateRequestRec {
  id: ID;
  number: number;
  linkId: ID;
  companyId: ID;
  companyName: string;
  /** What the client saw */
  base: ClientUpdateSnapshot;
  /** What the client sent */
  data: ClientUpdateData;
  notes: string | null;
  submittedAt: string;
  ip: string | null;
  userAgent: string | null;
  status: 'pending' | 'approved' | 'rejected';
  decidedAt: string | null;
  decidedById: ID | null;
  rejectReason: string | null;
  /** Fixed when decided: the changes as they stood then */
  decidedChanges: ClientUpdateChange[] | null;
  applied: string[];
}

export interface RoutingRec {
  groupId: ID;
  enabled: boolean;
  respectCapacity: boolean;
  pointer: ID | null;
}

// ---------------------------------------------------------------------------
// Configuration
// ---------------------------------------------------------------------------

export const CONFIG = {
  supportEmail: 'helpdesktest@example.com',
  ticketPrefix: 'TKT',
  organisationName: 'GS IT Remote Support',
  /** Password of every demo account (HELPDESK_DEMO_PASSWORD); production refuses the development value */
  demoPassword: process.env.HELPDESK_DEMO_PASSWORD?.trim() || DEV_DEMO_PASSWORD,
};

const range = (minMinutes: number, maxMinutes: number) => ({ minMinutes, maxMinutes });
const HR = 60;
const DAY = 24 * HR;

const seedPolicies = (): SlaPolicyRec[] => {
  const at = new Date(Date.now() - 1000 * 60 * 60 * 24 * 60).toISOString();
  return [
    {
      id: 'sla_amc',
      name: 'IT AMC Standard',
      description: 'From the IT AMC Service Level Agreement: remote help within 10 minutes for every priority, onsite by impact.',
      hours: ALWAYS_OPEN,
      updatedAt: at,
      terms: {
        urgent: {
          impact: 'Total outage – business stopped',
          remote: range(0, 10),
          onsite: range(1 * HR, 4 * HR),
          resolutionMinutes: 8 * HR,
          approach: 'Same-day restoration',
        },
        high: { impact: 'Total outage', remote: range(0, 10), onsite: range(1 * HR, 4 * HR), resolutionMinutes: 8 * HR, approach: 'Same-day restoration' },
        medium: {
          impact: 'Partial outage',
          remote: range(0, 10),
          onsite: range(4 * HR, 8 * HR),
          resolutionMinutes: 1 * DAY,
          approach: 'Same or next business day',
        },
        low: {
          impact: 'Minor issue or single user',
          remote: range(0, 10),
          onsite: range(8 * HR, 36 * HR),
          resolutionMinutes: 3 * DAY,
          approach: 'Queue-based resolution',
        },
      },
    },
    {
      id: 'sla_vip',
      name: 'VIP',
      description: 'Round-the-clock cover with priority dispatch for enterprise and multi-site clients.',
      hours: ALWAYS_OPEN,
      updatedAt: at,
      terms: {
        urgent: {
          impact: 'Total outage – business stopped',
          remote: range(0, 15),
          onsite: range(0, 2 * HR),
          resolutionMinutes: 4 * HR,
          approach: 'Restore within 4 hours',
        },
        high: {
          impact: 'Major outage, many users',
          remote: range(0, 30),
          onsite: range(1 * HR, 4 * HR),
          resolutionMinutes: 8 * HR,
          approach: 'Same-day restoration',
        },
        medium: { impact: 'Partial outage', remote: range(0, 60), onsite: range(4 * HR, 8 * HR), resolutionMinutes: 1 * DAY, approach: 'Next business day' },
        low: { impact: 'Minor issue or single user', remote: range(0, 4 * HR), onsite: null, resolutionMinutes: 2 * DAY, approach: 'Scheduled fix' },
      },
    },
    {
      id: 'sla_standard',
      name: 'Standard',
      description: 'Business-hours cover for small offices and pay-as-you-go clients.',
      hours: OFFICE_HOURS,
      updatedAt: at,
      terms: {
        urgent: {
          impact: 'Total outage – business stopped',
          remote: range(0, 30),
          onsite: range(2 * HR, 8 * HR),
          resolutionMinutes: 8 * HR,
          approach: 'Same-day restoration',
        },
        high: {
          impact: 'Major outage, many users',
          remote: range(0, 60),
          onsite: range(4 * HR, 8 * HR),
          resolutionMinutes: 16 * HR,
          approach: 'Next business day',
        },
        medium: {
          impact: 'Partial outage',
          remote: range(0, 4 * HR),
          onsite: range(8 * HR, 1 * DAY),
          resolutionMinutes: 2 * DAY,
          approach: 'Within 2 business days',
        },
        low: { impact: 'Minor issue or single user', remote: range(0, 8 * HR), onsite: null, resolutionMinutes: 3 * DAY, approach: 'Queue-based resolution' },
      },
    },
  ];
};

const COST_FACTORS = [
  'Number of users and devices',
  'Number of sites and locations',
  'Onsite visit frequency',
  'Coverage areas included',
  'Condition of the existing infrastructure',
];

const seedPlans = (): PlanRec[] => {
  const at = new Date(Date.now() - 1000 * 60 * 60 * 24 * 60).toISOString();
  const all: CoverageArea[] = ['it', 'cloud', 'cybersecurity', 'av', 'elv', 'sira'];
  return [
    {
      id: 'plan_essential',
      name: 'Essential 360 AMC',
      tagline: 'Best for small offices',
      slaPolicyId: 'sla_standard',
      archived: false,
      updatedAt: at,
      coverage: all,
      costFactors: COST_FACTORS,
      features: [
        { label: 'Remote support', value: '8×5' },
        { label: 'Onsite support', value: 'As required' },
        { label: 'Preventive maintenance', value: 'Quarterly' },
        { label: 'Monitoring', value: 'Basic' },
        { label: 'Technical lead', value: 'Shared team' },
        { label: 'Reports', value: 'Monthly' },
      ],
    },
    {
      id: 'plan_business',
      name: 'Business 360 AMC',
      tagline: 'Best for growing businesses',
      slaPolicyId: 'sla_amc',
      archived: false,
      updatedAt: at,
      coverage: all,
      costFactors: COST_FACTORS,
      features: [
        { label: 'Remote support', value: 'Extended hours' },
        { label: 'Onsite support', value: 'As required' },
        { label: 'Preventive maintenance', value: 'Monthly' },
        { label: 'Monitoring', value: 'Proactive' },
        { label: 'Technical lead', value: 'Dedicated technical lead' },
        { label: 'Reports', value: 'Monthly, with quarterly review' },
      ],
    },
    {
      id: 'plan_enterprise',
      name: 'Enterprise 360 AMC',
      tagline: 'Best for large and multi-site organisations',
      slaPolicyId: 'sla_vip',
      archived: false,
      updatedAt: at,
      coverage: all,
      costFactors: COST_FACTORS,
      features: [
        { label: 'Remote support', value: '24×7' },
        { label: 'Onsite support', value: 'As required, priority dispatch' },
        { label: 'Preventive maintenance', value: 'Monthly, priority scheduling' },
        { label: 'Monitoring', value: 'Advanced, 24×7' },
        { label: 'Account manager', value: 'Dedicated account manager' },
        { label: 'Reports', value: 'Custom dashboards' },
      ],
    },
  ];
};

/** First plan assignment, recorded when the company joined */
const joined = (planName: string, daysAgo: number): PlanChange[] => [
  { at: new Date(Date.now() - 1000 * 60 * 60 * 24 * daysAgo).toISOString(), byName: 'Muneer', fromName: null, toName: planName },
];

// ---------------------------------------------------------------------------
// Seed data
// ---------------------------------------------------------------------------

const now = Date.now();
/** Seed plan terms: a date this many days from today (YYYY-MM-DD) */
export const planDay = (days: number) => new Date(Date.now() + days * 86_400_000).toISOString().slice(0, 10);
const minutesAgo = (m: number) => new Date(now - m * 60_000).toISOString();

let signatureSeq = 0;

/** Seed signatures for every agent: "Formal" (default) and "Short" */
const signatures = (name: string, title: string, phone: string): SignatureRec[] => {
  const at = new Date(Date.now() - 1000 * 60 * 60 * 24 * 30).toISOString();
  const tel = { type: 'text' as const, text: phone, href: `tel:${phone.replace(/\s/g, '')}`, color: '#2563eb' };
  return [
    { id: `sig_${++signatureSeq}`, name: 'Formal', doc: formalSignature(name, title, phone), isDefault: true, updatedAt: at },
    {
      id: `sig_${++signatureSeq}`,
      name: 'Short',
      isDefault: false,
      updatedAt: at,
      doc: {
        lines: [
          {
            children: [
              { type: 'text', text: name, bold: true, color: '#1a2756' },
              { type: 'text', text: ` · ${title}`, color: '#64748b' },
            ],
          },
          { children: [{ type: 'text', text: 'GS IT Remote Support · ', color: '#64748b' }, tel] },
        ],
      },
    },
  ];
};

/** Outlook-style seed signature: sign-off, name, title, then the team with phone and email links */
const formalSignature = (name: string, title: string, phone: string): SignatureDocInput => ({
  lines: [
    { children: [{ type: 'text', text: 'Best regards,' }] },
    { children: [{ type: 'text', text: name, bold: true, color: '#1a2756', size: 'lg' }] },
    { children: [{ type: 'text', text: title, color: '#64748b' }] },
    { children: [] },
    {
      children: [
        { type: 'text', text: 'GS IT Remote Support', bold: true, color: '#1a2756' },
        { type: 'text', text: '  ·  ', color: '#64748b' },
        { type: 'text', text: phone, href: `tel:${phone.replace(/\s/g, '')}`, color: '#2563eb' },
        { type: 'text', text: '  ·  ', color: '#64748b' },
        { type: 'text', text: 'helpdesktest@example.com', href: 'mailto:helpdesktest@example.com', color: '#2563eb' },
      ],
    },
  ],
});

export const db = {
  slaPolicies: seedPolicies(),
  plans: seedPlans(),
  roles: [
    {
      id: 'role_super_admin',
      name: 'Super Admin',
      description: 'Every privilege, including agents, roles and settings.',
      system: true,
      permissions: DEFAULT_ROLE_PERMISSIONS.super_admin,
    },
    {
      id: 'role_lead',
      name: 'Lead',
      description: 'Runs a team: assigns, merges, exports and manages clients.',
      system: true,
      permissions: DEFAULT_ROLE_PERMISSIONS.lead,
    },
    { id: 'role_engineer', name: 'Agent', description: 'Works tickets in their groups.', system: true, permissions: DEFAULT_ROLE_PERMISSIONS.agent },
  ] as RoleRec[],

  groups: [
    { id: 'grp_network', name: 'Network', description: 'Internet, VPN, Wi-Fi and firewalls' },
    { id: 'grp_desktop', name: 'Desktop & M365', description: 'Laptops, printers, Microsoft 365 and user accounts' },
    { id: 'grp_server', name: 'Server & Backup', description: 'Servers, backups, virtualisation and storage' },
  ] as GroupRec[],

  agents: [
    {
      id: 'agt_admin',
      name: 'Muneer',
      email: 'muneer@example.com',
      phone: '+971 50 100 0001',
      jobTitle: 'General Manager – GSIT',
      roleId: 'role_super_admin',
      groupIds: ['grp_network', 'grp_desktop', 'grp_server'],
      availability: 'online',
      active: true,
      overrides: { grant: [], deny: [] },
      maxOpenTickets: 10,
      signatures: signatures('Muneer', 'General Manager – GSIT', '+971 50 100 0001'),
      signatureOnReply: true,
    },
    {
      id: 'agt_lead1',
      name: 'Ajmal',
      email: 'ajmal@example.com',
      phone: '+971 50 100 0002',
      jobTitle: 'AMC Lead',
      roleId: 'role_lead',
      groupIds: ['grp_network', 'grp_server'],
      availability: 'online',
      active: true,
      overrides: { grant: [], deny: [] },
      maxOpenTickets: 8,
      signatures: signatures('Ajmal', 'AMC Lead', '+971 50 100 0002'),
      signatureOnReply: true,
    },
    {
      id: 'agt_lead2',
      name: 'Nirmal',
      email: 'nirmal@example.com',
      phone: '+971 50 100 0003',
      jobTitle: 'IT Remote Support Lead',
      roleId: 'role_lead',
      groupIds: ['grp_desktop'],
      availability: 'online',
      active: true,
      overrides: { grant: [], deny: ['tickets.export'] },
      maxOpenTickets: 8,
      signatures: signatures('Nirmal', 'IT Remote Support Lead', '+971 50 100 0003'),
      signatureOnReply: true,
    },
    {
      id: 'agt_eng1',
      name: 'Vishal',
      email: 'vishal@example.com',
      phone: '+971 50 100 0004',
      jobTitle: 'Support Engineer',
      roleId: 'role_engineer',
      groupIds: ['grp_network', 'grp_desktop'],
      availability: 'online',
      active: true,
      overrides: { grant: ['tickets.merge'], deny: [] },
      maxOpenTickets: 8,
      signatures: signatures('Vishal', 'Support Engineer', '+971 50 100 0004'),
      signatureOnReply: true,
    },
    {
      id: 'agt_eng2',
      name: 'Rinshin',
      email: 'rinshin@example.com',
      phone: '+971 50 100 0005',
      jobTitle: 'Support Engineer',
      roleId: 'role_engineer',
      groupIds: ['grp_server', 'grp_network'],
      availability: 'online',
      active: true,
      overrides: { grant: [], deny: [] },
      maxOpenTickets: 8,
      signatures: signatures('Rinshin', 'Support Engineer', '+971 50 100 0005'),
      signatureOnReply: true,
    },
    {
      id: 'agt_eng3',
      name: 'Saheer',
      email: 'saheer@example.com',
      phone: '+971 50 100 0006',
      jobTitle: 'Support Engineer',
      roleId: 'role_engineer',
      groupIds: ['grp_desktop'],
      availability: 'away',
      active: true,
      overrides: { grant: [], deny: [] },
      maxOpenTickets: 6,
      signatures: signatures('Saheer', 'Support Engineer', '+971 50 100 0006'),
      signatureOnReply: false,
    },
    {
      id: 'agt_eng4',
      name: 'Goodwin',
      email: 'goodwin@example.com',
      phone: '+971 50 100 0007',
      jobTitle: 'Support Engineer',
      roleId: 'role_engineer',
      groupIds: ['grp_desktop', 'grp_server'],
      availability: 'online',
      active: true,
      overrides: { grant: [], deny: [] },
      maxOpenTickets: 8,
      signatures: signatures('Goodwin', 'Support Engineer', '+971 50 100 0007'),
      signatureOnReply: true,
    },
  ] as AgentRec[],

  companies: [
    {
      id: 'cmp_1',
      name: 'Atlas Logistics',
      domains: ['atlaslogistics.example'],
      phone: '+971 4 555 0101',
      website: 'https://atlaslogistics.example',
      address: { line1: 'Warehouse 14, Jebel Ali Free Zone', line2: '', city: 'Dubai', state: 'Dubai', country: 'United Arab Emirates', postalCode: '' },
      timeZone: 'Asia/Dubai',
      vip: true,
      planId: 'plan_enterprise',
      planNotes: 'Includes the Jebel Ali and Al Quoz warehouses',
      planStartsOn: planDay(-35),
      planExpiresOn: planDay(330),
      active: true,
      statusChange: null,
      slaPolicyId: null,
      planHistory: joined('Enterprise 360 AMC', 400),
      notes: 'Dispatch runs 24/7. Escalate outages to Ajmal.',
      supportedUsers: 30,
      enforceSupportedUsers: false,
      createdAt: minutesAgo(60 * 24 * 400),
    },
    {
      id: 'cmp_2',
      name: 'Crescent Dental Clinics',
      domains: ['crescentdental.example'],
      phone: '+971 4 555 0202',
      website: null,
      address: { line1: 'Al Wasl Road, Villa 22', line2: 'Jumeirah 1', city: 'Dubai', state: 'Dubai', country: 'United Arab Emirates', postalCode: '' },
      timeZone: 'Asia/Dubai',
      vip: false,
      planId: 'plan_essential',
      planNotes: null,
      planStartsOn: planDay(-300),
      planExpiresOn: planDay(65),
      active: true,
      statusChange: null,
      slaPolicyId: null,
      planHistory: joined('Essential 360 AMC', 300),
      notes: null,
      supportedUsers: 4,
      enforceSupportedUsers: true,
      createdAt: minutesAgo(60 * 24 * 300),
    },
    {
      id: 'cmp_3',
      name: 'Northwind Trading',
      domains: ['northwind.example'],
      phone: '+971 6 555 0303',
      website: 'https://northwind.example',
      address: { line1: 'Office 1203, Al Majaz Tower', line2: '', city: 'Sharjah', state: 'Sharjah', country: 'United Arab Emirates', postalCode: '' },
      timeZone: 'Asia/Dubai',
      vip: false,
      planId: null,
      planNotes: null,
      planStartsOn: null,
      planExpiresOn: null,
      active: true,
      statusChange: null,
      slaPolicyId: 'sla_standard',
      planHistory: [],
      notes: null,
      supportedUsers: null,
      enforceSupportedUsers: false,
      createdAt: minutesAgo(60 * 24 * 200),
    },
    {
      id: 'cmp_4',
      name: 'Bluewave Architects',
      domains: ['bluewave.example'],
      phone: '+971 2 555 0404',
      website: 'https://bluewave.example',
      address: {
        line1: 'Level 9, Al Maryah Tower',
        line2: 'Al Maryah Island',
        city: 'Abu Dhabi',
        state: 'Abu Dhabi',
        country: 'United Arab Emirates',
        postalCode: '',
      },
      timeZone: 'Asia/Dubai',
      vip: true,
      planId: 'plan_enterprise',
      planNotes: null,
      planStartsOn: planDay(-150),
      planExpiresOn: planDay(215),
      active: true,
      statusChange: null,
      slaPolicyId: null,
      planHistory: joined('Enterprise 360 AMC', 150),
      notes: 'Large CAD files – check SharePoint sync limits first.',
      supportedUsers: null,
      enforceSupportedUsers: false,
      createdAt: minutesAgo(60 * 24 * 150),
    },
    {
      id: 'cmp_5',
      name: 'Meridian Hotels',
      domains: ['meridianhotels.example'],
      phone: '+971 4 555 0505',
      website: 'https://meridianhotels.example',
      address: { line1: 'Sheikh Zayed Road', line2: 'Trade Centre 2', city: 'Dubai', state: 'Dubai', country: 'United Arab Emirates', postalCode: '' },
      timeZone: 'Asia/Dubai',
      vip: false,
      planId: 'plan_business',
      planNotes: '2 sites: Trade Centre and Marina',
      planStartsOn: planDay(-90),
      planExpiresOn: planDay(12),
      active: true,
      statusChange: null,
      slaPolicyId: null,
      planHistory: joined('Business 360 AMC', 90),
      notes: null,
      supportedUsers: 3,
      enforceSupportedUsers: false,
      createdAt: minutesAgo(60 * 24 * 90),
    },
  ] as CompanyRec[],

  contacts: [
    {
      id: 'con_1',
      name: 'Ahmed Saleh',
      email: 'ahmed.saleh@atlaslogistics.example',
      otherEmails: [],
      phone: '+971 50 111 0001',
      whatsapp: '+971501110001',
      jobTitle: 'Operations Director',
      companyId: 'cmp_1',
      vip: true,
      createdAt: minutesAgo(60 * 24 * 400),
    },
    {
      id: 'con_2',
      name: 'Maria Lopez',
      email: 'maria.lopez@atlaslogistics.example',
      otherEmails: [],
      phone: null,
      whatsapp: '+971501110002',
      jobTitle: 'Dispatch Supervisor',
      companyId: 'cmp_1',
      vip: false,
      createdAt: minutesAgo(60 * 24 * 380),
    },
    {
      id: 'con_3',
      name: 'Dr. Fatima Noor',
      email: 'fatima@crescentdental.example',
      otherEmails: [],
      phone: '+971 50 222 0001',
      whatsapp: '+971502220001',
      jobTitle: 'Clinic Owner',
      companyId: 'cmp_2',
      vip: true,
      createdAt: minutesAgo(60 * 24 * 300),
    },
    {
      id: 'con_4',
      name: 'Reception Desk',
      email: 'frontdesk@crescentdental.example',
      otherEmails: [],
      phone: '+971 4 555 0202',
      whatsapp: null,
      jobTitle: null,
      companyId: 'cmp_2',
      vip: false,
      createdAt: minutesAgo(60 * 24 * 290),
    },
    {
      id: 'con_5',
      name: 'James Carter',
      email: 'james.carter@northwind.example',
      otherEmails: ['j.carter@gmail.example'],
      phone: '+971 50 333 0001',
      whatsapp: '+971503330001',
      jobTitle: 'Finance Manager',
      companyId: 'cmp_3',
      vip: false,
      createdAt: minutesAgo(60 * 24 * 200),
    },
    {
      id: 'con_6',
      name: 'Aisha Rahman',
      email: 'aisha@bluewave.example',
      otherEmails: [],
      phone: '+971 50 444 0001',
      whatsapp: '+971504440001',
      jobTitle: 'Office Manager',
      companyId: 'cmp_4',
      vip: false,
      createdAt: minutesAgo(60 * 24 * 150),
    },
    {
      id: 'con_7',
      name: 'Tom Becker',
      email: 'tom.becker@bluewave.example',
      otherEmails: [],
      phone: null,
      whatsapp: '+971504440002',
      jobTitle: 'Senior Architect',
      companyId: 'cmp_4',
      vip: false,
      createdAt: minutesAgo(60 * 24 * 140),
    },
    {
      id: 'con_8',
      name: 'Khalid Mansour',
      email: 'khalid@meridianhotels.example',
      otherEmails: [],
      phone: '+971 50 555 0001',
      whatsapp: '+971505550001',
      jobTitle: 'IT Coordinator',
      companyId: 'cmp_5',
      vip: false,
      createdAt: minutesAgo(60 * 24 * 90),
    },
    {
      id: 'con_9',
      name: 'Night Manager',
      email: 'nightmanager@meridianhotels.example',
      otherEmails: [],
      phone: '+971 4 555 0506',
      whatsapp: null,
      jobTitle: null,
      companyId: 'cmp_5',
      vip: false,
      createdAt: minutesAgo(60 * 24 * 80),
    },
    // More contacts per company, so lists, search and pickers have realistic volume
    {
      id: 'con_10',
      name: 'Omar Haddad',
      email: 'omar.haddad@atlaslogistics.example',
      otherEmails: [],
      phone: '+971 50 111 0003',
      whatsapp: '+971501110003',
      jobTitle: 'Warehouse Manager',
      companyId: 'cmp_1',
      vip: false,
      createdAt: minutesAgo(60 * 24 * 360),
    },
    {
      id: 'con_11',
      name: 'Priya Nair',
      email: 'priya.nair@atlaslogistics.example',
      otherEmails: [],
      phone: '+971 50 111 0004',
      whatsapp: '+971501110004',
      jobTitle: 'Fleet Coordinator',
      companyId: 'cmp_1',
      vip: false,
      createdAt: minutesAgo(60 * 24 * 354),
    },
    {
      id: 'con_12',
      name: 'Daniel Brooks',
      email: 'daniel.brooks@atlaslogistics.example',
      otherEmails: [],
      phone: '+971 50 111 0005',
      whatsapp: '+971501110005',
      jobTitle: 'Logistics Analyst',
      companyId: 'cmp_1',
      vip: false,
      createdAt: minutesAgo(60 * 24 * 348),
    },
    {
      id: 'con_13',
      name: 'Layla Hassan',
      email: 'layla.hassan@atlaslogistics.example',
      otherEmails: [],
      phone: null,
      whatsapp: '+971501110006',
      jobTitle: 'HR Officer',
      companyId: 'cmp_1',
      vip: false,
      createdAt: minutesAgo(60 * 24 * 342),
    },
    {
      id: 'con_14',
      name: 'Rashid Al Mazrouei',
      email: 'rashid.mazrouei@atlaslogistics.example',
      otherEmails: [],
      phone: '+971 50 111 0007',
      whatsapp: null,
      jobTitle: 'Chief Financial Officer',
      companyId: 'cmp_1',
      vip: true,
      createdAt: minutesAgo(60 * 24 * 336),
    },
    {
      id: 'con_15',
      name: 'Sunil Varghese',
      email: 'sunil.varghese@atlaslogistics.example',
      otherEmails: [],
      phone: '+971 50 111 0008',
      whatsapp: '+971501110008',
      jobTitle: 'Customs Clearance Lead',
      companyId: 'cmp_1',
      vip: false,
      createdAt: minutesAgo(60 * 24 * 330),
    },
    {
      id: 'con_16',
      name: 'Elena Petrova',
      email: 'elena.petrova@atlaslogistics.example',
      otherEmails: ['elena.petrova@gmail.example'],
      phone: '+971 50 111 0009',
      whatsapp: '+971501110009',
      jobTitle: 'Procurement Officer',
      companyId: 'cmp_1',
      vip: false,
      createdAt: minutesAgo(60 * 24 * 324),
    },
    {
      id: 'con_17',
      name: 'Yusuf Karim',
      email: 'yusuf.karim@atlaslogistics.example',
      otherEmails: [],
      phone: null,
      whatsapp: '+971501110010',
      jobTitle: 'Forklift Team Supervisor',
      companyId: 'cmp_1',
      vip: false,
      createdAt: minutesAgo(60 * 24 * 318),
    },
    {
      id: 'con_18',
      name: 'Grace Mensah',
      email: 'grace.mensah@atlaslogistics.example',
      otherEmails: [],
      phone: '+971 50 111 0011',
      whatsapp: '+971501110011',
      jobTitle: 'Customer Service Lead',
      companyId: 'cmp_1',
      vip: false,
      createdAt: minutesAgo(60 * 24 * 312),
    },
    {
      id: 'con_19',
      name: 'Hamza Qureshi',
      email: 'hamza.qureshi@atlaslogistics.example',
      otherEmails: [],
      phone: '+971 50 111 0012',
      whatsapp: null,
      jobTitle: 'Accounts Assistant',
      companyId: 'cmp_1',
      vip: false,
      createdAt: minutesAgo(60 * 24 * 306),
    },
    {
      id: 'con_20',
      name: 'Nadia Farouk',
      email: 'nadia.farouk@atlaslogistics.example',
      otherEmails: [],
      phone: '+971 50 111 0013',
      whatsapp: '+971501110013',
      jobTitle: 'Executive Assistant',
      companyId: 'cmp_1',
      vip: false,
      createdAt: minutesAgo(60 * 24 * 300),
    },
    {
      id: 'con_21',
      name: 'Dr. Samir Aziz',
      email: 'samir.aziz@crescentdental.example',
      otherEmails: [],
      phone: '+971 50 222 0003',
      whatsapp: '+971502220003',
      jobTitle: 'Orthodontist',
      companyId: 'cmp_2',
      vip: true,
      createdAt: minutesAgo(60 * 24 * 294),
    },
    {
      id: 'con_22',
      name: 'Dr. Hannah Lee',
      email: 'hannah.lee@crescentdental.example',
      otherEmails: [],
      phone: '+971 50 222 0004',
      whatsapp: '+971502220004',
      jobTitle: 'Dental Surgeon',
      companyId: 'cmp_2',
      vip: false,
      createdAt: minutesAgo(60 * 24 * 288),
    },
    {
      id: 'con_23',
      name: 'Mariam Khoury',
      email: 'mariam.khoury@crescentdental.example',
      otherEmails: [],
      phone: '+971 50 222 0005',
      whatsapp: '+971502220005',
      jobTitle: 'Practice Manager',
      companyId: 'cmp_2',
      vip: false,
      createdAt: minutesAgo(60 * 24 * 282),
    },
    {
      id: 'con_24',
      name: 'Joseph Thomas',
      email: 'joseph.thomas@crescentdental.example',
      otherEmails: [],
      phone: null,
      whatsapp: '+971502220006',
      jobTitle: 'Radiology Technician',
      companyId: 'cmp_2',
      vip: false,
      createdAt: minutesAgo(60 * 24 * 276),
    },
    {
      id: 'con_25',
      name: 'Sana Iqbal',
      email: 'sana.iqbal@crescentdental.example',
      otherEmails: [],
      phone: '+971 50 222 0007',
      whatsapp: null,
      jobTitle: 'Dental Nurse',
      companyId: 'cmp_2',
      vip: false,
      createdAt: minutesAgo(60 * 24 * 270),
    },
    {
      id: 'con_26',
      name: 'Ravi Menon',
      email: 'ravi.menon@crescentdental.example',
      otherEmails: [],
      phone: '+971 50 222 0008',
      whatsapp: '+971502220008',
      jobTitle: 'Billing Coordinator',
      companyId: 'cmp_2',
      vip: false,
      createdAt: minutesAgo(60 * 24 * 264),
    },
    {
      id: 'con_27',
      name: 'Dr. Olivia Grant',
      email: 'olivia.grant@crescentdental.example',
      otherEmails: ['olivia.grant@gmail.example'],
      phone: '+971 50 222 0009',
      whatsapp: '+971502220009',
      jobTitle: 'Periodontist',
      companyId: 'cmp_2',
      vip: false,
      createdAt: minutesAgo(60 * 24 * 258),
    },
    {
      id: 'con_28',
      name: 'Noura Saeed',
      email: 'noura.saeed@crescentdental.example',
      otherEmails: [],
      phone: null,
      whatsapp: '+971502220010',
      jobTitle: 'Patient Coordinator',
      companyId: 'cmp_2',
      vip: false,
      createdAt: minutesAgo(60 * 24 * 252),
    },
    {
      id: 'con_29',
      name: "Kevin D'Souza",
      email: 'kevin.dsouza@crescentdental.example',
      otherEmails: [],
      phone: '+971 50 222 0011',
      whatsapp: '+971502220011',
      jobTitle: 'Sterilisation Lead',
      companyId: 'cmp_2',
      vip: false,
      createdAt: minutesAgo(60 * 24 * 246),
    },
    {
      id: 'con_30',
      name: 'Amal Jaber',
      email: 'amal.jaber@crescentdental.example',
      otherEmails: [],
      phone: '+971 50 222 0012',
      whatsapp: null,
      jobTitle: 'Insurance Claims Officer',
      companyId: 'cmp_2',
      vip: false,
      createdAt: minutesAgo(60 * 24 * 240),
    },
    {
      id: 'con_31',
      name: 'Lucas Martin',
      email: 'lucas.martin@northwind.example',
      otherEmails: [],
      phone: '+971 50 333 0003',
      whatsapp: '+971503330003',
      jobTitle: 'Managing Director',
      companyId: 'cmp_3',
      vip: true,
      createdAt: minutesAgo(60 * 24 * 234),
    },
    {
      id: 'con_32',
      name: 'Fatma Yilmaz',
      email: 'fatma.yilmaz@northwind.example',
      otherEmails: [],
      phone: '+971 50 333 0004',
      whatsapp: '+971503330004',
      jobTitle: 'Sales Manager',
      companyId: 'cmp_3',
      vip: false,
      createdAt: minutesAgo(60 * 24 * 228),
    },
    {
      id: 'con_33',
      name: 'Arjun Pillai',
      email: 'arjun.pillai@northwind.example',
      otherEmails: [],
      phone: '+971 50 333 0005',
      whatsapp: '+971503330005',
      jobTitle: 'Inventory Controller',
      companyId: 'cmp_3',
      vip: false,
      createdAt: minutesAgo(60 * 24 * 222),
    },
    {
      id: 'con_34',
      name: 'Chloe Dupont',
      email: 'chloe.dupont@northwind.example',
      otherEmails: [],
      phone: null,
      whatsapp: '+971503330006',
      jobTitle: 'Marketing Executive',
      companyId: 'cmp_3',
      vip: false,
      createdAt: minutesAgo(60 * 24 * 216),
    },
    {
      id: 'con_35',
      name: 'Imran Sheikh',
      email: 'imran.sheikh@northwind.example',
      otherEmails: [],
      phone: '+971 50 333 0007',
      whatsapp: null,
      jobTitle: 'Purchasing Manager',
      companyId: 'cmp_3',
      vip: false,
      createdAt: minutesAgo(60 * 24 * 210),
    },
    {
      id: 'con_36',
      name: 'Hiba Mahmoud',
      email: 'hiba.mahmoud@northwind.example',
      otherEmails: [],
      phone: '+971 50 333 0008',
      whatsapp: '+971503330008',
      jobTitle: 'Accountant',
      companyId: 'cmp_3',
      vip: false,
      createdAt: minutesAgo(60 * 24 * 204),
    },
    {
      id: 'con_37',
      name: 'Victor Ivanov',
      email: 'victor.ivanov@northwind.example',
      otherEmails: ['victor.ivanov@gmail.example'],
      phone: '+971 50 333 0009',
      whatsapp: '+971503330009',
      jobTitle: 'Export Coordinator',
      companyId: 'cmp_3',
      vip: false,
      createdAt: minutesAgo(60 * 24 * 198),
    },
    {
      id: 'con_38',
      name: 'Reem Al Hashimi',
      email: 'reem.hashimi@northwind.example',
      otherEmails: [],
      phone: null,
      whatsapp: '+971503330010',
      jobTitle: 'Office Administrator',
      companyId: 'cmp_3',
      vip: false,
      createdAt: minutesAgo(60 * 24 * 192),
    },
    {
      id: 'con_39',
      name: 'Nathan Cole',
      email: 'nathan.cole@northwind.example',
      otherEmails: [],
      phone: '+971 50 333 0011',
      whatsapp: '+971503330011',
      jobTitle: 'Showroom Supervisor',
      companyId: 'cmp_3',
      vip: false,
      createdAt: minutesAgo(60 * 24 * 186),
    },
    {
      id: 'con_40',
      name: 'Zainab Ali',
      email: 'zainab.ali@northwind.example',
      otherEmails: [],
      phone: '+971 50 333 0012',
      whatsapp: null,
      jobTitle: 'Credit Controller',
      companyId: 'cmp_3',
      vip: false,
      createdAt: minutesAgo(60 * 24 * 180),
    },
    {
      id: 'con_41',
      name: 'Peter Okafor',
      email: 'peter.okafor@northwind.example',
      otherEmails: [],
      phone: '+971 50 333 0013',
      whatsapp: '+971503330013',
      jobTitle: 'Warehouse Clerk',
      companyId: 'cmp_3',
      vip: false,
      createdAt: minutesAgo(60 * 24 * 174),
    },
    {
      id: 'con_42',
      name: 'Sofia Rossi',
      email: 'sofia.rossi@bluewave.example',
      otherEmails: [],
      phone: '+971 50 444 0003',
      whatsapp: '+971504440003',
      jobTitle: 'Principal Architect',
      companyId: 'cmp_4',
      vip: true,
      createdAt: minutesAgo(60 * 24 * 168),
    },
    {
      id: 'con_43',
      name: 'Faisal Al Amiri',
      email: 'faisal.amiri@bluewave.example',
      otherEmails: [],
      phone: '+971 50 444 0004',
      whatsapp: '+971504440004',
      jobTitle: 'Project Director',
      companyId: 'cmp_4',
      vip: false,
      createdAt: minutesAgo(60 * 24 * 162),
    },
    {
      id: 'con_44',
      name: 'Mei Chen',
      email: 'mei.chen@bluewave.example',
      otherEmails: [],
      phone: '+971 50 444 0005',
      whatsapp: '+971504440005',
      jobTitle: 'BIM Coordinator',
      companyId: 'cmp_4',
      vip: false,
      createdAt: minutesAgo(60 * 24 * 156),
    },
    {
      id: 'con_45',
      name: 'Ali Reza',
      email: 'ali.reza@bluewave.example',
      otherEmails: [],
      phone: null,
      whatsapp: '+971504440006',
      jobTitle: 'Interior Designer',
      companyId: 'cmp_4',
      vip: false,
      createdAt: minutesAgo(60 * 24 * 150),
    },
    {
      id: 'con_46',
      name: 'Emma Wilson',
      email: 'emma.wilson@bluewave.example',
      otherEmails: [],
      phone: '+971 50 444 0007',
      whatsapp: null,
      jobTitle: 'Landscape Architect',
      companyId: 'cmp_4',
      vip: false,
      createdAt: minutesAgo(60 * 24 * 144),
    },
    {
      id: 'con_47',
      name: 'Tariq Nasser',
      email: 'tariq.nasser@bluewave.example',
      otherEmails: [],
      phone: '+971 50 444 0008',
      whatsapp: '+971504440008',
      jobTitle: 'CAD Technician',
      companyId: 'cmp_4',
      vip: false,
      createdAt: minutesAgo(60 * 24 * 138),
    },
    {
      id: 'con_48',
      name: 'Divya Sharma',
      email: 'divya.sharma@bluewave.example',
      otherEmails: ['divya.sharma@gmail.example'],
      phone: '+971 50 444 0009',
      whatsapp: '+971504440009',
      jobTitle: 'Studio Coordinator',
      companyId: 'cmp_4',
      vip: false,
      createdAt: minutesAgo(60 * 24 * 132),
    },
    {
      id: 'con_49',
      name: 'Marco Bianchi',
      email: 'marco.bianchi@bluewave.example',
      otherEmails: [],
      phone: null,
      whatsapp: '+971504440010',
      jobTitle: 'Visualisation Artist',
      companyId: 'cmp_4',
      vip: false,
      createdAt: minutesAgo(60 * 24 * 126),
    },
    {
      id: 'con_50',
      name: 'Huda Salem',
      email: 'huda.salem@bluewave.example',
      otherEmails: [],
      phone: '+971 50 444 0011',
      whatsapp: '+971504440011',
      jobTitle: 'Finance Officer',
      companyId: 'cmp_4',
      vip: false,
      createdAt: minutesAgo(60 * 24 * 120),
    },
    {
      id: 'con_51',
      name: 'George Adams',
      email: 'george.adams@bluewave.example',
      otherEmails: [],
      phone: '+971 50 444 0012',
      whatsapp: null,
      jobTitle: 'Site Architect',
      companyId: 'cmp_4',
      vip: false,
      createdAt: minutesAgo(60 * 24 * 114),
    },
    {
      id: 'con_52',
      name: 'Sarah Mitchell',
      email: 'sarah.mitchell@meridianhotels.example',
      otherEmails: [],
      phone: '+971 50 555 0003',
      whatsapp: '+971505550003',
      jobTitle: 'General Manager',
      companyId: 'cmp_5',
      vip: true,
      createdAt: minutesAgo(60 * 24 * 108),
    },
    {
      id: 'con_53',
      name: 'Ahmed Kamal',
      email: 'ahmed.kamal@meridianhotels.example',
      otherEmails: [],
      phone: '+971 50 555 0004',
      whatsapp: '+971505550004',
      jobTitle: 'Front Office Manager',
      companyId: 'cmp_5',
      vip: false,
      createdAt: minutesAgo(60 * 24 * 102),
    },
    {
      id: 'con_54',
      name: 'Rania Haddad',
      email: 'rania.haddad@meridianhotels.example',
      otherEmails: [],
      phone: '+971 50 555 0005',
      whatsapp: '+971505550005',
      jobTitle: 'Revenue Manager',
      companyId: 'cmp_5',
      vip: false,
      createdAt: minutesAgo(60 * 24 * 96),
    },
    {
      id: 'con_55',
      name: 'Vikram Rao',
      email: 'vikram.rao@meridianhotels.example',
      otherEmails: [],
      phone: null,
      whatsapp: '+971505550006',
      jobTitle: 'Chief Engineer',
      companyId: 'cmp_5',
      vip: false,
      createdAt: minutesAgo(60 * 24 * 90),
    },
    {
      id: 'con_56',
      name: 'Julia Novak',
      email: 'julia.novak@meridianhotels.example',
      otherEmails: [],
      phone: '+971 50 555 0007',
      whatsapp: null,
      jobTitle: 'Events Manager',
      companyId: 'cmp_5',
      vip: false,
      createdAt: minutesAgo(60 * 24 * 84),
    },
    {
      id: 'con_57',
      name: 'Hassan Omar',
      email: 'hassan.omar@meridianhotels.example',
      otherEmails: [],
      phone: '+971 50 555 0008',
      whatsapp: '+971505550008',
      jobTitle: 'Executive Housekeeper',
      companyId: 'cmp_5',
      vip: false,
      createdAt: minutesAgo(60 * 24 * 78),
    },
    {
      id: 'con_58',
      name: 'Lina Saab',
      email: 'lina.saab@meridianhotels.example',
      otherEmails: ['lina.saab@gmail.example'],
      phone: '+971 50 555 0009',
      whatsapp: '+971505550009',
      jobTitle: 'HR Director',
      companyId: 'cmp_5',
      vip: false,
      createdAt: minutesAgo(60 * 24 * 72),
    },
    {
      id: 'con_59',
      name: 'Carlos Mendes',
      email: 'carlos.mendes@meridianhotels.example',
      otherEmails: [],
      phone: null,
      whatsapp: '+971505550010',
      jobTitle: 'F&B Manager',
      companyId: 'cmp_5',
      vip: false,
      createdAt: minutesAgo(60 * 24 * 66),
    },
    {
      id: 'con_60',
      name: 'Fiona Walsh',
      email: 'fiona.walsh@meridianhotels.example',
      otherEmails: [],
      phone: '+971 50 555 0011',
      whatsapp: '+971505550011',
      jobTitle: 'Reservations Supervisor',
      companyId: 'cmp_5',
      vip: false,
      createdAt: minutesAgo(60 * 24 * 60),
    },
    {
      id: 'con_61',
      name: 'Bilal Akhtar',
      email: 'bilal.akhtar@meridianhotels.example',
      otherEmails: [],
      phone: '+971 50 555 0012',
      whatsapp: null,
      jobTitle: 'Security Manager',
      companyId: 'cmp_5',
      vip: false,
      createdAt: minutesAgo(60 * 24 * 54),
    },
  ] as ContactRec[],

  statuses: [
    { id: 'st_open', name: 'Open', category: 'open', tone: 'blue', system: true, order: 1 },
    { id: 'st_in_progress', name: 'In progress', category: 'open', tone: 'purple', system: false, order: 2 },
    { id: 'st_pending', name: 'Pending', category: 'pending', tone: 'amber', system: true, order: 3 },
    { id: 'st_awaiting_client', name: 'Awaiting client', category: 'pending', tone: 'orange', system: false, order: 4 },
    { id: 'st_resolved', name: 'Resolved', category: 'resolved', tone: 'green', system: true, order: 5 },
    { id: 'st_closed', name: 'Closed', category: 'closed', tone: 'gray', system: true, order: 6 },
  ] as TicketStatusDef[],

  categories: [
    { id: 'cat_network', name: 'Network & Internet', description: null, order: 1 },
    { id: 'cat_email', name: 'Email & Microsoft 365', description: null, order: 2 },
    { id: 'cat_hardware', name: 'Hardware', description: 'Laptops, desktops, printers, peripherals', order: 3 },
    { id: 'cat_software', name: 'Software', description: null, order: 4 },
    { id: 'cat_server', name: 'Server & Backup', description: null, order: 5 },
    { id: 'cat_access', name: 'Access request', description: 'New users, permissions, password resets', order: 6 },
  ] as Category[],

  tags: [
    { id: 'tag_outage', name: 'outage', tone: 'red' },
    { id: 'tag_onboarding', name: 'onboarding', tone: 'green' },
    { id: 'tag_monitoring', name: 'monitoring', tone: 'teal' },
    { id: 'tag_onsite', name: 'onsite', tone: 'purple' },
    { id: 'tag_billing', name: 'billing', tone: 'amber' },
    { id: 'tag_vpn', name: 'vpn', tone: 'blue' },
  ] as TagRec[],

  views: [
    { id: 'view_all', name: 'All tickets', filters: {}, sort: 'createdAt', order: 'desc', visibility: 'everyone', groupIds: [], ownerId: null, system: true },
    {
      id: 'view_mine',
      name: 'My open tickets',
      filters: { assignees: ['me'], statusCategories: ['open', 'pending'] },
      sort: 'lastActivityAt',
      order: 'desc',
      visibility: 'everyone',
      groupIds: [],
      ownerId: null,
      system: true,
    },
    {
      id: 'view_unassigned',
      name: 'Unassigned',
      filters: { assignees: ['unassigned'], statusCategories: ['open', 'pending'] },
      sort: 'createdAt',
      order: 'asc',
      visibility: 'everyone',
      groupIds: [],
      ownerId: null,
      system: true,
    },
    {
      id: 'view_open',
      name: 'All open tickets',
      filters: { statusCategories: ['open', 'pending'] },
      sort: 'lastActivityAt',
      order: 'desc',
      visibility: 'everyone',
      groupIds: [],
      ownerId: null,
      system: true,
    },
    {
      id: 'view_overdue',
      name: 'Overdue',
      filters: { statusCategories: ['open', 'pending'], sla: 'breached' },
      sort: 'dueAt',
      order: 'asc',
      visibility: 'everyone',
      groupIds: [],
      ownerId: null,
      system: true,
    },
    {
      id: 'view_vip',
      name: 'VIP clients',
      filters: { statusCategories: ['open', 'pending'], vipOnly: true },
      sort: 'priority',
      order: 'desc',
      visibility: 'everyone',
      groupIds: [],
      ownerId: null,
      system: true,
    },
    {
      id: 'view_resolved',
      name: 'Resolved & closed',
      filters: { statusCategories: ['resolved', 'closed'] },
      sort: 'lastActivityAt',
      order: 'desc',
      visibility: 'everyone',
      groupIds: [],
      ownerId: null,
      system: true,
    },
    {
      id: 'view_net_urgent',
      name: 'Network – urgent & high',
      filters: { groupIds: ['grp_network'], priorities: ['urgent', 'high'], statusCategories: ['open', 'pending'] },
      sort: 'priority',
      order: 'desc',
      visibility: 'groups',
      groupIds: ['grp_network'],
      ownerId: 'agt_lead1',
      system: false,
    },
    // Demo saved filters: every role has its own views and sees some shared ones
    {
      id: 'view_atlas_open',
      name: 'Atlas Logistics – open',
      filters: { companyIds: ['cmp_1'], statusCategories: ['open', 'pending'] },
      sort: 'lastActivityAt',
      order: 'desc',
      visibility: 'everyone',
      groupIds: [],
      ownerId: 'agt_admin',
      system: false,
    },
    {
      id: 'view_this_week',
      name: 'Created this week',
      filters: { createdWithin: '7d' },
      sort: 'createdAt',
      order: 'desc',
      visibility: 'private',
      groupIds: [],
      ownerId: 'agt_admin',
      system: false,
    },
    {
      id: 'view_outages_30d',
      name: 'Outages – last 30 days',
      filters: { tags: ['outage'], createdWithin: '30d' },
      sort: 'createdAt',
      order: 'desc',
      visibility: 'groups',
      groupIds: ['grp_network'],
      ownerId: 'agt_lead1',
      system: false,
    },
    {
      id: 'view_net_sla_risk',
      name: 'SLA at risk – Network',
      filters: { groupIds: ['grp_network'], sla: 'at_risk' },
      sort: 'dueAt',
      order: 'asc',
      visibility: 'groups',
      groupIds: ['grp_network'],
      ownerId: 'agt_lead1',
      system: false,
    },
    {
      id: 'view_laptop_rollout',
      name: 'Laptop rollout (child tickets)',
      filters: { hierarchy: 'children', categoryIds: ['cat_hardware'], statusCategories: ['open', 'pending'] },
      sort: 'number',
      order: 'asc',
      visibility: 'groups',
      groupIds: ['grp_desktop'],
      ownerId: 'agt_lead2',
      system: false,
    },
    {
      id: 'view_parents_active',
      name: 'Parent tickets in progress',
      filters: { hierarchy: 'parents', statusCategories: ['open', 'pending'] },
      sort: 'lastActivityAt',
      order: 'desc',
      visibility: 'everyone',
      groupIds: [],
      ownerId: 'agt_lead2',
      system: false,
    },
    {
      id: 'view_awaiting_client',
      name: 'Awaiting client reply',
      filters: { statusCategories: ['pending'] },
      sort: 'lastActivityAt',
      order: 'asc',
      visibility: 'private',
      groupIds: [],
      ownerId: 'agt_lead2',
      system: false,
    },
    {
      id: 'view_my_urgent',
      name: 'My urgent work',
      filters: { assignees: ['me'], priorities: ['urgent', 'high'], statusCategories: ['open', 'pending'] },
      sort: 'priority',
      order: 'desc',
      visibility: 'private',
      groupIds: [],
      ownerId: 'agt_eng1',
      system: false,
    },
    {
      id: 'view_server_monitoring',
      name: 'Server monitoring alerts',
      filters: { groupIds: ['grp_server'], tags: ['monitoring'] },
      sort: 'createdAt',
      order: 'desc',
      visibility: 'groups',
      groupIds: ['grp_server'],
      ownerId: 'agt_eng2',
      system: false,
    },
    {
      id: 'view_hardware_open',
      name: 'Hardware & printers – open',
      filters: { categoryIds: ['cat_hardware'], statusCategories: ['open', 'pending'], hierarchy: 'standalone' },
      sort: 'priority',
      order: 'desc',
      visibility: 'private',
      groupIds: [],
      ownerId: 'agt_eng3',
      system: false,
    },
    {
      id: 'view_chat_today',
      name: 'WhatsApp & chat today',
      filters: { sources: ['whatsapp', 'chat'], createdWithin: 'today' },
      sort: 'createdAt',
      order: 'desc',
      visibility: 'private',
      groupIds: [],
      ownerId: 'agt_eng2',
      system: false,
    },
    {
      id: 'view_m365_access',
      name: 'Access requests – M365',
      filters: { categoryIds: ['cat_access'], groupIds: ['grp_desktop'] },
      sort: 'createdAt',
      order: 'asc',
      visibility: 'groups',
      groupIds: ['grp_desktop'],
      ownerId: 'agt_eng4',
      system: false,
    },
  ] as ViewRec[],

  canned: [
    {
      id: 'cr_1',
      title: 'Acknowledge – we are on it',
      shortcut: 'ack',
      actions: [],
      scope: 'global',
      ownerId: 'agt_admin',
      groupId: null,
      companyId: null,
      updatedAt: minutesAgo(60 * 24 * 10),
      body: 'Hi {{contact.first_name}},\n\nThanks for reaching out. We have logged this as {{ticket.id}} and an engineer is looking into it now. We will update you shortly.',
    },
    {
      id: 'cr_2',
      title: 'Remote session request',
      shortcut: 'remote',
      actions: [],
      scope: 'global',
      ownerId: 'agt_admin',
      groupId: null,
      companyId: null,
      updatedAt: minutesAgo(60 * 24 * 8),
      body: 'Hi {{contact.first_name}},\n\nTo investigate further we need a quick remote session. Please open AnyDesk on your computer and reply with the 9-digit ID shown on screen.',
    },
    {
      id: 'cr_3',
      title: 'VPN reset steps',
      shortcut: 'vpn-reset',
      actions: [],
      scope: 'group',
      ownerId: 'agt_lead1',
      groupId: 'grp_network',
      companyId: null,
      updatedAt: minutesAgo(60 * 24 * 4),
      body: 'Hi {{contact.first_name}},\n\nPlease try the following:\n1. Disconnect FortiClient and quit it from the system tray.\n2. Restart your laptop.\n3. Reconnect using your usual credentials.\n\nIf the issue continues, reply here and we will set up a remote session.',
    },
    {
      id: 'cr_4',
      title: 'Atlas – escalation contact',
      shortcut: 'atlas-escalation',
      actions: [],
      scope: 'company',
      ownerId: 'agt_lead1',
      groupId: null,
      companyId: 'cmp_1',
      updatedAt: minutesAgo(60 * 24 * 3),
      body: 'Hi {{contact.first_name}},\n\nAs this affects dispatch, we have escalated it to our team lead. You can also reach the on-call engineer on +971 50 100 0002.',
    },
    {
      id: 'cr_5',
      title: 'My closing note',
      shortcut: 'sara',
      actions: [],
      scope: 'personal',
      ownerId: 'agt_eng1',
      groupId: null,
      companyId: null,
      updatedAt: minutesAgo(60 * 24 * 2),
      body: 'Glad this is sorted, {{contact.first_name}}! I will mark {{ticket.id}} as resolved. Just reply to this email if anything comes up again.',
    },
    {
      id: 'cr_6',
      title: 'Resolved – please confirm',
      shortcut: 'resolved',
      actions: [],
      scope: 'global',
      ownerId: 'agt_admin',
      groupId: null,
      companyId: null,
      updatedAt: minutesAgo(60 * 24 * 6),
      body: 'Hi {{contact.first_name}},\n\nWe believe this is now resolved. Could you please confirm everything is working on your side? The ticket will close automatically in 3 days if we do not hear back.',
    },
    {
      id: 'cr_7',
      title: 'Waiting on client',
      shortcut: 'waiting',
      scope: 'global',
      ownerId: 'agt_admin',
      groupId: null,
      companyId: null,
      updatedAt: minutesAgo(60 * 24 * 5),
      body: 'Hi {{contact.first_name}},\n\nWe need a little more information to continue with {{ticket.id}}. Could you reply with a screenshot of the error and the time it happened? We have paused the ticket until we hear from you.',
      actions: [{ type: 'set_status', statusId: 'st_awaiting_client' }],
    },
    {
      id: 'cr_8',
      title: 'Escalate to Network',
      shortcut: 'escalate-network',
      scope: 'global',
      ownerId: 'agt_admin',
      groupId: null,
      companyId: null,
      updatedAt: minutesAgo(60 * 24 * 3),
      body: '',
      actions: [
        { type: 'assign_group', groupId: 'grp_network' },
        { type: 'set_priority', priority: 'high' },
        {
          type: 'add_note',
          body: 'Escalated to the Network team: first-line checks are done and the issue looks network-related (VPN, Wi-Fi, firewall or ISP).',
        },
      ],
    },
    {
      id: 'cr_9',
      title: 'Resolve – VPN fixed',
      shortcut: 'vpn-fixed',
      scope: 'group',
      ownerId: 'agt_lead1',
      groupId: 'grp_network',
      companyId: null,
      updatedAt: minutesAgo(60 * 24),
      body: 'Hi {{contact.first_name}},\n\nThe VPN connection is working again after we reset your FortiClient profile. We will mark {{ticket.id}} as resolved. Reply here if it drops again.',
      actions: [
        { type: 'set_status', statusId: 'st_resolved' },
        { type: 'add_tags', tags: ['vpn'] },
      ],
    },
  ] as CannedRec[],

  routing: [
    { groupId: 'grp_network', enabled: true, respectCapacity: true, pointer: null },
    { groupId: 'grp_desktop', enabled: true, respectCapacity: true, pointer: null },
    { groupId: 'grp_server', enabled: true, respectCapacity: true, pointer: null },
  ] as RoutingRec[],

  tickets: [] as TicketRec[],
  conversations: [] as ConversationItem[],
  files: [] as FileRec[],
  activity: [] as ActivityEvent[],
  notifications: [] as NotificationRec[],
  onboardingLinks: [] as OnboardingLinkRec[],
  onboardingSubmissions: [] as OnboardingSubmissionRec[],
  nextOnboardingNumber: 1001,
  clientUpdateLinks: [] as ClientUpdateLinkRec[],
  clientUpdateRequests: [] as ClientUpdateRequestRec[],
  nextClientUpdateNumber: 1001,
  timeEntries: [] as TimeEntry[],
  /** agentId -> running time entry id */
  runningTimers: new Map<ID, ID>(),
  /** session token -> agentId */
  sessions: new Map<string, SessionRec>(),
  nextTicketNumber: 10401,
};

// ---------------------------------------------------------------------------
// Ticket seed (built by tickets.ts at start-up so the same rules apply)
// ---------------------------------------------------------------------------

export interface SeedTicket {
  subject: string;
  body: string;
  source: Source;
  priority: Priority;
  statusId: ID;
  requesterId: ID;
  groupId: ID;
  categoryId: ID;
  assigneeId: ID | null;
  minutesAgo: number;
  tags?: string[];
  /** [who, text, minutes after creation] */
  thread?: ['agent' | 'contact' | 'private' | 'public', string, number][];
}

export const seedTickets: SeedTicket[] = [
  {
    subject: 'Whole warehouse office lost internet connection',
    body: 'Hi team,\n\nNone of the PCs in the Jebel Ali warehouse office can reach the internet since this morning. The router lights look normal. Dispatch is stuck, please treat as urgent.\n\nAhmed',
    source: 'email',
    priority: 'urgent',
    statusId: 'st_open',
    requesterId: 'con_1',
    groupId: 'grp_network',
    categoryId: 'cat_network',
    assigneeId: 'agt_eng1',
    minutesAgo: 14,
    tags: ['outage'],
  },
  {
    subject: 'VPN keeps disconnecting every 10 minutes',
    body: 'Salam, my VPN drops every 10 minutes when I work from home. Already restarted the laptop twice.',
    source: 'whatsapp',
    priority: 'high',
    statusId: 'st_in_progress',
    requesterId: 'con_2',
    groupId: 'grp_network',
    categoryId: 'cat_network',
    assigneeId: 'agt_eng1',
    minutesAgo: 120,
    thread: [
      ['agent', 'Hi Maria, thanks for reporting this. Are you on FortiClient or the Windows built-in VPN?', 20],
      ['contact', 'FortiClient, version 7.2 I think.', 34],
      ['private', 'Likely the DPD timeout on the firewall profile. Checking with Rinshin before changing it.', 40],
    ],
  },
  {
    subject: 'X-ray imaging PC cannot save to the server share',
    body: 'Dr. Noor here. The imaging workstation in room 2 says "access denied" when saving scans to the S: drive. Patients are waiting.',
    source: 'whatsapp',
    priority: 'urgent',
    statusId: 'st_open',
    requesterId: 'con_3',
    groupId: 'grp_server',
    categoryId: 'cat_server',
    assigneeId: 'agt_eng2',
    minutesAgo: 28,
  },
  {
    subject: 'New starter laptop setup – Monday',
    body: 'Hello,\n\nWe have a new receptionist starting Monday. Please prepare a laptop with Microsoft 365, the booking system and the shared printer.\n\nThanks',
    source: 'email',
    priority: 'medium',
    statusId: 'st_awaiting_client',
    requesterId: 'con_4',
    groupId: 'grp_desktop',
    categoryId: 'cat_access',
    assigneeId: 'agt_lead2',
    minutesAgo: 60 * 26,
    tags: ['onboarding'],
    thread: [['agent', 'Noted. Could you share the new starter’s full name and preferred email format?', 45]],
  },
  {
    subject: 'Printer on 2nd floor shows paper jam but no paper inside',
    body: 'The HP printer near accounts keeps saying paper jam. We opened every tray and there is nothing inside.',
    source: 'chat',
    priority: 'low',
    statusId: 'st_open',
    requesterId: 'con_5',
    groupId: 'grp_desktop',
    categoryId: 'cat_hardware',
    assigneeId: 'agt_eng3',
    minutesAgo: 190,
  },
  {
    subject: 'Backup job failed last night on FILESRV01',
    body: 'Automated alert: Veeam job "Nightly-FILESRV01" finished with status Failed. Error: insufficient space on repository.',
    source: 'email',
    priority: 'high',
    statusId: 'st_in_progress',
    requesterId: 'con_6',
    groupId: 'grp_server',
    categoryId: 'cat_server',
    assigneeId: 'agt_eng2',
    minutesAgo: 420,
    tags: ['monitoring'],
    thread: [['agent', 'Looking into the repository usage now, will update shortly.', 25]],
  },
  {
    subject: 'Cannot open AutoCAD files from SharePoint',
    body: 'Since yesterday, opening DWG files from the project SharePoint library gives a sync error.',
    source: 'email',
    priority: 'medium',
    statusId: 'st_open',
    requesterId: 'con_7',
    groupId: 'grp_desktop',
    categoryId: 'cat_software',
    assigneeId: 'agt_lead2',
    minutesAgo: 310,
  },
  {
    subject: 'Guest Wi-Fi down in hotel lobby',
    body: 'Guests are complaining that the lobby Wi-Fi shows connected but there is no internet.',
    source: 'whatsapp',
    priority: 'high',
    statusId: 'st_open',
    requesterId: 'con_9',
    groupId: 'grp_network',
    categoryId: 'cat_network',
    assigneeId: null,
    minutesAgo: 45,
  },
  {
    subject: 'Add two users to the finance shared mailbox',
    body: 'Please give Khalid and Mona full access to the finance@ shared mailbox.',
    source: 'email',
    priority: 'low',
    statusId: 'st_open',
    requesterId: 'con_8',
    groupId: 'grp_desktop',
    categoryId: 'cat_access',
    assigneeId: 'agt_eng3',
    minutesAgo: 60 * 20,
  },
  {
    subject: 'Outlook asks for password repeatedly',
    body: 'Outlook on my laptop keeps prompting for my password even though I typed it correctly.',
    source: 'chat',
    priority: 'medium',
    statusId: 'st_open',
    requesterId: 'con_5',
    groupId: 'grp_desktop',
    categoryId: 'cat_email',
    assigneeId: 'agt_eng1',
    minutesAgo: 150,
    thread: [
      ['agent', 'Hi James, can you check whether you can sign in at outlook.office.com with the same password?', 10],
      ['contact', 'Yes, that works fine.', 18],
    ],
  },
  {
    subject: 'Firewall firmware update window',
    body: 'Can we schedule the FortiGate firmware update for this weekend? Please confirm the downtime.',
    source: 'email',
    priority: 'low',
    statusId: 'st_pending',
    requesterId: 'con_1',
    groupId: 'grp_network',
    categoryId: 'cat_network',
    assigneeId: 'agt_lead1',
    minutesAgo: 60 * 48,
    thread: [
      ['agent', 'Proposed Saturday 22:00–23:00. Waiting for your approval.', 120],
      ['public', 'Change approved internally. Maintenance notice sent to Atlas dispatch.', 180],
    ],
  },
  {
    subject: 'Hyper-V host high CPU',
    body: 'Monitoring shows HV-02 at 95% CPU for the past hour.',
    source: 'email',
    priority: 'high',
    statusId: 'st_open',
    requesterId: 'con_6',
    groupId: 'grp_server',
    categoryId: 'cat_server',
    assigneeId: 'agt_lead1',
    minutesAgo: 75,
    tags: ['monitoring'],
  },
  {
    subject: 'Phone system voicemail not emailing',
    body: 'Voicemails are no longer arriving in our inbox as attachments.',
    source: 'phone',
    priority: 'medium',
    statusId: 'st_resolved',
    requesterId: 'con_4',
    groupId: 'grp_desktop',
    categoryId: 'cat_email',
    assigneeId: 'agt_eng1',
    minutesAgo: 60 * 30,
    thread: [
      ['agent', 'The SMTP relay password had expired and is now updated. Could you leave a test voicemail?', 60],
      ['contact', 'Test received, thank you!', 90],
    ],
  },
  {
    subject: 'Laptop very slow after Windows update',
    body: 'My laptop has been extremely slow since yesterday’s update.',
    source: 'whatsapp',
    priority: 'medium',
    statusId: 'st_open',
    requesterId: 'con_7',
    groupId: 'grp_desktop',
    categoryId: 'cat_hardware',
    assigneeId: null,
    minutesAgo: 18,
  },
  {
    subject: 'Request quote for 5 new laptops',
    body: 'Could you send us a quote for 5 business laptops for the new design team?',
    source: 'email',
    priority: 'low',
    statusId: 'st_closed',
    requesterId: 'con_6',
    groupId: 'grp_desktop',
    categoryId: 'cat_hardware',
    assigneeId: 'agt_lead2',
    minutesAgo: 60 * 24 * 6,
    tags: ['billing'],
    thread: [['agent', 'Quote attached. Valid for 14 days.', 240]],
  },
  {
    subject: 'Internet down at warehouse',
    body: 'Internet is not working at the warehouse, please check urgently.',
    source: 'whatsapp',
    priority: 'high',
    statusId: 'st_open',
    requesterId: 'con_2',
    groupId: 'grp_network',
    categoryId: 'cat_network',
    assigneeId: null,
    minutesAgo: 10,
  },
];

export const inboundTemplates: { subject: string; body: string; priority: Priority; source: Source }[] = [
  {
    subject: 'Emails bouncing back for external recipients',
    body: 'Emails to external addresses bounce with a 550 error since an hour ago.',
    priority: 'high',
    source: 'email',
  },
  { subject: 'Need access to the HR folder', body: 'Please grant me read access to the HR folder on the file server.', priority: 'low', source: 'email' },
  { subject: 'Teams calls dropping', body: 'Teams calls drop after about 5 minutes for everyone in our branch.', priority: 'high', source: 'whatsapp' },
  { subject: 'Server room temperature alert', body: 'The temperature sensor in the server room reports 31°C.', priority: 'urgent', source: 'email' },
  { subject: 'Scanner not sending to email', body: 'The Ricoh scanner stopped sending scans to email.', priority: 'medium', source: 'chat' },
  {
    subject: 'Password reset for locked account',
    body: 'I locked myself out after too many attempts. Please reset my password.',
    priority: 'medium',
    source: 'whatsapp',
  },
];

export const clientFollowUps = [
  'Any update on this, please?',
  'I tried that, still the same issue.',
  'Thanks, it is working now.',
  'Can someone call me? It is getting urgent.',
];
