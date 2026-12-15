/**
 * Client onboarding. An agent who manages clients creates the company first, then a single-use link to a
 * public form for it; the client completes the company's details and adds contacts; the request waits for
 * review; approving it adds the contacts to the company and, if the reviewer chooses, the details the
 * client sent. Older links made without a company can still create a new company on approval.
 *
 * Link tokens are 32 random bytes. Only their SHA-256 hash is stored, so a token is shown once, when the
 * link is created or regenerated.
 */
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import type {
  ID,
  OnboardingApproveData,
  OnboardingData,
  OnboardingDuplicates,
  OnboardingLink,
  OnboardingLinkCreated,
  OnboardingLinkInput,
  OnboardingLinkStatus,
  OnboardingRejectInput,
  OnboardingSubmission,
  OnboardingSubmissionData,
  OnboardingSubmissionList,
  OnboardingSubmissionStatus,
  PublicOnboardingLink,
  PublicOnboardingReceipt,
} from '@helpdesk/api';
import { requirePermission, type Ctx } from './access';
import { assertSupportedUsers, checkCompany, checkContact, companyFields, contactFields, planChange, type CompanyData, type ContactData } from './admin';
import { CONFIG, db, planDay, type CompanyRec, type ContactRec, type OnboardingLinkRec, type OnboardingSubmissionRec } from './db';
import { conflict, HttpError, invalid, notFound } from './errors';
import { alertOnboardingSubmitted, checkPlanExpiry, clientManagers, resolveOnboarding } from './notifications';
import { onboardingReference } from './serialize';
import { rt } from './realtime';

const DAY_MS = 24 * 60 * 60_000;
const nowIso = () => new Date().toISOString();
const newId = (prefix: string) => `${prefix}_${randomUUID().slice(0, 8)}`;
const sameName = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

export const hashToken = (token: string) => createHash('sha256').update(token).digest('hex');
const newToken = () => randomBytes(32).toString('base64url');

function linkStatus(l: OnboardingLinkRec, now = Date.now()): OnboardingLinkStatus {
  if (l.revokedAt) return 'revoked';
  if (l.submittedAt) return 'submitted';
  if (new Date(l.expiresAt).getTime() <= now) return 'expired';
  return 'active';
}

const agentRef = (id: ID | null) => {
  const a = id ? db.agents.find((x) => x.id === id) : undefined;
  return a ? { id: a.id, name: a.name } : { id: id ?? '', name: 'Former agent' };
};

/** Tells every agent who manages clients to refetch onboarding lists */
const changed = () => clientManagers().forEach((a) => rt.toAgent(a.id, 'onboarding:changed'));

const linkCompany = (l: OnboardingLinkRec | undefined) => {
  const c = l?.companyId ? db.companies.find((x) => x.id === l.companyId) : undefined;
  return c ? { id: c.id, name: c.name } : null;
};

function toLink(l: OnboardingLinkRec): OnboardingLink {
  const sub = l.submissionId ? db.onboardingSubmissions.find((s) => s.id === l.submissionId) : undefined;
  return {
    id: l.id,
    company: linkCompany(l),
    clientName: l.clientName,
    email: l.email,
    note: l.note,
    status: linkStatus(l),
    expiryDays: l.expiryDays,
    createdBy: agentRef(l.createdById),
    createdAt: l.createdAt,
    expiresAt: l.expiresAt,
    submittedAt: l.submittedAt,
    revokedAt: l.revokedAt,
    submission: sub ? { id: sub.id, reference: onboardingReference(sub.number) } : null,
  };
}

/** Existing companies and contacts the request may duplicate: same company name, a shared domain, or a known email. */
export function findDuplicates(data: OnboardingData, ownCompanyId: ID | null = null): OnboardingDuplicates {
  const companies: OnboardingDuplicates['companies'] = [];
  for (const c of db.companies) {
    // The company the link was made for is where the request goes, not a duplicate
    if (c.id === ownCompanyId) continue;
    if (sameName(c.name, data.company.name)) companies.push({ id: c.id, name: c.name, matchedOn: 'name', value: c.name });
    else {
      const domain = data.company.domains.find((d) => c.domains.includes(d));
      if (domain) companies.push({ id: c.id, name: c.name, matchedOn: 'domain', value: domain });
    }
  }
  const emails = [data.primaryContact, ...data.contacts].map((c) => c.email).filter(Boolean) as string[];
  const contacts: OnboardingDuplicates['contacts'] = [];
  for (const email of emails) {
    const owner = db.contacts.find((c) => c.email === email || c.otherEmails.includes(email));
    if (owner && !(ownCompanyId && owner.companyId === ownCompanyId))
      contacts.push({ id: owner.id, name: owner.name, email, companyName: db.companies.find((x) => x.id === owner.companyId)?.name ?? null });
  }
  return { companies, contacts };
}

function toSubmission(s: OnboardingSubmissionRec): OnboardingSubmission {
  const link = db.onboardingLinks.find((l) => l.id === s.linkId);
  const company = s.companyId ? db.companies.find((c) => c.id === s.companyId) : undefined;
  return {
    id: s.id,
    reference: onboardingReference(s.number),
    status: s.status,
    data: s.data,
    link: { id: s.linkId, clientName: link?.clientName ?? null, createdBy: agentRef(link?.createdById ?? null), company: linkCompany(link) },
    submittedAt: s.submittedAt,
    ip: s.ip,
    userAgent: s.userAgent,
    // Only a pending request needs the check; a decided one is history
    duplicates: s.status === 'pending' ? findDuplicates(s.data, link?.companyId ?? null) : { companies: [], contacts: [] },
    decidedAt: s.decidedAt,
    decidedBy: s.decidedById ? agentRef(s.decidedById) : null,
    rejectReason: s.rejectReason,
    company: company ? { id: company.id, name: company.name } : null,
    approvedAs: s.approvedAs,
  };
}

// ---------------------------------------------------------------------------
// Links (agents who manage clients)
// ---------------------------------------------------------------------------

export function listLinks(ctx: Ctx): OnboardingLink[] {
  requirePermission(ctx, 'clients.manage');
  return [...db.onboardingLinks].sort((a, b) => b.createdAt.localeCompare(a.createdAt)).map(toLink);
}

function findLink(id: ID) {
  const l = db.onboardingLinks.find((x) => x.id === id);
  if (!l) throw notFound('Onboarding link');
  return l;
}

/** The company is created first. It has one working link at a time: a new one withdraws its unused links. */
export function createLink(ctx: Ctx, input: OnboardingLinkInput & { expiryDays: number }): OnboardingLinkCreated {
  requirePermission(ctx, 'clients.manage');
  const company = db.companies.find((c) => c.id === input.companyId);
  if (!company) throw invalid('Company not found', { companyId: 'Choose a company' });
  const token = newToken();
  const at = Date.now();
  let replaced = 0;
  for (const l of db.onboardingLinks) {
    if (l.companyId === company.id && linkStatus(l, at) === 'active') {
      l.revokedAt = new Date(at).toISOString();
      replaced++;
    }
  }
  const link: OnboardingLinkRec = {
    id: newId('onl'),
    tokenHash: hashToken(token),
    companyId: company.id,
    clientName: company.name,
    email: input.email ?? null,
    note: input.note ?? null,
    expiryDays: input.expiryDays,
    createdById: ctx.agent.id,
    createdAt: new Date(at).toISOString(),
    expiresAt: new Date(at + input.expiryDays * DAY_MS).toISOString(),
    submittedAt: null,
    revokedAt: null,
    submissionId: null,
  };
  db.onboardingLinks.push(link);
  changed();
  return { link: toLink(link), token, replaced };
}

export function revokeLink(ctx: Ctx, id: ID): OnboardingLink {
  requirePermission(ctx, 'clients.manage');
  const link = findLink(id);
  const status = linkStatus(link);
  if (status === 'submitted') throw conflict('This link was already used. Review the request instead.');
  if (status === 'revoked') throw conflict('This link is already revoked.');
  link.revokedAt = nowIso();
  changed();
  return toLink(link);
}

/** A new token for an unused link: the old URL stops working and the expiry starts again. */
export function regenerateLink(ctx: Ctx, id: ID): OnboardingLinkCreated {
  requirePermission(ctx, 'clients.manage');
  const link = findLink(id);
  const status = linkStatus(link);
  if (status === 'submitted') throw conflict('This link was already used, so it can’t be regenerated.');
  if (status === 'revoked') throw conflict('This link was revoked. Create a new link instead.');
  if (link.companyId && !db.companies.some((c) => c.id === link.companyId)) throw conflict('The company was deleted.');
  const token = newToken();
  link.tokenHash = hashToken(token);
  link.expiresAt = new Date(Date.now() + link.expiryDays * DAY_MS).toISOString();
  changed();
  return { link: toLink(link), token };
}

// ---------------------------------------------------------------------------
// Public form (no session: the token is the only credential)
// ---------------------------------------------------------------------------

/** Unknown, expired and revoked tokens get the same answer, so the response never reveals whether a token existed. */
const unavailable = () => new HttpError(404, 'link_unavailable', 'This link is not valid. It may have expired or been withdrawn.');
const used = () => new HttpError(410, 'link_used', 'This form has already been submitted.');

function linkForToken(token: string) {
  // Tokens are 43 base64url characters; anything else cannot match
  if (!/^[A-Za-z0-9_-]{43}$/.test(token)) throw unavailable();
  const hash = hashToken(token);
  const link = db.onboardingLinks.find((l) => l.tokenHash === hash);
  if (!link) throw unavailable();
  const status = linkStatus(link);
  if (status === 'submitted') throw used();
  if (status !== 'active') throw unavailable();
  // A deleted company's link answers like any other link that no longer works
  if (link.companyId && !db.companies.some((c) => c.id === link.companyId)) throw unavailable();
  return link;
}

export function publicLink(token: string): PublicOnboardingLink {
  const link = linkForToken(token);
  const c = link.companyId ? db.companies.find((x) => x.id === link.companyId) : undefined;
  return {
    status: 'active',
    prefillName: c?.name ?? link.clientName,
    // Only what the client may see: no plan, SLA, VIP, status or notes
    company: c
      ? { name: c.name, website: c.website, phone: c.phone, domains: [...c.domains], address: { ...c.address }, supportedUsers: c.supportedUsers }
      : null,
    expiresAt: link.expiresAt,
    organisationName: CONFIG.organisationName,
  };
}

const contactData = (c: OnboardingSubmissionData['contacts'][number]): OnboardingData['primaryContact'] => ({
  name: c.name.trim(),
  email: c.email ?? null,
  phone: c.phone ?? null,
  whatsapp: c.whatsapp ?? null,
  jobTitle: c.jobTitle ?? null,
});

export function submitPublic(token: string, input: OnboardingSubmissionData, meta: { ip: string | null; userAgent: string | null }): PublicOnboardingReceipt {
  const link = linkForToken(token);
  // Honeypot filled in: a bot. Answer as if it worked, store nothing and keep the link usable.
  if (input.fax?.trim()) return { reference: onboardingReference(db.nextOnboardingNumber) };
  const data: OnboardingData = {
    company: {
      name: input.company.name,
      website: input.company.website ?? null,
      phone: input.company.phone ?? null,
      domains: [...new Set(input.company.domains)],
      address: input.company.address,
      supportedUsers: input.company.supportedUsers,
    },
    primaryContact: contactData(input.primaryContact),
    contacts: input.contacts.map(contactData),
    notes: input.notes ?? null,
  };
  const at = nowIso();
  const sub: OnboardingSubmissionRec = {
    id: newId('onb'),
    number: db.nextOnboardingNumber++,
    linkId: link.id,
    data,
    submittedAt: at,
    ip: meta.ip,
    userAgent: meta.userAgent?.slice(0, 300) ?? null,
    status: 'pending',
    decidedAt: null,
    decidedById: null,
    rejectReason: null,
    companyId: null,
    approvedAs: null,
  };
  db.onboardingSubmissions.push(sub);
  link.submittedAt = at;
  link.submissionId = sub.id;
  const dup = findDuplicates(data, link.companyId);
  alertOnboardingSubmitted(sub.id, dup.companies.length > 0 || dup.contacts.length > 0, at);
  changed();
  return { reference: onboardingReference(sub.number) };
}

// ---------------------------------------------------------------------------
// Review (agents who manage clients)
// ---------------------------------------------------------------------------

export function listSubmissions(ctx: Ctx, status?: OnboardingSubmissionStatus): OnboardingSubmissionList {
  requirePermission(ctx, 'clients.manage');
  const all = [...db.onboardingSubmissions].sort((a, b) => b.submittedAt.localeCompare(a.submittedAt));
  return {
    items: all.filter((s) => !status || s.status === status).map(toSubmission),
    pendingCount: all.filter((s) => s.status === 'pending').length,
  };
}

function findSubmission(id: ID) {
  const s = db.onboardingSubmissions.find((x) => x.id === id);
  if (!s) throw notFound('Onboarding request');
  return s;
}

export function getSubmission(ctx: Ctx, id: ID): OnboardingSubmission {
  requirePermission(ctx, 'clients.manage');
  return toSubmission(findSubmission(id));
}

function pending(s: OnboardingSubmissionRec) {
  if (s.status !== 'pending') throw conflict(`This request was already ${s.status}.`);
}

/** Re-keys a field error from the shared company and contact checks to where the review form shows it. */
function rekey(err: unknown, prefix: string): never {
  if (err instanceof HttpError && err.fields) {
    const fields = Object.fromEntries(Object.entries(err.fields).map(([k, v]) => [`${prefix}.${k}`, v]));
    throw new HttpError(err.status, err.code, err.message, fields);
  }
  throw err;
}

/**
 * Creates the company (or picks the existing one) and every contact in one step. Everything is checked
 * first, so a failure leaves nothing half-created.
 */
export function approve(ctx: Ctx, id: ID, input: OnboardingApproveData): OnboardingSubmission {
  requirePermission(ctx, 'clients.manage');
  const sub = findSubmission(id);
  pending(sub);

  let existing: CompanyRec | undefined;
  /** The client's details, when the reviewer applies them; supportedUsers only when the client sent one */
  let details: (Pick<CompanyRec, 'name' | 'website' | 'phone' | 'domains' | 'address'> & { supportedUsers?: number }) | null = null;
  const linkedTo = db.onboardingLinks.find((l) => l.id === sub.linkId)?.companyId ?? null;
  if (input.target === 'existing_company') {
    existing = db.companies.find((c) => c.id === input.companyId);
    if (!existing) throw invalid('Company not found', { companyId: 'Choose a company' });
    if (input.updateCompany) {
      const d = sub.data.company;
      details = {
        name: d.name,
        website: d.website,
        phone: d.phone,
        domains: d.domains,
        address: d.address,
        ...(d.supportedUsers ? { supportedUsers: d.supportedUsers } : {}),
      };
      try {
        checkCompany({ ...existing, ...details } as unknown as CompanyData, existing);
      } catch (err) {
        rekey(err, 'company');
      }
    }
  } else if (linkedTo) {
    throw conflict('This request belongs to a company that already exists. Add it to that company.');
  } else {
    try {
      checkCompany(input.company);
    } catch (err) {
      rekey(err, 'company');
    }
  }

  const contactInputs: ContactData[] = input.contacts.map((c) => ({
    name: c.name,
    email: c.email ?? null,
    otherEmails: [],
    phone: c.phone ?? null,
    whatsapp: c.whatsapp ?? null,
    jobTitle: c.jobTitle ?? null,
    companyId: null,
    vip: c.vip,
  }));
  contactInputs.forEach((c, i) => {
    try {
      checkContact(c);
    } catch (err) {
      rekey(err, `contacts.${i}`);
    }
  });

  // Supported users: the number that applies after approval (the client's, when their details are applied)
  if (existing) {
    const terms = { supportedUsers: details?.supportedUsers ?? existing.supportedUsers, enforceSupportedUsers: existing.enforceSupportedUsers };
    assertSupportedUsers(existing, terms, contactInputs.length);
  } else {
    const data = (input as Extract<OnboardingApproveData, { target: 'new_company' }>).company;
    const terms = { supportedUsers: data.supportedUsers ?? null, enforceSupportedUsers: Boolean(data.supportedUsers && data.enforceSupportedUsers) };
    assertSupportedUsers({ id: '', name: data.name }, terms, contactInputs.length);
  }

  const at = nowIso();
  let company = existing;
  if (company && details) Object.assign(company, details);
  if (!company) {
    const data = (input as Extract<OnboardingApproveData, { target: 'new_company' }>).company;
    company = {
      id: newId('cmp'),
      ...companyFields(data),
      active: true,
      statusChange: null,
      planHistory: data.planId ? [planChange(ctx, null, data.planId)] : [],
      onboardingSubmissionId: sub.id,
      createdAt: at,
    };
    db.companies.push(company);
  }
  for (const c of contactInputs) {
    const contact: ContactRec = { id: newId('con'), ...contactFields({ ...c, name: c.name! }), companyId: company.id, createdAt: at };
    db.contacts.push(contact);
  }

  Object.assign(sub, {
    status: 'approved',
    decidedAt: at,
    decidedById: ctx.agent.id,
    companyId: company.id,
    approvedAs: existing ? 'existing_company' : 'new_company',
  } satisfies Partial<OnboardingSubmissionRec>);
  resolveOnboarding(sub.id, at);
  checkPlanExpiry();
  rt.toAgents('config:changed', 'clients');
  changed();
  return toSubmission(sub);
}

export function reject(ctx: Ctx, id: ID, input: OnboardingRejectInput): OnboardingSubmission {
  requirePermission(ctx, 'clients.manage');
  const sub = findSubmission(id);
  pending(sub);
  const at = nowIso();
  Object.assign(sub, { status: 'rejected', decidedAt: at, decidedById: ctx.agent.id, rejectReason: input.reason } satisfies Partial<OnboardingSubmissionRec>);
  resolveOnboarding(sub.id, at);
  changed();
  return toSubmission(sub);
}

// ---------------------------------------------------------------------------
// Seed
// ---------------------------------------------------------------------------

const ago = (minutes: number) => new Date(Date.now() - minutes * 60_000).toISOString();
const address = (line1: string, city: string) => ({ line1, line2: '', city, state: city, country: 'United Arab Emirates', postalCode: '' });
const person = (name: string, email: string | null, phone: string | null, jobTitle: string | null) => ({ name, email, phone, whatsapp: null, jobTitle });

/**
 * Demo data: links in every state and requests in every state. Returns the token of the fresh active
 * link so the server can print it (the token is not stored, so nothing else can show it).
 */
export function seedOnboarding(): string {
  const H = 60;
  const D = 24 * H;
  const tokens: string[] = [];
  const link = (clientName: string, createdById: ID, minutesAgo: number, expiryDays: number, extra: Partial<OnboardingLinkRec> = {}) => {
    const token = newToken();
    tokens.push(token);
    const createdAt = ago(minutesAgo);
    const l: OnboardingLinkRec = {
      id: newId('onl'),
      tokenHash: hashToken(token),
      companyId: null,
      clientName,
      email: null,
      note: null,
      expiryDays,
      createdById,
      createdAt,
      expiresAt: new Date(new Date(createdAt).getTime() + expiryDays * DAY_MS).toISOString(),
      submittedAt: null,
      revokedAt: null,
      submissionId: null,
      ...extra,
    };
    db.onboardingLinks.push(l);
    return l;
  };
  const submit = (l: OnboardingLinkRec, minutesAgo: number, data: OnboardingData, extra: Partial<OnboardingSubmissionRec> = {}) => {
    const s: OnboardingSubmissionRec = {
      id: newId('onb'),
      number: db.nextOnboardingNumber++,
      linkId: l.id,
      data,
      submittedAt: ago(minutesAgo),
      ip: '203.0.113.24',
      userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36',
      status: 'pending',
      decidedAt: null,
      decidedById: null,
      rejectReason: null,
      companyId: null,
      approvedAs: null,
      ...extra,
    };
    db.onboardingSubmissions.push(s);
    l.submittedAt = s.submittedAt;
    l.submissionId = s.id;
    return s;
  };

  // Approved two weeks ago: created Sandstone Properties
  const approvedLink = link('Sandstone Properties', 'agt_admin', 15 * D, 7, { email: 'it@sandstone.example' });
  const approved = submit(
    approvedLink,
    14 * D,
    {
      company: {
        name: 'Sandstone Properties',
        website: 'https://sandstone.example',
        phone: '+971 4 555 0606',
        domains: ['sandstone.example'],
        address: address('Office 402, Bay Square 7', 'Dubai'),
        supportedUsers: 25,
      },
      primaryContact: person('Rania Aziz', 'rania.aziz@sandstone.example', '+971 50 666 0001', 'Facilities Manager'),
      contacts: [person('Victor Hale', 'victor.hale@sandstone.example', null, 'Finance Director')],
      notes: 'Two offices. We would like support for laptops and the office Wi-Fi.',
    },
    { status: 'approved', decidedById: 'agt_admin', decidedAt: ago(14 * D - 3 * H), approvedAs: 'new_company' },
  );
  const sandstone: CompanyRec = {
    id: 'cmp_6',
    name: 'Sandstone Properties',
    domains: ['sandstone.example'],
    phone: '+971 4 555 0606',
    website: 'https://sandstone.example',
    address: address('Office 402, Bay Square 7', 'Dubai'),
    timeZone: 'Asia/Dubai',
    vip: false,
    planId: 'plan_business',
    planNotes: null,
    planStartsOn: planDay(-14),
    planExpiresOn: planDay(351),
    active: true,
    statusChange: null,
    slaPolicyId: null,
    planHistory: [{ at: approved.decidedAt!, byName: 'Muneer', fromName: null, toName: 'Business 360 AMC' }],
    notes: 'Signed up through the onboarding form.',
    supportedUsers: 25,
    enforceSupportedUsers: false,
    onboardingSubmissionId: approved.id,
    createdAt: approved.decidedAt!,
  };
  db.companies.push(sandstone);
  approved.companyId = sandstone.id;
  for (const c of [approved.data.primaryContact, ...approved.data.contacts]) {
    db.contacts.push({ id: newId('con'), ...c, otherEmails: [], companyId: sandstone.id, vip: false, createdAt: approved.decidedAt! });
  }

  // Rejected: a sales enquiry, not a client
  submit(
    link('Quickfix Trading', 'agt_lead1', 9 * D, 7),
    8 * D,
    {
      company: { name: 'Quickfix Trading', website: null, phone: null, domains: [], address: address('', 'Sharjah'), supportedUsers: null },
      primaryContact: person('Sam Kapoor', 'sam@quickfix.example', null, null),
      contacts: [],
      notes: 'How much do you charge for one laptop repair?',
    },
    {
      status: 'rejected',
      decidedById: 'agt_lead1',
      decidedAt: ago(8 * D - 5 * H),
      rejectReason: 'Sales enquiry for a one-off repair, not an AMC client. Passed to sales.',
    },
  );

  // Not used
  link('Summit Legal', 'agt_lead1', 10 * D, 7, { email: 'office@summitlegal.example' });
  link('Pearl Interiors', 'agt_admin', 4 * D, 7, { revokedAt: ago(3 * D), note: 'Sent to the wrong address' });
  link('Oasis Pharmacy', 'agt_lead2', 6 * D + 2 * H, 7, { email: 'manager@oasispharmacy.example', note: 'Three branches; ask about the POS systems' });
  // Pending: one clean, one that overlaps Meridian Hotels
  const harbour = link('Harbour View Medical', 'agt_lead1', 2 * D, 7, { email: 'admin@harbourview.example' });
  const meridian = link('Meridian Hotels – Marina', 'agt_lead2', 3 * D, 7);
  // Current flow: the company is created first (plan and terms set), then the link is sent for it
  const falcon: CompanyRec = {
    id: 'cmp_7',
    name: 'Falcon Freight',
    domains: ['falconfreight.example'],
    phone: null,
    website: null,
    address: address('', 'Dubai'),
    timeZone: 'Asia/Dubai',
    vip: false,
    planId: 'plan_business',
    planNotes: null,
    planStartsOn: planDay(0),
    planExpiresOn: planDay(365),
    active: true,
    statusChange: null,
    slaPolicyId: null,
    planHistory: [{ at: ago(60), byName: 'Ajmal', fromName: null, toName: 'Business 360 AMC' }],
    notes: 'Signed the AMC this week. Onboarding form sent for their details and contacts.',
    supportedUsers: 20,
    enforceSupportedUsers: false,
    createdAt: ago(60),
  };
  db.companies.push(falcon);
  link('Falcon Freight', 'agt_lead1', 50, 7, { email: 'ops@falconfreight.example', companyId: falcon.id });
  const freshToken = tokens[tokens.length - 1]!;

  const overlapping = submit(meridian, 4 * H, {
    company: {
      name: 'Meridian Hotels Marina',
      website: 'https://meridianhotels.example/marina',
      phone: '+971 4 555 0510',
      domains: ['meridianhotels.example'],
      address: address('Marina Walk, Tower B', 'Dubai'),
      supportedUsers: 12,
    },
    primaryContact: person('Khalid Mansour', 'khalid@meridianhotels.example', '+971 50 555 0001', 'IT Coordinator'),
    contacts: [person('Sara Lindqvist', 'sara.lindqvist@meridianhotels.example', '+971 50 555 0009', 'Front Office Manager')],
    notes: 'This is our new Marina property. Please add it to our existing support.',
  });
  const clean = submit(harbour, 90, {
    company: {
      name: 'Harbour View Medical Centre',
      website: 'https://harbourview.example',
      phone: '+971 6 555 0707',
      domains: ['harbourview.example'],
      address: { line1: 'Al Khan Corniche, Building 3', line2: 'Floor 2', city: 'Sharjah', state: 'Sharjah', country: 'United Arab Emirates', postalCode: '' },
      supportedUsers: 15,
    },
    primaryContact: person('Dr. Hana Yousef', 'hana.yousef@harbourview.example', '+971 50 777 0001', 'Medical Director'),
    contacts: [
      person('Leo Fernandes', 'leo.fernandes@harbourview.example', '+971 50 777 0002', 'Practice Manager'),
      { name: 'Reception', email: 'reception@harbourview.example', phone: '+971 6 555 0707', whatsapp: '+971507770003', jobTitle: null },
    ],
    notes: 'We have 14 PCs, 2 printers and a small server for patient records. Our current provider’s contract ends this month.',
  });
  alertOnboardingSubmitted(overlapping.id, true, overlapping.submittedAt);
  alertOnboardingSubmitted(clean.id, false, clean.submittedAt);
  return freshToken;
}
