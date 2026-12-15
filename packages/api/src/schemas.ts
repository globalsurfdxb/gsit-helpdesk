/**
 * Input validation shared by the web forms and the API (mock today, NestJS later),
 * so a form shows exactly the errors the server would return.
 */
import { z } from 'zod';
import { timeZoneSchema } from './business-hours';
import { MAX_SUPPORTED_USERS, normalizeWebsite } from './companies';
import { ALL_PERMISSIONS, type Permission } from './permissions';
import {
  ATTACHMENT_LIMITS,
  AVAILABILITIES,
  CANNED_SCOPES,
  MAX_CANNED_ACTIONS,
  MAX_ONBOARDING_CONTACTS,
  ONBOARDING_EXPIRY_DAYS,
  ONBOARDING_SUBMISSION_STATUSES,
  HIERARCHIES,
  PRIORITIES,
  SORT_FIELDS,
  SOURCES,
  STATUS_CATEGORIES,
  TONES,
  VIEW_VISIBILITIES,
} from './types';

const text = (label: string, max: number) =>
  z
    .string({ error: `${label} is required` })
    .trim()
    .min(1, { error: `${label} is required` })
    .max(max, { error: `${label} must be ${max} characters or fewer` });

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .transform((v) => v || null)
    .nullable()
    .optional();

const email = z.email({ error: 'Enter a valid email address' }).trim().toLowerCase();
const phone = z
  .string()
  .trim()
  .regex(/^\+?[\d\s-]{7,20}$/, { error: 'Enter a valid phone number, e.g. +971 50 123 4567' });
const optionalPhone = z.union([phone, z.literal('').transform(() => null), z.null()]).optional();
const permission = z.enum(ALL_PERMISSIONS as [Permission, ...Permission[]]);
const id = z.string().min(1);

// ---------------------------------------------------------------------------
// Auth and profile
// ---------------------------------------------------------------------------

export const loginSchema = z.object({
  email,
  password: z.string().min(1, { error: 'Enter your password' }),
});
export type LoginInput = z.infer<typeof loginSchema>;

export const profileSchema = z.object({
  name: text('Name', 80),
  phone: optionalPhone,
  jobTitle: optionalText(80),
  signatureOnReply: z.boolean(),
});
export type ProfileInput = z.infer<typeof profileSchema>;

/** Own availability (PATCH /me/availability) or an agent's, set by an admin (PATCH /agents/:id/availability). */
export const availabilitySchema = z
  .object({
    availability: z.enum(AVAILABILITIES),
    /** Return date while on leave; omit or null for no end date */
    leaveUntil: z.iso.datetime({ offset: true, error: 'Enter a valid date' }).nullable().optional(),
  })
  .refine((a) => !a.leaveUntil || a.availability === 'on_leave', { error: 'A return date is only used when on leave', path: ['leaveUntil'] })
  .refine((a) => !a.leaveUntil || new Date(a.leaveUntil).getTime() > Date.now(), { error: 'Choose a date in the future', path: ['leaveUntil'] });
export type AvailabilityInput = z.input<typeof availabilitySchema>;

// ---------------------------------------------------------------------------
// Tickets
// ---------------------------------------------------------------------------

export const ticketFiltersSchema = z.object({
  q: z.string().trim().max(200).optional(),
  statusIds: z.array(id).optional(),
  statusCategories: z.array(z.enum(STATUS_CATEGORIES)).optional(),
  priorities: z.array(z.enum(PRIORITIES)).optional(),
  sources: z.array(z.enum(SOURCES)).optional(),
  assignees: z.array(id).optional(),
  groupIds: z.array(id).optional(),
  companyIds: z.array(id).optional(),
  categoryIds: z.array(id).optional(),
  tags: z.array(z.string()).optional(),
  vipOnly: z.boolean().optional(),
  sla: z.enum(['breached', 'at_risk', 'due_today']).optional(),
  createdWithin: z.enum(['today', '7d', '30d', '90d']).optional(),
  hierarchy: z.enum(HIERARCHIES).optional(),
  parentId: id.optional(),
});

export const ticketListQuerySchema = ticketFiltersSchema.extend({
  sort: z.enum(SORT_FIELDS).optional(),
  order: z.enum(['asc', 'desc']).optional(),
  page: z.coerce.number().int().min(1).optional(),
  pageSize: z.coerce.number().int().min(1).max(100).optional(),
});

const newRequester = z
  .object({
    name: text('Contact name', 80),
    email: z.union([email, z.literal('')]).optional(),
    phone: z.union([phone, z.literal('')]).optional(),
  })
  .refine((c) => c.email || c.phone, { error: 'Add an email or phone number', path: ['email'] });

export const createTicketSchema = z
  .object({
    requesterId: id.optional(),
    requester: newRequester.optional(),
    subject: text('Subject', 200),
    description: text('Description', 20000),
    source: z.enum(SOURCES),
    statusId: id.optional(),
    priority: z.enum(PRIORITIES),
    categoryId: id.nullable().optional(),
    groupId: id.nullable().optional(),
    /** Omit to let round-robin assign the ticket; null keeps it unassigned */
    assigneeId: id.nullable().optional(),
    tags: z.array(z.string().trim().min(1).max(40)).max(20).optional(),
    cc: z.array(email).max(20).optional(),
    externalRef: z.object({ source: z.enum(['chat', 'monitoring', 'other']), id: text('Reference', 100), url: z.url().optional() }).optional(),
    /** Chat transcript to keep as the first conversation items */
    transcript: z
      .array(
        z
          .object({
            from: z.enum(['client', 'agent']),
            authorName: text('Author', 80),
            /** Empty for a message that only carried files */
            body: z.string().trim().max(5000, { error: 'Message must be 5000 characters or fewer' }).default(''),
            sentAt: z.iso.datetime(),
            /** Files uploaded through POST /integration/files for this ticket (GS Chat only) */
            attachmentIds: z.array(id).max(ATTACHMENT_LIMITS.maxFiles).optional(),
            /** Files that stayed in the chat, shown on the message with the reason */
            missingAttachments: z
              .array(z.object({ name: text('File name', 200), reason: text('Reason', 200) }))
              .max(ATTACHMENT_LIMITS.maxFiles)
              .optional(),
          })
          .refine((l) => l.body || l.attachmentIds?.length || l.missingAttachments?.length, { error: 'Message is required', path: ['body'] }),
      )
      .max(500)
      .optional(),
  })
  .refine((t) => t.requesterId || t.requester, { error: 'Choose a contact', path: ['requesterId'] });
export type CreateTicketInput = z.input<typeof createTicketSchema>;

/** The properties panel. Every field is optional; only sent fields change. */
export const updateTicketSchema = z.object({
  statusId: id.optional(),
  priority: z.enum(PRIORITIES).optional(),
  categoryId: id.nullable().optional(),
  groupId: id.nullable().optional(),
  assigneeId: id.nullable().optional(),
  requesterId: id.optional(),
  tags: z.array(z.string().trim().min(1).max(40)).max(20).optional(),
  cc: z.array(email).max(20).optional(),
});
export type UpdateTicketInput = z.input<typeof updateTicketSchema>;

export const conversationSchema = z
  .object({
    kind: z.enum(['reply', 'note_private', 'note_public']),
    body: text('Message', 50000),
    to: z.array(email).max(20).optional(),
    cc: z.array(email).max(20).optional(),
    bcc: z.array(email).max(20).optional(),
    subject: z.string().trim().max(250).optional(),
    /** Agents to notify on a note */
    notify: z.array(id).max(20).optional(),
    /** Files uploaded with POST /files */
    attachmentIds: z
      .array(id)
      .max(ATTACHMENT_LIMITS.maxFiles, { error: `Attach up to ${ATTACHMENT_LIMITS.maxFiles} files` })
      .optional(),
    /** One of the agent's saved signatures to add below a reply; null or omitted for none */
    signatureId: z.string().min(1).nullable().optional(),
  })
  .refine((m) => m.kind !== 'reply' || (m.to?.length ?? 0) > 0, { error: 'Add at least one recipient', path: ['to'] });
export type ConversationInput = z.input<typeof conversationSchema>;

export const mergeSchema = z.object({
  primaryId: id,
  secondaryIds: z.array(id).min(1, { error: 'Choose at least one ticket to merge' }).max(20),
});
export type MergeInput = z.infer<typeof mergeSchema>;

/** One child ticket. Fields left out are copied from the parent. */
export const childTicketSchema = z.object({
  subject: text('Subject', 200),
  description: text('Description', 20000),
  priority: z.enum(PRIORITIES).optional(),
  categoryId: id.nullable().optional(),
  groupId: id.nullable().optional(),
  /** Omit to use `assignees` (or leave unassigned); null keeps it unassigned */
  assigneeId: id.nullable().optional(),
});
export type ChildTicketInput = z.input<typeof childTicketSchema>;

export const MAX_CHILDREN_PER_REQUEST = 100;

export const createChildrenSchema = z.object({
  items: z
    .array(childTicketSchema)
    .min(1, { error: 'Add at least one child ticket' })
    .max(MAX_CHILDREN_PER_REQUEST, { error: `Create at most ${MAX_CHILDREN_PER_REQUEST} child tickets at a time` }),
  /** Agents to share the children between, in order (round-robin) */
  assignees: z.array(id).max(50).optional(),
});
export type CreateChildrenInput = z.input<typeof createChildrenSchema>;

export const linkChildSchema = z.object({ ticketId: id });
export type LinkChildInput = z.infer<typeof linkChildSchema>;

export const bulkUpdateSchema = z.object({
  ids: z.array(id).min(1).max(500),
  changes: updateTicketSchema.pick({ statusId: true, priority: true, groupId: true, assigneeId: true }).extend({
    addTags: z.array(z.string().trim().min(1).max(40)).max(20).optional(),
  }),
});
export type BulkUpdateInput = z.input<typeof bulkUpdateSchema>;

export const EXPORT_COLUMNS = {
  displayId: 'Ticket ID',
  subject: 'Subject',
  status: 'Status',
  priority: 'Priority',
  source: 'Source',
  category: 'Category',
  tags: 'Tags',
  requester: 'Contact',
  requesterEmail: 'Contact email',
  company: 'Company',
  vip: 'VIP',
  assignee: 'Agent',
  group: 'Group',
  createdAt: 'Created',
  lastActivityAt: 'Last activity',
  firstResponseDue: 'First response due',
  resolutionDue: 'Resolution due',
  slaState: 'SLA state',
  timeLogged: 'Time logged (h)',
  billableTime: 'Billable time (h)',
} as const;
export type ExportColumn = keyof typeof EXPORT_COLUMNS;
const exportColumns = Object.keys(EXPORT_COLUMNS) as [ExportColumn, ...ExportColumn[]];

export const exportSchema = z.object({
  /** Export these tickets, or every ticket matching the query */
  ids: z.array(id).max(5000).optional(),
  query: ticketFiltersSchema.extend({ sort: z.enum(SORT_FIELDS).optional(), order: z.enum(['asc', 'desc']).optional() }).optional(),
  columns: z.array(z.enum(exportColumns)).min(1, { error: 'Choose at least one column' }),
  format: z.enum(['xlsx', 'csv']),
});
export type ExportInput = z.infer<typeof exportSchema>;

export const manualTimeSchema = z.object({
  durationSeconds: z
    .number()
    .int()
    .min(60, { error: 'Enter at least 1 minute' })
    .max(24 * 3600, { error: 'Enter 24 hours or less' }),
  startedAt: z.iso.datetime().optional(),
  billable: z.boolean(),
  note: text('Note', 500),
});
export type ManualTimeInput = z.infer<typeof manualTimeSchema>;

// ---------------------------------------------------------------------------
// Saved views
// ---------------------------------------------------------------------------

export const savedViewSchema = z
  .object({
    name: text('Name', 60),
    filters: ticketFiltersSchema,
    sort: z.enum(SORT_FIELDS),
    order: z.enum(['asc', 'desc']),
    visibility: z.enum(VIEW_VISIBILITIES),
    groupIds: z.array(id),
  })
  .refine((v) => v.visibility !== 'groups' || v.groupIds.length > 0, { error: 'Choose at least one group', path: ['groupIds'] });
export type SavedViewInput = z.infer<typeof savedViewSchema>;

// ---------------------------------------------------------------------------
// Clients
// ---------------------------------------------------------------------------

export const addressSchema = z.object({
  line1: z.string().trim().max(120),
  line2: z.string().trim().max(120),
  city: z.string().trim().max(60),
  state: z.string().trim().max(60),
  country: z.string().trim().max(60),
  postalCode: z.string().trim().max(20),
});

const domains = z
  .array(
    z
      .string()
      .trim()
      .toLowerCase()
      .regex(/^[a-z0-9.-]+\.[a-z]{2,}$/, { error: 'Enter domains like example.com' }),
  )
  .max(10, { error: 'Add up to 10 domains' });
/** "example.com" is fine: https:// is added when no scheme was typed */
const website = z
  .union([
    z.literal('').transform(() => null),
    z.null(),
    z
      .string()
      .trim()
      .min(1)
      .max(200)
      .transform(normalizeWebsite)
      .pipe(z.url({ protocol: /^https?$/, hostname: z.regexes.domain, error: 'Enter a website, e.g. example.com' })),
  ])
  .optional();

const userCountNumber = z
  .number({ error: 'Enter a whole number' })
  .int({ error: 'Enter a whole number' })
  .min(1, { error: 'Enter at least 1' })
  .max(MAX_SUPPORTED_USERS, { error: `Enter ${MAX_SUPPORTED_USERS.toLocaleString('en-GB')} or fewer` });
const userCountText = z.string().trim().regex(/^\d+$/, { error: 'Enter a whole number' }).transform(Number).pipe(userCountNumber);
/** Supported users: a whole number, or empty for no agreed number */
const optionalUserCount = z
  .union([z.literal('').transform(() => null), z.null(), userCountNumber, userCountText], { error: 'Enter a whole number' })
  .optional();
/** On the onboarding form the client must say how many people we support */
const requiredUserCount = z.union([userCountNumber, userCountText], { error: 'Enter how many people we will support' });

const planDate = z.union([z.iso.date({ error: 'Enter a valid date' }), z.literal('').transform(() => null), z.null()]).optional();

export const companySchema = z
  .object({
    name: text('Company name', 120),
    domains,
    phone: optionalPhone,
    website,
    address: addressSchema,
    /** SLA clocks count business hours in this zone; when left out, the address country decides (Dubai if unknown) */
    timeZone: timeZoneSchema.optional(),
    vip: z.boolean(),
    planId: id.nullable(),
    planNotes: optionalText(200),
    /** Plan term (YYYY-MM-DD). After the expiry date the company is blocked from raising tickets until renewed. */
    planStartsOn: planDate,
    planExpiresOn: planDate,
    /** Required without a plan; with a plan, only to override the plan's policy */
    slaPolicyId: id.nullable(),
    notes: optionalText(2000),
    /** How many people at the company we support; empty for no agreed number */
    supportedUsers: optionalUserCount,
    /** Refuse contacts beyond supportedUsers (otherwise they are allowed after a warning) */
    enforceSupportedUsers: z.boolean().optional(),
  })
  .refine((c) => c.planId || c.slaPolicyId, { error: 'Choose a plan or an SLA policy', path: ['slaPolicyId'] })
  .refine((c) => !c.planStartsOn || !c.planExpiresOn || c.planExpiresOn > c.planStartsOn, {
    error: 'The expiry date must be after the start date',
    path: ['planExpiresOn'],
  });
export type CompanyInput = z.input<typeof companySchema>;

/** Activate or deactivate a company by hand */
export const companyActiveSchema = z
  .object({
    active: z.boolean(),
    reason: optionalText(200),
  })
  .strict();
export type CompanyActiveInput = z.input<typeof companyActiveSchema>;

/** Deleting a company needs the typed phrase "sudo delete <company name>"; the server checks it too */
export const deleteCompanySchema = z.object({ confirm: z.string().max(200) }).strict();
export type DeleteCompanyInput = z.input<typeof deleteCompanySchema>;

export const contactSchema = z
  .object({
    name: text('Name', 80),
    email: z.string({ error: 'Enter an email address' }).trim().min(1, { error: 'Enter an email address' }).pipe(email),
    otherEmails: z.array(email).max(5),
    phone: optionalPhone,
    whatsapp: optionalPhone,
    jobTitle: optionalText(80),
    companyId: id.nullable(),
    vip: z.boolean(),
  })
  .refine((c) => !c.otherEmails.includes(c.email), { error: 'Other emails can’t repeat the main email', path: ['otherEmails'] })
  .refine((c) => new Set(c.otherEmails).size === c.otherEmails.length, { error: 'Each email can be added once', path: ['otherEmails'] });
export type ContactInput = z.input<typeof contactSchema>;

// ---------------------------------------------------------------------------
// Admin: fields, canned responses, agents, roles, groups
// ---------------------------------------------------------------------------

export const statusSchema = z.object({
  name: text('Name', 40),
  category: z.enum(STATUS_CATEGORIES),
  tone: z.enum(TONES),
});
export type StatusInput = z.infer<typeof statusSchema>;

export const categorySchema = z.object({
  name: text('Name', 60),
  description: optionalText(200),
});
export type CategoryInput = z.input<typeof categorySchema>;

export const tagSchema = z.object({
  name: text('Name', 40),
  tone: z.enum(TONES),
});
export type TagInput = z.infer<typeof tagSchema>;

const tagList = z.array(z.string().trim().min(1).max(40)).min(1, { error: 'Add at least one tag' }).max(20);

/** One ticket change run by a macro. */
export const cannedActionSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('set_status'), statusId: z.string({ error: 'Choose a status' }).min(1, { error: 'Choose a status' }) }),
  z.object({ type: z.literal('set_priority'), priority: z.enum(PRIORITIES, { error: 'Choose a priority' }) }),
  z.object({ type: z.literal('add_tags'), tags: tagList }),
  z.object({ type: z.literal('remove_tags'), tags: tagList }),
  z.object({ type: z.literal('assign_agent'), agentId: id.nullable() }),
  z.object({ type: z.literal('assign_group'), groupId: z.string({ error: 'Choose a group' }).min(1, { error: 'Choose a group' }) }),
  z.object({ type: z.literal('add_note'), body: text('Note', 10000) }),
]);

export const cannedResponseSchema = z
  .object({
    title: text('Title', 80),
    shortcut: z
      .string()
      .trim()
      .toLowerCase()
      .min(2, { error: 'Shortcut needs at least 2 characters' })
      .max(30)
      .regex(/^[a-z0-9][a-z0-9_-]*$/, { error: 'Use letters, numbers, - and _ only' }),
    /** Optional on a macro that only runs actions */
    body: z.string().trim().max(10000, { error: 'Response must be 10000 characters or fewer' }).default(''),
    actions: z
      .array(cannedActionSchema)
      .max(MAX_CANNED_ACTIONS, { error: `Add up to ${MAX_CANNED_ACTIONS} actions` })
      .default([]),
    scope: z.enum(CANNED_SCOPES),
    groupId: id.nullable().optional(),
    companyId: id.nullable().optional(),
  })
  .refine((c) => c.body || c.actions.length > 0, { error: 'Write a message or add an action', path: ['body'] })
  .refine((c) => c.scope !== 'group' || c.groupId, { error: 'Choose a group', path: ['groupId'] })
  .refine((c) => c.scope !== 'company' || c.companyId, { error: 'Choose a company', path: ['companyId'] });
export type CannedResponseInput = z.input<typeof cannedResponseSchema>;

export const agentSchema = z.object({
  name: text('Name', 80),
  email,
  phone: optionalPhone,
  jobTitle: optionalText(80),
  roleId: id,
  groupIds: z.array(id),
  active: z.boolean(),
  maxOpenTickets: z.number().int().min(1, { error: 'Minimum 1' }).max(200),
  permissionOverrides: z.object({ grant: z.array(permission), deny: z.array(permission) }),
});
export type AgentInput = z.input<typeof agentSchema>;

export const roleSchema = z.object({
  name: text('Role name', 40),
  description: z.string().trim().max(200),
  permissions: z.array(permission),
});
export type RoleInput = z.infer<typeof roleSchema>;

export const groupSchema = z.object({
  name: text('Group name', 60),
  description: optionalText(200),
  agentIds: z.array(id),
});
export type GroupInput = z.input<typeof groupSchema>;

export const routingRuleSchema = z.object({
  enabled: z.boolean().optional(),
  respectCapacity: z.boolean().optional(),
});
export type RoutingRuleInput = z.infer<typeof routingRuleSchema>;

// ---------------------------------------------------------------------------
// Client onboarding
// ---------------------------------------------------------------------------

/** Admin: a single-use link to the public onboarding form */
export const onboardingLinkSchema = z.object({
  companyId: z.string({ error: 'Choose a company' }).min(1, { error: 'Choose a company' }),
  email: z.union([email, z.literal('').transform(() => null), z.null()]).optional(),
  expiryDays: z.union(ONBOARDING_EXPIRY_DAYS.map((d) => z.literal(d)) as [z.ZodLiteral<3>, z.ZodLiteral<7>, z.ZodLiteral<14>], {
    error: 'Choose 3, 7 or 14 days',
  }),
  note: optionalText(500),
});
export type OnboardingLinkInput = z.input<typeof onboardingLinkSchema>;

const onboardingContactFields = z.object({
  name: text('Name', 80),
  email: z.union([email, z.literal('').transform(() => null), z.null()]).optional(),
  phone: optionalPhone,
  whatsapp: optionalPhone,
  jobTitle: optionalText(80),
});
const onboardingContactSchema = onboardingContactFields.refine((c) => c.email || c.phone || c.whatsapp, {
  error: 'Add an email, phone or WhatsApp number',
  path: ['email'],
});
/** One other contact, as the form and a spreadsheet import check it */
export const onboardingContactRowSchema = onboardingContactSchema;

/** The main contact needs an email address: it is where the team replies */
const onboardingPrimaryContactSchema = onboardingContactFields.extend({
  email: z.string({ error: 'Enter an email address' }).trim().min(1, { error: 'Enter an email address' }).pipe(email),
});

const onboardingCompanySchema = z.object({
  name: text('Company name', 120),
  website,
  phone: optionalPhone,
  domains,
  address: addressSchema,
});

/** Different contacts on one request may not share an email address */
const uniqueEmails = (contacts: { email?: string | null }[], ctx: z.RefinementCtx, path: (i: number) => (string | number)[]) => {
  const seen = new Set<string>();
  contacts.forEach((c, i) => {
    if (!c.email) return;
    if (seen.has(c.email)) ctx.addIssue({ code: 'custom', message: 'Each contact needs a different email address', path: path(i) });
    seen.add(c.email);
  });
};

/** Public form: what a client submits. `fax` is a honeypot that people never see or fill in. */
export const onboardingSubmissionSchema = z
  .object({
    company: onboardingCompanySchema.extend({ supportedUsers: requiredUserCount }),
    primaryContact: onboardingPrimaryContactSchema,
    contacts: z.array(onboardingContactSchema).max(MAX_ONBOARDING_CONTACTS, { error: `Add up to ${MAX_ONBOARDING_CONTACTS} more contacts` }),
    notes: optionalText(1000),
    confirmed: z.literal(true, { error: 'Please confirm these details are correct' }),
    fax: z.string().max(200).optional(),
  })
  .superRefine((v, ctx) => uniqueEmails([v.primaryContact, ...v.contacts], ctx, (i) => (i === 0 ? ['primaryContact', 'email'] : ['contacts', i - 1, 'email'])));
export type OnboardingSubmissionInput = z.input<typeof onboardingSubmissionSchema>;
export type OnboardingSubmissionData = z.output<typeof onboardingSubmissionSchema>;

/** Admin: approve a request, as a new company or by adding its contacts to an existing one. Contacts may be edited first. */
export const onboardingApproveSchema = z
  .discriminatedUnion('target', [
    z.object({ target: z.literal('new_company'), company: companySchema }),
    z.object({
      target: z.literal('existing_company'),
      companyId: id,
      /** Also apply the company details the client sent (name, website, phone, domains, address) */
      updateCompany: z.boolean().optional(),
    }),
  ])
  .and(
    z.object({
      contacts: z
        .array(onboardingContactSchema.and(z.object({ vip: z.boolean() })))
        .min(1, { error: 'Keep at least one contact' })
        .max(MAX_ONBOARDING_CONTACTS + 1),
    }),
  )
  .superRefine((v, ctx) => uniqueEmails(v.contacts, ctx, (i) => ['contacts', i, 'email']));
export type OnboardingApproveInput = z.input<typeof onboardingApproveSchema>;
export type OnboardingApproveData = z.output<typeof onboardingApproveSchema>;

export const onboardingRejectSchema = z.object({ reason: text('Reason', 500) });
export type OnboardingRejectInput = z.infer<typeof onboardingRejectSchema>;

export const onboardingListQuerySchema = z.object({ status: z.enum(ONBOARDING_SUBMISSION_STATUSES).optional() });

// ---------------------------------------------------------------------------
// Client details updates
// ---------------------------------------------------------------------------

/** Admin: a single-use link that lets an existing client correct their details */
export const clientUpdateLinkSchema = onboardingLinkSchema;
export type ClientUpdateLinkInput = z.input<typeof clientUpdateLinkSchema>;

/** Refs the form got with the company's contacts, e.g. "c3". New contacts have none. */
const contactRef = z.union([z.string().regex(/^c\d{1,4}$/, { error: 'Unknown contact' }), z.null()]).optional();

/** Public form: the client's corrected company details and full contact list. `fax` is a honeypot. */
export const clientUpdateSubmissionSchema = z
  .object({
    company: onboardingCompanySchema,
    contacts: z
      .array(onboardingContactSchema.and(z.object({ ref: contactRef })))
      .min(1, { error: 'Keep at least one contact' })
      .max(MAX_ONBOARDING_CONTACTS + 1, { error: `Add up to ${MAX_ONBOARDING_CONTACTS + 1} contacts` }),
    notes: optionalText(1000),
    confirmed: z.literal(true, { error: 'Please confirm these details are correct' }),
    fax: z.string().max(200).optional(),
  })
  .superRefine((v, ctx) => {
    uniqueEmails(v.contacts, ctx, (i) => ['contacts', i, 'email']);
    const refs = new Set<string>();
    v.contacts.forEach((c, i) => {
      if (!c.ref) return;
      if (refs.has(c.ref)) ctx.addIssue({ code: 'custom', message: 'This contact is listed twice', path: ['contacts', i, 'name'] });
      refs.add(c.ref);
    });
  });
export type ClientUpdateSubmissionInput = z.input<typeof clientUpdateSubmissionSchema>;
export type ClientUpdateSubmissionData = z.output<typeof clientUpdateSubmissionSchema>;

/** Admin: the changes to apply, by key. Changes left out are not made. */
export const clientUpdateApproveSchema = z.object({ apply: z.array(z.string().max(40)).max(1000) }).strict();
export type ClientUpdateApproveInput = z.infer<typeof clientUpdateApproveSchema>;

export const clientUpdateListQuerySchema = z.object({ status: z.enum(ONBOARDING_SUBMISSION_STATUSES).optional(), companyId: id.optional() });

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/** Flattens zod issues into { "field.path": "message" }, first message per field. */
export function fieldErrors(error: z.ZodError): Record<string, string> {
  const out: Record<string, string> = {};
  for (const issue of error.issues) {
    const key = issue.path.join('.') || '_';
    out[key] ??= issue.message;
  }
  return out;
}
