/**
 * GS Chat integration. GS Chat is a separate app: it calls this API server to server with a service key,
 * and receives ticket status and assignee changes through a signed webhook.
 *
 * The service key is accepted on four routes only:
 *   POST /api/v1/integration/files  upload a chat file for the ticket about to be created (raw bytes)
 *   POST /api/v1/tickets            create a ticket (Idempotency-Key required; replayed for 24 hours)
 *   GET  /api/v1/groups             groups, for routing
 *   GET  /api/v1/tickets/:id        status summary of a ticket created through this integration
 * Every other request carrying the key is refused with 403.
 */
import { createHash, createHmac, timingSafeEqual } from 'node:crypto';
import express, { Router, type NextFunction, type Request, type Response } from 'express';
import { z } from 'zod';
import { ATTACHMENT_LIMITS, CHAT_TRANSCRIPT_FILE_LIMITS, createTicketSchema, formatBytes, type Actor, type GsChatIntegrationStatus } from '@helpdesk/api';
import { db, type TicketRec } from './db';
import { conflict, HttpError, invalid, notFound, validate } from './errors';
import { GSCHAT_FILE_OWNER, quotePdf, routerPhotoPng, saveChatFile, seedChatFile, toAttachment } from './files';
import { rateLimit } from './rate-limit';
import { displayId, statusOf } from './serialize';
import { createTicketAs, ticketWatchers } from './tickets';

const env = (name: string, fallback: string) => process.env[name]?.trim() || fallback;
const DEV_KEY = 'dev-gschat-service-key-change-me';
const DEV_SECRET = 'dev-gschat-webhook-secret-change-me';

export const GSCHAT = {
  /** Sent by GS Chat as X-Service-Key */
  serviceKey: env('GSCHAT_SERVICE_KEY', DEV_KEY),
  /** Signs the webhooks sent to GS Chat */
  webhookSecret: env('GSCHAT_WEBHOOK_SECRET', DEV_SECRET),
  webhookUrl: env('GSCHAT_WEBHOOK_URL', 'http://localhost:4100/webhooks/service-desk'),
  /** "From chat" links are shown only for this origin */
  origin: env('GSCHAT_ORIGIN', 'http://localhost:3001'),
};

export const usingDevServiceKey = () => GSCHAT.serviceKey === DEV_KEY;
export const usingDevWebhookSecret = () => GSCHAT.webhookSecret === DEV_SECRET;
export const usingDevSecrets = () => usingDevServiceKey() || usingDevWebhookSecret();
const mask = (secret: string) => `${'•'.repeat(8)}${secret.slice(-4)}`;
const sha256 = (value: string) => createHash('sha256').update(value).digest();

/** Constant-time comparison (hashing first makes both sides the same length). */
function keyMatches(given: string | undefined) {
  return typeof given === 'string' && given.length > 0 && timingSafeEqual(sha256(given), sha256(GSCHAT.serviceKey));
}

/** A chat link is trusted only when it points at the configured GS Chat origin. */
export function trustedChatUrl(url: string | undefined): string | undefined {
  if (!url) return undefined;
  try {
    return new URL(url).origin === new URL(GSCHAT.origin).origin ? url : undefined;
  } catch {
    return undefined;
  }
}

/** What GS Chat may read about a ticket: no conversation, contact or internal data. */
export function ticketSummary(t: TicketRec) {
  const status = statusOf(t.statusId);
  const assignee = t.assigneeId ? db.agents.find((a) => a.id === t.assigneeId) : undefined;
  return {
    id: t.id,
    number: displayId(t.number),
    subject: t.subject,
    status: { id: status.id, name: status.name, category: status.category },
    assignee: assignee ? { id: assignee.id, name: assignee.name } : null,
    updatedAt: t.updatedAt,
  };
}

const stats = {
  lastRequestAt: null as string | null,
  lastWebhook: null as GsChatIntegrationStatus['lastWebhook'],
};

// ---------------------------------------------------------------------------
// Idempotency: the same key and body within 24 hours returns the original response
// ---------------------------------------------------------------------------

const IDEMPOTENCY_MS = 24 * 60 * 60_000;
const idempotency = new Map<string, { bodyHash: string; status: number; body: unknown; at: number }>();

function pruneIdempotency(now: number) {
  for (const [key, entry] of idempotency) if (now - entry.at > IDEMPOTENCY_MS) idempotency.delete(key);
}

// ---------------------------------------------------------------------------
// Routes
// ---------------------------------------------------------------------------

const actingAgentSchema = z.object({ actingAgentEmail: z.email({ error: 'Enter a valid email address' }).trim().toLowerCase().optional() });

function createFromChat(req: Request, res: Response) {
  const key = req.header('idempotency-key')?.trim();
  if (!key || key.length > 200) throw new HttpError(400, 'idempotency_key_required', 'Send an Idempotency-Key header (up to 200 characters)');
  const now = Date.now();
  pruneIdempotency(now);
  const bodyHash = createHash('sha256')
    .update(JSON.stringify(req.body ?? {}))
    .digest('hex');
  const previous = idempotency.get(key);
  if (previous) {
    if (previous.bodyHash !== bodyHash) throw conflict('This Idempotency-Key was already used for a different request');
    res.set('Idempotent-Replayed', 'true').status(previous.status).json(previous.body);
    return;
  }

  const { actingAgentEmail, ...rest } = (req.body ?? {}) as Record<string, unknown>;
  const acting = validate(actingAgentSchema, { actingAgentEmail });
  const input = validate(createTicketSchema, rest);
  const ref = input.externalRef;
  if (ref?.source !== 'chat') throw invalid('externalRef with source "chat" is required', { externalRef: 'Required' });
  if (ref.url && !trustedChatUrl(ref.url)) throw invalid('The chat link must point at GS Chat', { 'externalRef.url': `Use ${GSCHAT.origin}` });
  // The integration never assigns: round-robin decides, like for any new ticket
  delete input.assigneeId;
  // No group chosen in GS Chat ("Let GSIT Helpdesk route it") means route it, as for an email; the category is
  // always chosen here (GS Chat has no category field)
  if (!input.groupId) delete input.groupId;
  delete input.categoryId;
  const transcriptFiles = chatFilesFor(input.transcript ?? []);

  const agent = acting.actingAgentEmail ? db.agents.find((a) => a.active && a.email.toLowerCase() === acting.actingAgentEmail) : undefined;
  const actor: Actor = agent ? { type: 'agent', id: agent.id, name: agent.name } : { type: 'system', id: null, name: 'GS Chat integration' };
  const created = createTicketAs(
    input,
    actor,
    { source: 'api', ipAddress: req.ip ?? null },
    agent ? `Created via GS Chat from conversation ${ref.id}` : `Created via GS Chat from conversation ${ref.id} (no matching GSIT Helpdesk agent)`,
    { transcriptFiles: transcriptFiles.map((files) => files.map(toAttachment)) },
  );
  // Each copied file belongs to this ticket from now on and can't be attached anywhere else
  for (const f of transcriptFiles.flat()) f.ticketId = created.id;
  const t = db.tickets.find((x) => x.id === created.id)!;
  const body = ticketSummary(t);
  idempotency.set(key, { bodyHash, status: 201, body, at: now });
  res.status(201).json(body);
}

/**
 * The files named on each transcript line: uploaded by GS Chat, not yet on a ticket, each named once, and within
 * the per-ticket limits. Anything else refuses the whole request, so no ticket is created half-checked.
 */
function chatFilesFor(transcript: { attachmentIds?: string[] }[]) {
  const seen = new Set<string>();
  let total = 0;
  const lines = transcript.map((line, i) =>
    (line.attachmentIds ?? []).map((id) => {
      const f = db.files.find((x) => x.id === id && x.ownerId === GSCHAT_FILE_OWNER);
      if (!f) throw invalid('A chat file is missing. Upload it again through /integration/files.', { [`transcript.${i}.attachmentIds`]: 'File not found' });
      if (f.ticketId || seen.has(id)) throw conflict(`${f.name} is already on a ticket`, { [`transcript.${i}.attachmentIds`]: 'Already used' });
      seen.add(id);
      total += f.size;
      return f;
    }),
  );
  if (seen.size > CHAT_TRANSCRIPT_FILE_LIMITS.maxFiles) throw invalid(`A ticket can carry up to ${CHAT_TRANSCRIPT_FILE_LIMITS.maxFiles} chat files`);
  if (total > CHAT_TRANSCRIPT_FILE_LIMITS.maxTotalBytes)
    throw invalid(`Chat files add up to ${formatBytes(total)}; a ticket can carry up to ${formatBytes(CHAT_TRANSCRIPT_FILE_LIMITS.maxTotalBytes)}`);
  return lines;
}

const uploadHeaders = z.object({
  name: z.string().min(1, { error: 'Send X-File-Name' }).max(400),
  type: z.string().max(200).default('application/octet-stream'),
  sourceFileId: z.string().trim().min(1, { error: 'Send X-Source-File-Id' }).max(100),
  ticketRequest: z.string().trim().min(1, { error: 'Send X-Ticket-Request (the Idempotency-Key the ticket will use)' }).max(200),
});

/** A chat file for the ticket GS Chat is about to create. Same rules as an agent's upload. */
async function uploadChatFile(req: Request, res: Response) {
  const h = validate(uploadHeaders, {
    name: req.header('x-file-name') ?? '',
    type: req.header('x-file-type') || undefined,
    sourceFileId: req.header('x-source-file-id') ?? '',
    ticketRequest: req.header('x-ticket-request') ?? '',
  });
  const data = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0);
  if (!data.length) throw invalid('The file is empty');
  const f = await saveChatFile(h.name, h.type, data, `${h.ticketRequest}|${h.sourceFileId}`);
  if (f.ticketId) throw conflict(`${f.name} is already on a ticket`);
  res.status(201).json({ id: f.id, name: f.name, size: f.size });
}

type Handler = (req: Request, res: Response) => void | Promise<void>;
const wrap = (handler: Handler) => (req: Request, res: Response, next: NextFunction) => {
  try {
    void Promise.resolve(handler(req, res)).catch(next);
  } catch (err) {
    next(err);
  }
};

/** Mounted on /api/v1 for requests that carry X-Service-Key. */
export function integrationRouter() {
  const router = Router();
  router.use((req, _res, next) => {
    if (!keyMatches(req.header('x-service-key'))) return next(new HttpError(401, 'invalid_service_key', 'The service key is not valid'));
    stats.lastRequestAt = new Date().toISOString();
    next();
  });
  router.post(
    '/integration/files',
    // A ticket carries up to 50 files; this leaves room for retries without letting a leaked key flood storage
    rateLimit({ name: 'gschat-files', limit: 300, windowMs: 10 * 60_000, message: 'Too many file uploads. Try again in a few minutes.' }),
    express.raw({ type: () => true, limit: ATTACHMENT_LIMITS.maxFileBytes }),
    wrap(uploadChatFile),
  );
  router.post('/tickets', wrap(createFromChat));
  router.get(
    '/groups',
    wrap((_req, res) => {
      res.json(db.groups.map((g) => ({ id: g.id, name: g.name })));
    }),
  );
  router.get(
    '/tickets/:id',
    wrap((req, res) => {
      const t = db.tickets.find((x) => x.id === String(req.params.id));
      // Only tickets created through the integration; others look the same as missing ones
      if (!t || t.externalRef?.source !== 'chat') throw notFound('Ticket');
      res.json(ticketSummary(t));
    }),
  );
  router.use((_req, _res, next) =>
    next(
      new HttpError(
        403,
        'service_key_not_allowed',
        'The service key can only upload chat files, create tickets, list groups and read tickets created through GS Chat',
      ),
    ),
  );
  return router;
}

// ---------------------------------------------------------------------------
// Webhook to GS Chat: status and assignee changes of chat tickets
// ---------------------------------------------------------------------------

const RETRY_DELAYS = [2_000, 10_000, 30_000];
const lastSent = new Map<string, string>();
const pending = new Map<string, NodeJS.Timeout>();

async function deliver(ticketId: string, attempt = 0): Promise<void> {
  const t = db.tickets.find((x) => x.id === ticketId);
  if (!t) return;
  const body = JSON.stringify({ event: 'ticket.updated', ticket: ticketSummary(t), occurredAt: new Date().toISOString() });
  const timestamp = String(Math.floor(Date.now() / 1000));
  const signature = `sha256=${createHmac('sha256', GSCHAT.webhookSecret).update(`${timestamp}.${body}`).digest('hex')}`;
  let status = 0;
  try {
    const res = await fetch(GSCHAT.webhookUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Timestamp': timestamp, 'X-Signature': signature, 'User-Agent': 'GS-Service-Desk-Webhook/1' },
      body,
      signal: AbortSignal.timeout(5_000),
    });
    status = res.status;
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    stats.lastWebhook = { at: new Date().toISOString(), ok: true, status, ticket: displayId(t.number) };
  } catch (err) {
    if (attempt < RETRY_DELAYS.length) {
      setTimeout(() => void deliver(ticketId, attempt + 1), RETRY_DELAYS[attempt]);
      return;
    }
    stats.lastWebhook = { at: new Date().toISOString(), ok: false, status, ticket: displayId(t.number) };
    console.warn(`GS Chat webhook for ${displayId(t.number)} failed after ${RETRY_DELAYS.length} retries: ${err instanceof Error ? err.message : err}`);
  }
}

/** Never blocks the ticket change: delivery runs in the background, coalescing changes within 300 ms. */
function watch(t: TicketRec) {
  if (t.externalRef?.source !== 'chat') return;
  const state = `${t.statusId}|${t.assigneeId ?? ''}`;
  if (lastSent.get(t.id) === state) return;
  lastSent.set(t.id, state);
  clearTimeout(pending.get(t.id));
  pending.set(
    t.id,
    setTimeout(() => {
      pending.delete(t.id);
      void deliver(t.id);
    }, 300),
  );
}

export function startIntegration() {
  ticketWatchers.push(watch);
}

export function integrationStatus(): GsChatIntegrationStatus {
  return {
    serviceKey: mask(GSCHAT.serviceKey),
    webhookSecret: mask(GSCHAT.webhookSecret),
    webhookUrl: GSCHAT.webhookUrl,
    chatOrigin: GSCHAT.origin,
    usingDevDefaults: usingDevSecrets(),
    allowedRoutes: ['POST /api/v1/integration/files', 'POST /api/v1/tickets', 'GET /api/v1/groups', 'GET /api/v1/tickets/:id'],
    ticketsCreated: db.tickets.filter((t) => t.externalRef?.source === 'chat').length,
    lastRequestAt: stats.lastRequestAt,
    lastWebhook: stats.lastWebhook,
  };
}

// ---------------------------------------------------------------------------
// Seed: the ticket GS Chat's demo conversation C-1003 is linked to (fixed ID, see GS Chat's seed)
// ---------------------------------------------------------------------------

export const SEEDED_CHAT_TICKET_ID = 'tkt_chat_c1003';

export function seedChatTicket() {
  const khalid = db.contacts.find((c) => c.email === 'khalid@meridianhotels.example');
  const ajmal = db.agents.find((a) => a.email === 'ajmal@example.com');
  if (!khalid || !ajmal || db.tickets.some((t) => t.id === SEEDED_CHAT_TICKET_ID)) return;
  const minutesAgo = (m: number) => Date.now() - m * 60_000;
  // Files Khalid sent in the chat, copied onto the ticket
  const photo = seedChatFile('printer-status-lights.png', 'image/png', routerPhotoPng(), SEEDED_CHAT_TICKET_ID);
  const quote = seedChatFile(
    'Printer-service-quote.pdf',
    'application/pdf',
    quotePdf([
      'Service quotation',
      'Meridian Hotels - reception printer',
      'Fuser unit replacement: AED 650',
      'Call-out and labour: AED 250',
      'Valid for 30 days',
    ]),
    SEEDED_CHAT_TICKET_ID,
  );
  createTicketAs(
    {
      requesterId: khalid.id,
      subject: 'Reception printer jams on every second page',
      description: 'The printer at the front desk jams on every second page. Guests are waiting for invoices.',
      source: 'whatsapp',
      priority: 'high',
      groupId: 'grp_desktop',
      externalRef: { source: 'chat', id: 'C-1003', url: `${GSCHAT.origin}/c/conv_1003` },
      transcript: [
        {
          from: 'client',
          authorName: khalid.name,
          body: 'The printer at the front desk jams on every second page. Guests are waiting for invoices.',
          sentAt: new Date(minutesAgo(190)).toISOString(),
        },
        { from: 'client', authorName: khalid.name, body: '', sentAt: new Date(minutesAgo(188)).toISOString() },
        {
          from: 'agent',
          authorName: ajmal.name,
          body: 'Hi Khalid, we’ll send an engineer. I’m logging a ticket now so the on-site team picks it up.',
          sentAt: new Date(minutesAgo(180)).toISOString(),
        },
      ],
    },
    { type: 'agent', id: ajmal.id, name: ajmal.name },
    { source: 'api', ipAddress: null },
    'Created via GS Chat from conversation C-1003',
    { fixed: { id: SEEDED_CHAT_TICKET_ID, createdAt: minutesAgo(170) }, transcriptFiles: [[], [photo, quote], []] },
  );
  const t = db.tickets.find((x) => x.id === SEEDED_CHAT_TICKET_ID)!;
  lastSent.set(t.id, `${t.statusId}|${t.assigneeId ?? ''}`);
}
