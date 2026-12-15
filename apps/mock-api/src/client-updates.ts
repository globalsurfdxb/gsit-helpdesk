/**
 * Client details updates. An agent who manages clients sends an existing client a single-use link; the
 * form shows the company's current details and contacts; the client corrects them and submits; an agent
 * reviews the changes one by one and applies all or some of them. Nothing changes until then.
 *
 * Tokens work like onboarding links: 32 random bytes, only the SHA-256 hash is stored. Contacts are
 * identified on the form by per-link refs ("c1", "c2"), never by their helpdesk ids.
 */
import { randomBytes, randomUUID } from 'node:crypto';
import type {
  Address,
  ClientUpdateApproveInput,
  ClientUpdateChange,
  ClientUpdateCompanyField,
  ClientUpdateContactField,
  ClientUpdateData,
  ClientUpdateLink,
  ClientUpdateLinkCreated,
  ClientUpdateLinkInput,
  ClientUpdateRequest,
  ClientUpdateRequestList,
  ClientUpdateRequestStatus,
  ClientUpdateSubmissionData,
  ClientUpdateValueChange,
  ID,
  OnboardingContactData,
  OnboardingLinkStatus,
  OnboardingRejectInput,
  PublicClientUpdateLink,
  PublicOnboardingReceipt,
} from '@helpdesk/api';
import { requirePermission, type Ctx } from './access';
import { assertSupportedUsers, checkCompany, type CompanyData } from './admin';
import { CONFIG, db, type ClientUpdateLinkRec, type ClientUpdateRequestRec, type ClientUpdateSnapshot, type CompanyRec, type ContactRec } from './db';
import { conflict, HttpError, invalid, notFound } from './errors';
import { hashToken } from './onboarding';
import { alertClientUpdateSubmitted, clientManagers, resolveClientUpdate } from './notifications';
import { clientUpdateReference, isActive } from './serialize';
import { rt } from './realtime';

const DAY_MS = 24 * 60 * 60_000;
const nowIso = () => new Date().toISOString();
const newId = (prefix: string) => `${prefix}_${randomUUID().slice(0, 8)}`;
const newToken = () => randomBytes(32).toString('base64url');

const COMPANY_LABELS: Record<ClientUpdateCompanyField, string> = {
  name: 'Company name',
  website: 'Website',
  phone: 'Main phone',
  domains: 'Email domains',
  address: 'Address',
};
const CONTACT_LABELS: Record<ClientUpdateContactField, string> = {
  name: 'Name',
  email: 'Email',
  phone: 'Phone',
  whatsapp: 'WhatsApp',
  jobTitle: 'Job title',
};
const COMPANY_FIELDS = Object.keys(COMPANY_LABELS) as ClientUpdateCompanyField[];
const CONTACT_FIELDS = Object.keys(CONTACT_LABELS) as ClientUpdateContactField[];

function linkStatus(l: ClientUpdateLinkRec, now = Date.now()): OnboardingLinkStatus {
  if (l.revokedAt) return 'revoked';
  if (l.submittedAt) return 'submitted';
  if (new Date(l.expiresAt).getTime() <= now) return 'expired';
  return 'active';
}

const agentRef = (id: ID | null) => {
  const a = id ? db.agents.find((x) => x.id === id) : undefined;
  return a ? { id: a.id, name: a.name } : { id: id ?? '', name: 'Former agent' };
};
const findCompany = (id: ID) => db.companies.find((c) => c.id === id);

/** Tells every agent who manages clients to refetch the update lists */
const changed = () => clientManagers().forEach((a) => rt.toAgent(a.id, 'client-updates:changed'));

// ---------------------------------------------------------------------------
// Values as the form and the review show them
// ---------------------------------------------------------------------------

const contactData = (c: Pick<ContactRec, 'name' | 'email' | 'phone' | 'whatsapp' | 'jobTitle'>): OnboardingContactData => ({
  name: c.name,
  email: c.email,
  phone: c.phone,
  whatsapp: c.whatsapp,
  jobTitle: c.jobTitle,
});

const companyData = (c: CompanyRec): ClientUpdateData['company'] => ({
  name: c.name,
  website: c.website,
  phone: c.phone,
  domains: [...c.domains],
  address: { ...c.address },
});

const addressText = (a: Address) =>
  [a.line1, a.line2, a.city, a.state, a.postalCode, a.country]
    .map((x) => x?.trim())
    .filter(Boolean)
    .join(', ');

function companyText(c: ClientUpdateData['company'], field: ClientUpdateCompanyField): string {
  if (field === 'domains') return c.domains.join(', ');
  if (field === 'address') return addressText(c.address);
  return (c[field] ?? '').trim();
}
/** Compared as sets for domains, so the same domains in another order are no change */
function companyKey(c: ClientUpdateData['company'], field: ClientUpdateCompanyField): string {
  if (field === 'domains') return [...c.domains].sort().join(',');
  if (field === 'address')
    return JSON.stringify(['line1', 'line2', 'city', 'state', 'postalCode', 'country'].map((k) => (c.address[k as keyof Address] ?? '').trim()));
  return companyText(c, field);
}
const contactText = (c: OnboardingContactData, field: ClientUpdateContactField) => (c[field] ?? '').trim();

/** The company and its contacts now, keeping each contact's ref for this link */
function snapshotFor(link: ClientUpdateLinkRec, company: CompanyRec): ClientUpdateSnapshot {
  const refOf = new Map(Object.entries(link.refs).map(([ref, id]) => [id, ref]));
  const members = db.contacts.filter((c) => c.companyId === company.id).sort((a, b) => a.name.localeCompare(b.name));
  const refs: Record<string, ID> = {};
  const contacts = members.map((c) => {
    let ref = refOf.get(c.id);
    if (!ref) {
      ref = `c${link.nextRef++}`;
      link.refs[ref] = c.id;
    }
    refs[ref] = c.id;
    return { ref, ...contactData(c) };
  });
  return { company: companyData(company), contacts, refs };
}

// ---------------------------------------------------------------------------
// Changes: what the client sent, compared with the helpdesk now
// ---------------------------------------------------------------------------

function emailOwner(email: string | null, exceptId?: ID) {
  if (!email) return undefined;
  return db.contacts.find((c) => c.id !== exceptId && (c.email === email || c.otherEmails.includes(email)));
}
const ownerText = (c: ContactRec) => {
  const company = c.companyId ? findCompany(c.companyId)?.name : null;
  return `${c.email ?? 'This email'} already belongs to ${c.name}${company ? ` at ${company}` : ''}`;
};

export function computeChanges(req: ClientUpdateRequestRec): ClientUpdateChange[] {
  const company = findCompany(req.companyId);
  if (!company) return [];
  const out: ClientUpdateChange[] = [];
  const now = companyData(company);

  for (const field of COMPANY_FIELDS) {
    if (companyKey(now, field) === companyKey(req.data.company, field)) continue;
    out.push({
      key: `company:${field}`,
      kind: 'company',
      field,
      label: COMPANY_LABELS[field],
      current: companyText(now, field),
      proposed: companyText(req.data.company, field),
      changedSince: companyKey(now, field) !== companyKey(req.base.company, field),
    });
  }

  const baseByRef = new Map(req.base.contacts.map((c) => [c.ref!, c]));
  const sentRefs = new Set<string>();
  req.data.contacts.forEach((sent, i) => {
    const contactId = sent.ref ? req.base.refs[sent.ref] : undefined;
    if (!sent.ref || !contactId) {
      const owner = emailOwner(sent.email);
      out.push({ key: `add:${i}`, kind: 'add', contact: contactData(sent), problem: owner ? ownerText(owner) : null });
      return;
    }
    sentRefs.add(sent.ref);
    const current = db.contacts.find((c) => c.id === contactId);
    const base = baseByRef.get(sent.ref)!;
    const fields: ClientUpdateValueChange<ClientUpdateContactField>[] = [];
    for (const field of CONTACT_FIELDS) {
      const was = current ? contactText(current, field) : contactText(base, field);
      const proposed = contactText(sent, field);
      if (was === proposed) continue;
      fields.push({ field, label: CONTACT_LABELS[field], current: was, proposed, changedSince: current ? was !== contactText(base, field) : false });
    }
    if (!fields.length) return;
    let problem: string | null = null;
    if (!current) problem = 'This contact was deleted from the helpdesk';
    else if (current.companyId !== company.id) problem = `This contact is no longer at ${company.name}`;
    else {
      const owner = emailOwner(sent.email, current.id);
      if (owner && fields.some((f) => f.field === 'email')) problem = ownerText(owner);
    }
    out.push({ key: `update:${sent.ref}`, kind: 'update', contactId, name: current?.name ?? base.name, fields, problem });
  });

  for (const base of req.base.contacts) {
    if (sentRefs.has(base.ref!)) continue;
    const contactId = req.base.refs[base.ref!]!;
    const current = db.contacts.find((c) => c.id === contactId);
    // Already gone from the company: nothing to do
    if (!current || current.companyId !== company.id) continue;
    out.push({
      key: `remove:${base.ref}`,
      kind: 'remove',
      contactId,
      contact: contactData(current),
      openTicketCount: db.tickets.filter((t) => t.requesterId === contactId && !t.mergedIntoId && isActive(t)).length,
    });
  }
  return out;
}

function toRequest(r: ClientUpdateRequestRec): ClientUpdateRequest {
  const link = db.clientUpdateLinks.find((l) => l.id === r.linkId);
  const company = findCompany(r.companyId);
  return {
    id: r.id,
    reference: clientUpdateReference(r.number),
    status: r.status,
    company: company ? { id: company.id, name: company.name } : null,
    companyName: r.companyName,
    link: { id: r.linkId, email: link?.email ?? null, createdBy: agentRef(link?.createdById ?? null) },
    notes: r.notes,
    submittedAt: r.submittedAt,
    ip: r.ip,
    userAgent: r.userAgent,
    changes: r.status === 'pending' ? computeChanges(r) : (r.decidedChanges ?? []),
    applied: r.applied,
    decidedAt: r.decidedAt,
    decidedBy: r.decidedById ? agentRef(r.decidedById) : null,
    rejectReason: r.rejectReason,
  };
}

function toLink(l: ClientUpdateLinkRec): ClientUpdateLink {
  const company = findCompany(l.companyId);
  const req = l.requestId ? db.clientUpdateRequests.find((r) => r.id === l.requestId) : undefined;
  return {
    id: l.id,
    company: company ? { id: company.id, name: company.name } : null,
    email: l.email,
    note: l.note,
    status: linkStatus(l),
    expiryDays: l.expiryDays,
    createdBy: agentRef(l.createdById),
    createdAt: l.createdAt,
    expiresAt: l.expiresAt,
    openedAt: l.openedAt,
    submittedAt: l.submittedAt,
    revokedAt: l.revokedAt,
    request: req ? { id: req.id, reference: clientUpdateReference(req.number) } : null,
  };
}

// ---------------------------------------------------------------------------
// Links (agents who manage clients)
// ---------------------------------------------------------------------------

export function listLinks(ctx: Ctx, query: { companyId?: ID }): ClientUpdateLink[] {
  requirePermission(ctx, 'clients.manage');
  return db.clientUpdateLinks
    .filter((l) => !query.companyId || l.companyId === query.companyId)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .map(toLink);
}

function findLink(id: ID) {
  const l = db.clientUpdateLinks.find((x) => x.id === id);
  if (!l) throw notFound('Update link');
  return l;
}

/** A company has one working link at a time: a new one withdraws the company's unused links. */
export function createLink(ctx: Ctx, input: ClientUpdateLinkInput & { expiryDays: number }): ClientUpdateLinkCreated {
  requirePermission(ctx, 'clients.manage');
  const company = findCompany(input.companyId);
  if (!company) throw invalid('Company not found', { companyId: 'Choose a company' });
  const at = Date.now();
  let replaced = 0;
  for (const l of db.clientUpdateLinks) {
    if (l.companyId === company.id && linkStatus(l, at) === 'active') {
      l.revokedAt = new Date(at).toISOString();
      replaced++;
    }
  }
  const token = newToken();
  const link: ClientUpdateLinkRec = {
    id: newId('cul'),
    tokenHash: hashToken(token),
    companyId: company.id,
    email: input.email ?? null,
    note: input.note ?? null,
    expiryDays: input.expiryDays,
    createdById: ctx.agent.id,
    createdAt: new Date(at).toISOString(),
    expiresAt: new Date(at + input.expiryDays * DAY_MS).toISOString(),
    openedAt: null,
    submittedAt: null,
    revokedAt: null,
    requestId: null,
    snapshot: null,
    refs: {},
    nextRef: 1,
  };
  db.clientUpdateLinks.push(link);
  changed();
  return { link: toLink(link), token, replaced };
}

export function revokeLink(ctx: Ctx, id: ID): ClientUpdateLink {
  requirePermission(ctx, 'clients.manage');
  const link = findLink(id);
  const status = linkStatus(link);
  if (status === 'submitted') throw conflict('This link was already used. Review the request instead.');
  if (status === 'revoked') throw conflict('This link is already revoked.');
  link.revokedAt = nowIso();
  changed();
  return toLink(link);
}

export function regenerateLink(ctx: Ctx, id: ID): ClientUpdateLinkCreated {
  requirePermission(ctx, 'clients.manage');
  const link = findLink(id);
  const status = linkStatus(link);
  if (status === 'submitted') throw conflict('This link was already used, so it can’t be regenerated.');
  if (status === 'revoked') throw conflict('This link was revoked. Create a new link instead.');
  if (!findCompany(link.companyId)) throw conflict('The company was deleted.');
  const token = newToken();
  link.tokenHash = hashToken(token);
  link.expiresAt = new Date(Date.now() + link.expiryDays * DAY_MS).toISOString();
  changed();
  return { link: toLink(link), token, replaced: 0 };
}

// ---------------------------------------------------------------------------
// Public form (no session: the token is the only credential)
// ---------------------------------------------------------------------------

const unavailable = () => new HttpError(404, 'link_unavailable', 'This link is not valid. It may have expired or been withdrawn.');
const used = () => new HttpError(410, 'link_used', 'This form has already been submitted.');

function linkForToken(token: string) {
  if (!/^[A-Za-z0-9_-]{43}$/.test(token)) throw unavailable();
  const hash = hashToken(token);
  const link = db.clientUpdateLinks.find((l) => l.tokenHash === hash);
  if (!link) throw unavailable();
  const status = linkStatus(link);
  if (status === 'submitted') throw used();
  if (status !== 'active') throw unavailable();
  const company = findCompany(link.companyId);
  // A deleted company's link answers like any other link that no longer works
  if (!company) throw unavailable();
  return { link, company };
}

/** The company's details now. What the client sees is kept as the base the changes are compared with. */
export function publicLink(token: string): PublicClientUpdateLink {
  const { link, company } = linkForToken(token);
  link.snapshot = snapshotFor(link, company);
  link.openedAt = nowIso();
  return {
    status: 'active',
    expiresAt: link.expiresAt,
    organisationName: CONFIG.organisationName,
    company: link.snapshot.company,
    contacts: link.snapshot.contacts,
    supportedUsers: company.supportedUsers,
  };
}

const sentContact = (c: ClientUpdateSubmissionData['contacts'][number], known: Record<string, ID>) => ({
  ref: c.ref && known[c.ref] ? c.ref : null,
  name: c.name.trim(),
  email: c.email ?? null,
  phone: c.phone ?? null,
  whatsapp: c.whatsapp ?? null,
  jobTitle: c.jobTitle ?? null,
});

export function submitPublic(token: string, input: ClientUpdateSubmissionData, meta: { ip: string | null; userAgent: string | null }): PublicOnboardingReceipt {
  const { link, company } = linkForToken(token);
  if (input.fax?.trim()) return { reference: clientUpdateReference(db.nextClientUpdateNumber) };
  // Sent without opening the form first (a script): the base is the company now
  const base = link.snapshot ?? snapshotFor(link, company);
  const at = nowIso();
  const req: ClientUpdateRequestRec = {
    id: newId('cur'),
    number: db.nextClientUpdateNumber++,
    linkId: link.id,
    companyId: company.id,
    companyName: company.name,
    base,
    data: {
      company: {
        name: input.company.name,
        website: input.company.website ?? null,
        phone: input.company.phone ?? null,
        domains: [...new Set(input.company.domains)],
        address: input.company.address,
      },
      contacts: input.contacts.map((c) => sentContact(c, base.refs)),
    },
    notes: input.notes ?? null,
    submittedAt: at,
    ip: meta.ip,
    userAgent: meta.userAgent?.slice(0, 300) ?? null,
    status: 'pending',
    decidedAt: null,
    decidedById: null,
    rejectReason: null,
    decidedChanges: null,
    applied: [],
  };
  db.clientUpdateRequests.push(req);
  link.submittedAt = at;
  link.requestId = req.id;
  alertClientUpdateSubmitted(req.id, computeChanges(req).length, at);
  changed();
  return { reference: clientUpdateReference(req.number) };
}

// ---------------------------------------------------------------------------
// Review (agents who manage clients)
// ---------------------------------------------------------------------------

export function listRequests(ctx: Ctx, query: { status?: ClientUpdateRequestStatus; companyId?: ID }): ClientUpdateRequestList {
  requirePermission(ctx, 'clients.manage');
  const all = db.clientUpdateRequests
    .filter((r) => !query.companyId || r.companyId === query.companyId)
    .sort((a, b) => b.submittedAt.localeCompare(a.submittedAt));
  return {
    items: all.filter((r) => !query.status || r.status === query.status).map(toRequest),
    pendingCount: all.filter((r) => r.status === 'pending').length,
  };
}

function findRequest(id: ID) {
  const r = db.clientUpdateRequests.find((x) => x.id === id);
  if (!r) throw notFound('Update request');
  return r;
}

export function getRequest(ctx: Ctx, id: ID): ClientUpdateRequest {
  requirePermission(ctx, 'clients.manage');
  return toRequest(findRequest(id));
}

function pending(r: ClientUpdateRequestRec) {
  if (r.status !== 'pending') throw conflict(`This request was already ${r.status}.`);
}

/**
 * Applies the chosen changes in one step. Everything is checked first against the result as a whole
 * (two contacts may swap email addresses), so a failure changes nothing.
 */
export function approve(ctx: Ctx, id: ID, input: ClientUpdateApproveInput): ClientUpdateRequest {
  requirePermission(ctx, 'clients.manage');
  const req = findRequest(id);
  pending(req);
  const company = findCompany(req.companyId);
  if (!company) throw conflict('The company was deleted, so these changes can’t be applied. Reject the request instead.');

  const changes = computeChanges(req);
  const byKey = new Map(changes.map((c) => [c.key, c]));
  const chosen = [...new Set(input.apply)];
  if (chosen.some((k) => !byKey.has(k))) throw conflict('The company or its contacts changed since you opened this request. Check the changes again.');
  if (changes.length && !chosen.length) throw invalid('Choose at least one change to apply, or reject the request.');
  const selected = chosen.map((k) => byKey.get(k)!);
  const blocked = selected.find((c) => (c.kind === 'add' || c.kind === 'update') && c.problem);
  if (blocked && (blocked.kind === 'add' || blocked.kind === 'update')) throw conflict(`Can’t apply this change: ${blocked.problem}`);

  // Company fields
  const nextCompany = { ...companyData(company) };
  for (const c of selected) {
    if (c.kind !== 'company') continue;
    (nextCompany as Record<string, unknown>)[c.field] = req.data.company[c.field];
  }
  checkCompany({ ...company, ...nextCompany } as unknown as CompanyData, company);

  // Contacts: the final email of every contact must be unique
  const sentByRef = new Map(req.data.contacts.filter((c) => c.ref).map((c) => [c.ref!, c]));
  const updates = selected.flatMap((c) => (c.kind === 'update' ? [{ id: c.contactId, data: sentByRef.get(c.key.slice('update:'.length))! }] : []));
  const adds = selected.flatMap((c) => (c.kind === 'add' ? [req.data.contacts[Number(c.key.slice('add:'.length))]!] : []));
  const finalEmail = new Map(db.contacts.map((c) => [c.id, c.email]));
  for (const u of updates) finalEmail.set(u.id, u.data.email);
  const seen = new Map<string, string>();
  for (const [cid, email] of finalEmail) if (email) seen.set(email, cid);
  for (const a of adds) {
    if (!a.email) continue;
    const owner = seen.get(a.email);
    if (owner) throw conflict(`${a.email} already belongs to ${db.contacts.find((c) => c.id === owner)?.name ?? 'another contact'}`);
    seen.set(a.email, 'new');
  }
  const counts = new Map<string, number>();
  for (const email of finalEmail.values()) if (email) counts.set(email, (counts.get(email) ?? 0) + 1);
  const clash = updates.find((u) => u.data.email && (counts.get(u.data.email) ?? 0) > 1);
  if (clash) throw conflict(`${clash.data.email} would belong to two contacts`);
  // An email may also be another contact's secondary address
  const secondaryOwner = (email: string | null, selfId?: ID) => (email ? db.contacts.find((c) => c.id !== selfId && c.otherEmails.includes(email)) : undefined);
  for (const [email, selfId] of [...updates.map((u) => [u.data.email, u.id] as const), ...adds.map((a) => [a.email, undefined] as const)]) {
    const owner = secondaryOwner(email, selfId);
    if (owner) throw conflict(`${email} already belongs to ${owner.name}`);
  }

  // Supported users: contacts joining, less those leaving in the same step
  const removing = selected.filter((c) => c.kind === 'remove').length;
  assertSupportedUsers(company, company, adds.length, { removing });

  // Everything checked: apply
  const at = nowIso();
  Object.assign(company, nextCompany);
  for (const u of updates) {
    const contact = db.contacts.find((c) => c.id === u.id)!;
    Object.assign(contact, { name: u.data.name, email: u.data.email, phone: u.data.phone, whatsapp: u.data.whatsapp, jobTitle: u.data.jobTitle });
  }
  for (const a of adds) {
    db.contacts.push({ id: newId('con'), ...contactData(a), otherEmails: [], companyId: company.id, vip: false, createdAt: at });
  }
  for (const c of selected) {
    if (c.kind !== 'remove') continue;
    const contact = db.contacts.find((x) => x.id === c.contactId);
    // Unlinked, not deleted: the contact and their tickets stay
    if (contact) contact.companyId = null;
  }

  Object.assign(req, {
    status: 'approved',
    decidedAt: at,
    decidedById: ctx.agent.id,
    decidedChanges: changes,
    applied: chosen,
  } satisfies Partial<ClientUpdateRequestRec>);
  resolveClientUpdate(req.id, at);
  rt.toAgents('config:changed', 'clients');
  changed();
  return toRequest(req);
}

export function reject(ctx: Ctx, id: ID, input: OnboardingRejectInput): ClientUpdateRequest {
  requirePermission(ctx, 'clients.manage');
  const req = findRequest(id);
  pending(req);
  const at = nowIso();
  Object.assign(req, {
    status: 'rejected',
    decidedAt: at,
    decidedById: ctx.agent.id,
    rejectReason: input.reason,
    decidedChanges: computeChanges(req),
  } satisfies Partial<ClientUpdateRequestRec>);
  resolveClientUpdate(req.id, at);
  changed();
  return toRequest(req);
}

// ---------------------------------------------------------------------------
// Seed
// ---------------------------------------------------------------------------

/** Demo data: one request waiting for review (Crescent Dental Clinics) and one unused link (Atlas Logistics). */
export function seedClientUpdates() {
  const H = 60 * 60_000;
  const link = (companyId: ID, createdById: ID, hoursAgo: number, extra: Partial<ClientUpdateLinkRec> = {}) => {
    const createdAt = new Date(Date.now() - hoursAgo * H).toISOString();
    const l: ClientUpdateLinkRec = {
      id: newId('cul'),
      tokenHash: hashToken(newToken()),
      companyId,
      email: null,
      note: null,
      expiryDays: 7,
      createdById,
      createdAt,
      expiresAt: new Date(new Date(createdAt).getTime() + 7 * DAY_MS).toISOString(),
      openedAt: null,
      submittedAt: null,
      revokedAt: null,
      requestId: null,
      snapshot: null,
      refs: {},
      nextRef: 1,
      ...extra,
    };
    db.clientUpdateLinks.push(l);
    return l;
  };

  link('cmp_1', 'agt_lead1', 20, { email: 'it@atlaslogistics.example', note: 'Annual check of contacts' });

  const crescent = findCompany('cmp_2');
  if (!crescent) return;
  const l = link('cmp_2', 'agt_admin', 30, { email: 'fatima@crescentdental.example' });
  const base = snapshotFor(l, crescent);
  l.snapshot = base;
  l.openedAt = new Date(Date.now() - 4 * H).toISOString();
  const sent = base.contacts
    // Dr. Hannah Lee left the clinic
    .filter((c) => c.name !== 'Dr. Hannah Lee')
    .map((c) => (c.name === 'Reception Desk' ? { ...c, phone: '+971 4 555 0299', whatsapp: '+971505550299' } : c));
  sent.push({
    ref: null,
    name: 'Omar Siddiqui',
    email: 'omar.siddiqui@crescentdental.example',
    phone: '+971 50 555 0244',
    whatsapp: null,
    jobTitle: 'Practice Manager',
  });
  const req: ClientUpdateRequestRec = {
    id: newId('cur'),
    number: db.nextClientUpdateNumber++,
    linkId: l.id,
    companyId: crescent.id,
    companyName: crescent.name,
    base,
    data: {
      company: { ...base.company, phone: '+971 4 555 0200', address: { ...base.company.address, line2: 'Clinic 3, Ground floor' } },
      contacts: sent,
    },
    notes: 'Hannah has left us. Omar joined as Practice Manager and should get updates about tickets.',
    submittedAt: new Date(Date.now() - 3 * H).toISOString(),
    ip: '203.0.113.41',
    userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 14_6) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Safari/605.1.15',
    status: 'pending',
    decidedAt: null,
    decidedById: null,
    rejectReason: null,
    decidedChanges: null,
    applied: [],
  };
  db.clientUpdateRequests.push(req);
  l.submittedAt = req.submittedAt;
  l.requestId = req.id;
  alertClientUpdateSubmitted(req.id, computeChanges(req).length, req.submittedAt);
}
