/**
 * Mock helpdesk API: REST under /api/v1 plus Socket.IO, backed by an in-memory store.
 * Same contract as the real backend (see @helpdesk/api), so the web app is unaware it is a mock.
 */
import { createServer } from 'node:http';
import cors from 'cors';
import express, { type NextFunction, type Request, type Response } from 'express';
import { Server } from 'socket.io';
import {
  ATTACHMENT_LIMITS,
  createSignatureSchema,
  updateSignatureSchema,
  formatBytes,
  agentSchema,
  availabilitySchema,
  bulkUpdateSchema,
  cannedResponseSchema,
  categorySchema,
  companySchema,
  companyActiveSchema,
  deleteCompanySchema,
  COMPANY_STATUSES,
  planOrderSchema,
  planSchema,
  slaPolicySchema,
  contactSchema,
  conversationSchema,
  createChildrenSchema,
  createTicketSchema,
  dashboardQuerySchema,
  performanceExportSchema,
  performanceQuerySchema,
  linkChildSchema,
  exportSchema,
  groupSchema,
  loginSchema,
  manualTimeSchema,
  mergeSchema,
  clientUpdateApproveSchema,
  clientUpdateLinkSchema,
  clientUpdateListQuerySchema,
  clientUpdateSubmissionSchema,
  onboardingApproveSchema,
  onboardingLinkSchema,
  onboardingListQuerySchema,
  onboardingRejectSchema,
  onboardingSubmissionSchema,
  profileSchema,
  roleSchema,
  routingRuleSchema,
  savedViewSchema,
  statusSchema,
  tagSchema,
  ticketListQuerySchema,
  updateTicketSchema,
  type ApiErrorBody,
  type ClientEvents,
  type DemoAccount,
  type HelpdeskConfig,
  type ServerEvents,
} from '@helpdesk/api';
import { z } from 'zod';
import { agentForToken, contextFor, createSession, requirePermission, sweepSessions, ticketAudience, type Ctx } from './access';
import { demoAccountsListed, demoLoginEnabled, DEV_DEMO_PASSWORD, production } from './config';
import * as admin from './admin';
import { dashboardSummary } from './dashboard';
import { clientFollowUps, CONFIG, db, inboundTemplates } from './db';
import * as notifications from './notifications';
import * as onboarding from './onboarding';
import * as clientUpdates from './client-updates';
import * as performance from './performance';
import { rateLimit } from './rate-limit';
import * as plans from './plans';
import { recalculateCompanySla } from './tickets';
import { HttpError, invalid, validate } from './errors';
import { exportTickets } from './export';
import * as files from './files';
import * as integration from './integration';
import * as signatures from './signatures';
import * as presence from './presence';
import { bindRealtime, rt } from './realtime';
import { toAgent, toMe, toRole, toRoutingRule } from './serialize';
import * as tickets from './tickets';
import { checkFileStorage, fileStorageLabel, fileStorageProblems, readFile, StorageUnavailableError } from './file-store';

const PORT = Number(process.env.PORT ?? 4000);
const LATENCY_MS = Number(process.env.MOCK_LATENCY_MS ?? 150);
const SIMULATE = process.env.MOCK_SIMULATE !== 'off';
// Demo server: any origin by default, so the app also works from a phone on the same network
const ORIGIN: string | boolean = process.env.WEB_ORIGIN ?? true;

const app = express();
app.disable('x-powered-by');

// ---------------------------------------------------------------------------
// Public onboarding form. Mounted before everything else: its own CORS (the web app's host only),
// a small body limit, rate limits, and no session handling at all. The link token is the only credential.
// ---------------------------------------------------------------------------

const publicApi = express.Router();
publicApi.use(
  cors((req, callback) => {
    const origin = req.header('origin');
    let allowed = false;
    if (origin) {
      if (typeof ORIGIN === 'string') allowed = origin === ORIGIN;
      else {
        try {
          // The web app is served from the same host as the API (different port)
          allowed = new URL(origin).hostname === (req.header('host') ?? '').replace(/:\d+$/, '');
        } catch {
          allowed = false;
        }
      }
    }
    callback(null, { origin: allowed, methods: ['GET', 'POST'] });
  }),
);
publicApi.use((_req, res, next) => {
  res.set({ 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer', 'X-Robots-Tag': 'noindex, nofollow' });
  next();
});
// Room for the longest form: 100 other contacts and the notes
publicApi.use(express.json({ limit: '96kb' }));
const publicRoute =
  (handler: (req: Request) => unknown, status = 200) =>
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      res.status(status).json(await handler(req));
    } catch (err) {
      next(err);
    }
  };
publicApi.get(
  '/onboarding/:token',
  rateLimit({ name: 'onboarding-view', limit: 20, windowMs: 60_000, message: 'Too many requests. Please wait a minute and try again.' }),
  publicRoute((req) => onboarding.publicLink(param(req, 'token'))),
);
publicApi.post(
  '/onboarding/:token',
  rateLimit({ name: 'onboarding-submit', limit: 5, windowMs: 60 * 60_000, message: 'Too many submissions from your network. Please try again in an hour.' }),
  publicRoute(
    (req) =>
      onboarding.submitPublic(param(req, 'token'), validate(onboardingSubmissionSchema, req.body), {
        ip: req.ip ?? null,
        userAgent: req.header('user-agent') ?? null,
      }),
    201,
  ),
);
// Details-update form for an existing client: same protections, its own limits
publicApi.get(
  '/client-updates/:token',
  rateLimit({ name: 'client-update-view', limit: 20, windowMs: 60_000, message: 'Too many requests. Please wait a minute and try again.' }),
  publicRoute((req) => clientUpdates.publicLink(param(req, 'token'))),
);
publicApi.post(
  '/client-updates/:token',
  rateLimit({ name: 'client-update-submit', limit: 5, windowMs: 60 * 60_000, message: 'Too many submissions from your network. Please try again in an hour.' }),
  publicRoute(
    (req) =>
      clientUpdates.submitPublic(param(req, 'token'), validate(clientUpdateSubmissionSchema, req.body), {
        ip: req.ip ?? null,
        userAgent: req.header('user-agent') ?? null,
      }),
    201,
  ),
);
publicApi.use((err: unknown, _req: Request, res: Response, next: NextFunction) => {
  if (typeof err === 'object' && err !== null && (err as { type?: string }).type === 'entity.too.large') {
    res.status(413).json({ code: 'too_large', message: 'The form is too long. Shorten the notes and try again.' } satisfies ApiErrorBody);
    return;
  }
  next(err);
});
app.use('/api/v1/public', publicApi);

app.use(cors({ origin: ORIGIN, exposedHeaders: ['Content-Disposition'] }));
app.use(express.json({ limit: '1mb' }));
// Realistic network latency so loading states are visible during the demo
app.use((_req, _res, next) => setTimeout(() => next(), LATENCY_MS));

// GS Chat (server to server): any request carrying X-Service-Key is handled, and limited, by the integration router
const gschat = integration.integrationRouter();
app.use('/api/v1', (req, res, next) => (req.header('x-service-key') !== undefined ? gschat(req, res, next) : next()));

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

const bearer = (req: Request) => req.header('authorization')?.replace(/^Bearer\s+/i, '') || undefined;
const ctxOf = (req: Request): Ctx => contextFor(bearer(req), req.ip ?? null, req.header('x-client') ?? undefined);
const param = (req: Request, name: string) => String(req.params[name]);

type Handler = (req: Request, ctx: Ctx) => unknown;

/** An authenticated route: resolves the agent, runs the handler, sends JSON (or 204 when nothing is returned). */
function route(handler: Handler) {
  return async (req: Request, res: Response, next: NextFunction) => {
    try {
      const result = await handler(req, ctxOf(req));
      if (result === undefined) res.status(204).end();
      else res.json(files.signFileLinks(result));
    } catch (err) {
      next(err);
    }
  };
}

const LIST_KEYS = ['statusIds', 'statusCategories', 'priorities', 'sources', 'assignees', 'groupIds', 'companyIds', 'categoryIds', 'tags'] as const;

/** Query strings carry lists as "a,b,c" and booleans as "true". */
function parseListQuery(query: Request['query']) {
  const raw: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(query)) {
    if (typeof value !== 'string' || value === '') continue;
    if ((LIST_KEYS as readonly string[]).includes(key))
      raw[key] = value
        .split(',')
        .map((v) => v.trim())
        .filter(Boolean);
    else if (key === 'vipOnly') raw[key] = value === 'true';
    else raw[key] = value;
  }
  return validate(ticketListQuerySchema, raw);
}

const optionalQuery = (req: Request, key: string) => (typeof req.query[key] === 'string' && req.query[key] ? String(req.query[key]) : undefined);

// ---------------------------------------------------------------------------
// Auth (mock Microsoft 365 SSO and demo password)
// ---------------------------------------------------------------------------

const api = express.Router();

const notFoundRoute = () => new HttpError(404, 'not_found', 'Route not found');

// Lists every account for the sign-in page's picker: development, or a review deployment (HELPDESK_DEMO_ACCOUNTS=on)
api.get('/auth/demo-accounts', (_req, res, next) => {
  if (!demoAccountsListed) return next(notFoundRoute());
  const accounts: DemoAccount[] = db.agents.filter((a) => a.active).map((a) => ({ email: a.email, name: a.name, roleName: toRole(a.roleId).name }));
  res.json(accounts);
});

function signIn(email: string) {
  const agent = db.agents.find((a) => a.email.toLowerCase() === email.toLowerCase());
  if (!agent) throw new HttpError(401, 'invalid_credentials', 'No agent account uses this email address.');
  const token = createSession(agent);
  return { token, me: toMe(agent) };
}

const loginLimit = rateLimit({ name: 'login', limit: 20, windowMs: 10 * 60_000, message: 'Too many sign-in attempts. Please wait a few minutes.' });

api.post('/auth/login', loginLimit, (req, res, next) => {
  try {
    const input = validate(loginSchema, req.body);
    if (input.password !== CONFIG.demoPassword) throw new HttpError(401, 'invalid_credentials', 'Email or password is incorrect.');
    res.json(signIn(input.email));
  } catch (err) {
    next(err);
  }
});

// Simulated Microsoft 365 SSO: trusts the email address alone, so it exists only in local development.
// Production replaces it with the real Microsoft sign-in (the token is verified on the server).
api.post('/auth/microsoft', loginLimit, (req, res, next) => {
  try {
    if (!demoLoginEnabled) throw notFoundRoute();
    const { email } = validate(z.object({ email: z.email({ error: 'Enter a valid email address' }) }), req.body);
    res.json(signIn(email));
  } catch (err) {
    next(err);
  }
});

api.post('/auth/logout', (req, res) => {
  const token = bearer(req);
  if (token) db.sessions.delete(token);
  rt.dropRevokedSockets();
  res.status(204).end();
});

api.get(
  '/config',
  route((): HelpdeskConfig => ({
    supportEmail: CONFIG.supportEmail,
    ticketPrefix: CONFIG.ticketPrefix,
    organisationName: CONFIG.organisationName,
  })),
);

// ---------------------------------------------------------------------------
// Dashboard
// ---------------------------------------------------------------------------

api.get(
  '/dashboard',
  route((req, ctx) =>
    dashboardSummary(ctx, validate(dashboardQuerySchema, { scope: optionalQuery(req, 'scope') ?? 'me', range: optionalQuery(req, 'range') ?? '7d' })),
  ),
);

// Performance: visibility is decided per agent inside the module (own figures always; team or everyone by privilege)
const performanceQuery = (req: Request) => validate(performanceQuerySchema, { range: optionalQuery(req, 'range') ?? 'today' });
api.get(
  '/performance',
  route((req, ctx) => performance.overview(ctx, performanceQuery(req))),
);
api.get(
  '/performance/live',
  route((_req, ctx) => performance.live(ctx)),
);
api.get(
  '/performance/agents/:id',
  route((req, ctx) => performance.agentDetail(ctx, param(req, 'id'), performanceQuery(req))),
);

// ---------------------------------------------------------------------------
// Me
// ---------------------------------------------------------------------------

api.get(
  '/me',
  route((_req, ctx) => toMe(ctx.agent)),
);
api.patch(
  '/me',
  route((req, ctx) => admin.updateProfile(ctx, validate(profileSchema, req.body))),
);
api.patch(
  '/me/availability',
  route((req, ctx) => admin.setAvailability(ctx, validate(availabilitySchema, req.body))),
);
api.get(
  '/me/signatures',
  route((_req, ctx) => signatures.listSignatures(ctx)),
);
api.post(
  '/me/signatures',
  route((req, ctx) => signatures.createSignature(ctx, validate(createSignatureSchema, req.body))),
);
api.patch(
  '/me/signatures/:id',
  route((req, ctx) => signatures.updateSignature(ctx, param(req, 'id'), validate(updateSignatureSchema, req.body))),
);
api.post(
  '/me/signatures/:id/duplicate',
  route((req, ctx) => signatures.duplicateSignature(ctx, param(req, 'id'))),
);
api.delete(
  '/me/signatures/:id',
  route((req, ctx) => signatures.deleteSignature(ctx, param(req, 'id'))),
);
api.get(
  '/me/timer',
  route((_req, ctx) => tickets.timerState(ctx.agent.id)),
);
api.post(
  '/me/timer/pause',
  route((_req, ctx) => {
    tickets.stopTimer(ctx.agent.id, 'Paused');
    return tickets.timerState(ctx.agent.id);
  }),
);

// ---------------------------------------------------------------------------
// Tickets (static paths before /tickets/:id)
// ---------------------------------------------------------------------------

api.get(
  '/tickets',
  route((req, ctx) => tickets.listTickets(ctx, parseListQuery(req.query))),
);
api.post(
  '/tickets',
  route((req, ctx) => tickets.createTicket(ctx, validate(createTicketSchema, req.body))),
);
api.post(
  '/tickets/bulk',
  route((req, ctx) => tickets.bulkUpdate(ctx, validate(bulkUpdateSchema, req.body))),
);
api.post(
  '/tickets/merge',
  route((req, ctx) => tickets.mergeTickets(ctx, validate(mergeSchema, req.body))),
);
api.post('/performance/export', async (req, res, next) => {
  try {
    const file = await performance.exportPerformance(ctxOf(req), validate(performanceExportSchema, req.body));
    res.setHeader('Content-Type', file.contentType);
    res.setHeader('Content-Disposition', `attachment; filename="${file.fileName}"`);
    res.send(file.body);
  } catch (err) {
    next(err);
  }
});
api.post('/tickets/export', async (req, res, next) => {
  try {
    const file = await exportTickets(ctxOf(req), validate(exportSchema, req.body));
    res.setHeader('Content-Type', file.contentType);
    res.setHeader('Content-Disposition', `attachment; filename="${file.fileName}"`);
    res.send(file.body);
  } catch (err) {
    next(err);
  }
});

api.get(
  '/tickets/:id',
  route((req, ctx) => tickets.getTicket(ctx, param(req, 'id'))),
);
api.patch(
  '/tickets/:id',
  route((req, ctx) => tickets.updateTicket(ctx, param(req, 'id'), validate(updateTicketSchema, req.body))),
);
api.post(
  '/tickets/:id/opened',
  route((req, ctx) => tickets.ticketOpened(ctx, param(req, 'id'))),
);
api.get(
  '/tickets/:id/children',
  route((req, ctx) => tickets.listChildren(ctx, param(req, 'id'))),
);
api.post(
  '/tickets/:id/children',
  route((req, ctx) => tickets.createChildren(ctx, param(req, 'id'), validate(createChildrenSchema, req.body))),
);
api.post(
  '/tickets/:id/children/link',
  route((req, ctx) => tickets.linkChild(ctx, param(req, 'id'), validate(linkChildSchema, req.body))),
);
api.delete(
  '/tickets/:id/children/:childId',
  route((req, ctx) => tickets.unlinkChild(ctx, param(req, 'id'), param(req, 'childId'))),
);
// ---------------------------------------------------------------------------
// Files: attachments and signature images
// ---------------------------------------------------------------------------

// Raw body: the client always sends application/octet-stream, with the name and real type in headers
api.post(
  '/files',
  express.raw({ type: () => true, limit: ATTACHMENT_LIMITS.maxFileBytes }),
  route((req, ctx) =>
    files.saveUpload(ctx, req.header('x-file-name') ?? 'file', req.header('x-file-type') ?? '', Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0)),
  ),
);
// No session header (so <img> tags and new tabs can load it), but the link must carry a valid, unexpired signature
api.get('/files/:id/:name', (req, res, next) => {
  try {
    if (!files.fileLinkValid(param(req, 'id'), req.query.exp, req.query.sig)) throw new HttpError(404, 'not_found', 'File not found');
    const { file, headers } = files.fileForDownload(param(req, 'id'));
    readFile(file).then(
      (body) => {
        if (!body) return next(new HttpError(404, 'not_found', 'File not found'));
        res.set(headers);
        if (Buffer.isBuffer(body)) return void res.send(body);
        // A stream from Dropbox: a failure halfway ends the response rather than hanging it
        body.on('error', () => res.destroy());
        body.pipe(res);
      },
      (err: unknown) =>
        next(
          err instanceof StorageUnavailableError ? new HttpError(503, 'storage_unavailable', 'The file is temporarily unavailable. Try again shortly.') : err,
        ),
    );
  } catch (err) {
    next(err);
  }
});

api.get(
  '/tickets/:id/conversation',
  route((req, ctx) => tickets.conversation(ctx, param(req, 'id'))),
);
api.post(
  '/tickets/:id/conversation',
  route((req, ctx) => tickets.addConversation(ctx, param(req, 'id'), validate(conversationSchema, req.body))),
);
api.get(
  '/tickets/:id/activity',
  route((req, ctx) => tickets.ticketActivity(ctx, param(req, 'id'))),
);
api.get(
  '/tickets/:id/time',
  route((req, ctx) => tickets.ticketTime(ctx, param(req, 'id'))),
);
api.post(
  '/tickets/:id/time',
  route((req, ctx) => tickets.addManualTime(ctx, param(req, 'id'), validate(manualTimeSchema, req.body))),
);
api.post(
  '/tickets/:id/timer',
  route((req, ctx) => tickets.startTimer(ctx, param(req, 'id'))),
);
api.post(
  '/tickets/:id/macros/:cannedId/apply',
  route((req, ctx) => tickets.applyMacro(ctx, param(req, 'id'), param(req, 'cannedId'))),
);

// ---------------------------------------------------------------------------
// Notifications (in-app)
// ---------------------------------------------------------------------------

api.get(
  '/notifications',
  route((req, ctx) => notifications.listNotifications(ctx, ['1', 'true'].includes(String(req.query.unread)))),
);
api.post(
  '/notifications/read-all',
  route((_req, ctx) => notifications.markAllRead(ctx)),
);
api.post(
  '/notifications/:id/read',
  route((req, ctx) => notifications.markRead(ctx, param(req, 'id'))),
);

// ---------------------------------------------------------------------------
// Saved views and canned responses
// ---------------------------------------------------------------------------

api.get(
  '/views',
  route((_req, ctx) => admin.listViews(ctx)),
);
api.post(
  '/views',
  route((req, ctx) => admin.createView(ctx, validate(savedViewSchema, req.body))),
);
api.put(
  '/views/:id',
  route((req, ctx) => admin.updateView(ctx, param(req, 'id'), validate(savedViewSchema, req.body))),
);
api.delete(
  '/views/:id',
  route((req, ctx) => admin.deleteView(ctx, param(req, 'id'))),
);

api.get(
  '/canned-responses',
  route((_req, ctx) => admin.listCanned(ctx)),
);
api.post(
  '/canned-responses',
  route((req, ctx) => admin.createCanned(ctx, validate(cannedResponseSchema, req.body))),
);
api.put(
  '/canned-responses/:id',
  route((req, ctx) => admin.updateCanned(ctx, param(req, 'id'), validate(cannedResponseSchema, req.body))),
);
api.delete(
  '/canned-responses/:id',
  route((req, ctx) => admin.deleteCanned(ctx, param(req, 'id'))),
);

// ---------------------------------------------------------------------------
// Clients
// ---------------------------------------------------------------------------

/** ?status=active|inactive|expired; anything else is a 422 */
function companyStatusQuery(value: string | undefined) {
  if (value === undefined) return undefined;
  const parsed = z.enum(COMPANY_STATUSES).safeParse(value);
  if (!parsed.success) throw invalid('Unknown status', { status: 'Use active, inactive or expired' });
  return parsed.data;
}

api.get(
  '/companies',
  route((req) =>
    admin.listCompanies({
      q: optionalQuery(req, 'q'),
      vipOnly: req.query.vipOnly === 'true',
      planId: optionalQuery(req, 'planId'),
      status: companyStatusQuery(optionalQuery(req, 'status')),
    }),
  ),
);
api.get(
  '/companies/:id',
  route((req) => admin.getCompany(param(req, 'id'))),
);
api.post(
  '/companies',
  route((req, ctx) => admin.createCompany(ctx, validate(companySchema, req.body))),
);
api.put(
  '/companies/:id',
  route((req, ctx) => admin.updateCompany(ctx, param(req, 'id'), validate(companySchema, req.body))),
);
api.post(
  '/companies/:id/active',
  route((req, ctx) => admin.setCompanyActive(ctx, param(req, 'id'), validate(companyActiveSchema, req.body))),
);
api.delete(
  '/companies/:id',
  route((req, ctx) => admin.deleteCompany(ctx, param(req, 'id'), validate(deleteCompanySchema, req.body))),
);

// ---------------------------------------------------------------------------
// Client onboarding (links and review)
// ---------------------------------------------------------------------------

api.get(
  '/onboarding/links',
  route((_req, ctx) => onboarding.listLinks(ctx)),
);
api.post(
  '/onboarding/links',
  route((req, ctx) => onboarding.createLink(ctx, validate(onboardingLinkSchema, req.body))),
);
api.post(
  '/onboarding/links/:id/revoke',
  route((req, ctx) => onboarding.revokeLink(ctx, param(req, 'id'))),
);
api.post(
  '/onboarding/links/:id/regenerate',
  route((req, ctx) => onboarding.regenerateLink(ctx, param(req, 'id'))),
);
api.get(
  '/onboarding/submissions',
  route((req, ctx) => onboarding.listSubmissions(ctx, validate(onboardingListQuerySchema, { status: optionalQuery(req, 'status') }).status)),
);
api.get(
  '/onboarding/submissions/:id',
  route((req, ctx) => onboarding.getSubmission(ctx, param(req, 'id'))),
);
api.post(
  '/onboarding/submissions/:id/approve',
  route((req, ctx) => onboarding.approve(ctx, param(req, 'id'), validate(onboardingApproveSchema, req.body))),
);
api.post(
  '/onboarding/submissions/:id/reject',
  route((req, ctx) => onboarding.reject(ctx, param(req, 'id'), validate(onboardingRejectSchema, req.body))),
);

// ---------------------------------------------------------------------------
// Client details updates (links and review)
// ---------------------------------------------------------------------------

api.get(
  '/client-updates/links',
  route((req, ctx) => clientUpdates.listLinks(ctx, validate(clientUpdateListQuerySchema, { companyId: optionalQuery(req, 'companyId') }))),
);
api.post(
  '/client-updates/links',
  route((req, ctx) => clientUpdates.createLink(ctx, validate(clientUpdateLinkSchema, req.body))),
);
api.post(
  '/client-updates/links/:id/revoke',
  route((req, ctx) => clientUpdates.revokeLink(ctx, param(req, 'id'))),
);
api.post(
  '/client-updates/links/:id/regenerate',
  route((req, ctx) => clientUpdates.regenerateLink(ctx, param(req, 'id'))),
);
api.get(
  '/client-updates/requests',
  route((req, ctx) =>
    clientUpdates.listRequests(
      ctx,
      validate(clientUpdateListQuerySchema, { status: optionalQuery(req, 'status'), companyId: optionalQuery(req, 'companyId') }),
    ),
  ),
);
api.get(
  '/client-updates/requests/:id',
  route((req, ctx) => clientUpdates.getRequest(ctx, param(req, 'id'))),
);
api.post(
  '/client-updates/requests/:id/approve',
  route((req, ctx) => clientUpdates.approve(ctx, param(req, 'id'), validate(clientUpdateApproveSchema, req.body))),
);
api.post(
  '/client-updates/requests/:id/reject',
  route((req, ctx) => clientUpdates.reject(ctx, param(req, 'id'), validate(onboardingRejectSchema, req.body))),
);

api.get(
  '/contacts',
  route((req) => admin.listContacts({ q: optionalQuery(req, 'q'), companyId: optionalQuery(req, 'companyId'), vipOnly: req.query.vipOnly === 'true' })),
);
api.get(
  '/contacts/:id',
  route((req) => admin.getContact(param(req, 'id'))),
);
api.post(
  '/contacts',
  route((req, ctx) => admin.createContact(ctx, validate(contactSchema, req.body))),
);
api.put(
  '/contacts/:id',
  route((req, ctx) => admin.updateContact(ctx, param(req, 'id'), validate(contactSchema, req.body))),
);

// ---------------------------------------------------------------------------
// Ticket fields
// ---------------------------------------------------------------------------

api.get(
  '/statuses',
  route(() => admin.listStatuses()),
);
api.post(
  '/statuses',
  route((req, ctx) => admin.createStatus(ctx, validate(statusSchema, req.body))),
);
api.put(
  '/statuses/:id',
  route((req, ctx) => admin.updateStatus(ctx, param(req, 'id'), validate(statusSchema, req.body))),
);
api.delete(
  '/statuses/:id',
  route((req, ctx) => admin.deleteStatus(ctx, param(req, 'id'))),
);

api.get(
  '/categories',
  route(() => admin.listCategories()),
);
api.post(
  '/categories',
  route((req, ctx) => admin.createCategory(ctx, validate(categorySchema, req.body))),
);
api.put(
  '/categories/:id',
  route((req, ctx) => admin.updateCategory(ctx, param(req, 'id'), validate(categorySchema, req.body))),
);
api.delete(
  '/categories/:id',
  route((req, ctx) => admin.deleteCategory(ctx, param(req, 'id'))),
);

api.get(
  '/tags',
  route(() => admin.listTags()),
);
api.post(
  '/tags',
  route((req, ctx) => admin.createTag(ctx, validate(tagSchema, req.body))),
);
api.put(
  '/tags/:id',
  route((req, ctx) => admin.updateTag(ctx, param(req, 'id'), validate(tagSchema, req.body))),
);
api.delete(
  '/tags/:id',
  route((req, ctx) => admin.deleteTag(ctx, param(req, 'id'))),
);

// ---------------------------------------------------------------------------
// Agents, roles, groups, routing
// ---------------------------------------------------------------------------

api.get(
  '/agents',
  route(() => db.agents.map(toAgent)),
);
api.post(
  '/agents',
  route((req, ctx) => admin.createAgent(ctx, validate(agentSchema, req.body))),
);
api.put(
  '/agents/:id',
  route((req, ctx) => admin.updateAgent(ctx, param(req, 'id'), validate(agentSchema, req.body))),
);
api.patch(
  '/agents/:id/availability',
  route((req, ctx) => admin.setAgentAvailability(ctx, param(req, 'id'), validate(availabilitySchema, req.body))),
);

api.get(
  '/roles',
  route(() => db.roles.map((r) => toRole(r.id))),
);
api.post(
  '/roles',
  route((req, ctx) => admin.createRole(ctx, validate(roleSchema, req.body))),
);
api.put(
  '/roles/:id',
  route((req, ctx) => admin.updateRole(ctx, param(req, 'id'), validate(roleSchema, req.body))),
);
api.delete(
  '/roles/:id',
  route((req, ctx) => admin.deleteRole(ctx, param(req, 'id'))),
);

// SLA policies and plans: everyone can read them; changes need admin.service_plans
api.get(
  '/sla-policies',
  route(() => plans.listSlaPolicies()),
);
api.post(
  '/sla-policies',
  route((req, ctx) => plans.createSlaPolicy(ctx, validate(slaPolicySchema, req.body))),
);
api.put(
  '/sla-policies/:id',
  route((req, ctx) => plans.updateSlaPolicy(ctx, param(req, 'id'), validate(slaPolicySchema, req.body))),
);
api.delete(
  '/sla-policies/:id',
  route((req, ctx) => plans.deleteSlaPolicy(ctx, param(req, 'id'))),
);
api.get(
  '/plans',
  route(() => plans.listPlans()),
);
api.post(
  '/plans',
  route((req, ctx) => plans.createPlan(ctx, validate(planSchema, req.body))),
);
api.put(
  '/plans/order',
  route((req, ctx) => plans.reorderPlans(ctx, validate(planOrderSchema, req.body).ids)),
);
api.put(
  '/plans/:id',
  route((req, ctx) => plans.updatePlan(ctx, param(req, 'id'), validate(planSchema, req.body), (c, from) => recalculateCompanySla(c, { policy: from }, ctx))),
);
api.post(
  '/plans/:id/duplicate',
  route((req, ctx) => plans.duplicatePlan(ctx, param(req, 'id'))),
);
api.delete(
  '/plans/:id',
  route((req, ctx) => plans.deletePlan(ctx, param(req, 'id'))),
);

api.get(
  '/groups',
  route(() => admin.listGroups()),
);
api.post(
  '/groups',
  route((req, ctx) => admin.createGroup(ctx, validate(groupSchema, req.body))),
);
api.put(
  '/groups/:id',
  route((req, ctx) => admin.updateGroup(ctx, param(req, 'id'), validate(groupSchema, req.body))),
);

api.get(
  '/integrations/gschat',
  route((_req, ctx) => {
    requirePermission(ctx, 'admin.integrations');
    return integration.integrationStatus();
  }),
);

api.get(
  '/routing-rules',
  route((_req, ctx) => {
    requirePermission(ctx, 'admin.groups');
    return db.routing.map(toRoutingRule);
  }),
);
api.patch(
  '/routing-rules/:groupId',
  route((req, ctx) => admin.updateRouting(ctx, param(req, 'groupId'), validate(routingRuleSchema, req.body))),
);

app.use('/api/v1', api);
app.get('/health', (_req, res) => res.json({ ok: true }));

app.use((_req, res) => {
  const body: ApiErrorBody = { code: 'not_found', message: 'Route not found' };
  res.status(404).json(body);
});

// Express 5 requires the four-argument signature for error handlers
app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
  if (err instanceof HttpError) {
    const body: ApiErrorBody = { code: err.code, message: err.message, fields: err.fields };
    res.status(err.status).json(body);
    return;
  }
  if (typeof err === 'object' && err !== null && (err as { type?: string }).type === 'entity.too.large') {
    res.status(413).json({ code: 'too_large', message: `Files can be at most ${formatBytes(ATTACHMENT_LIMITS.maxFileBytes)}` } satisfies ApiErrorBody);
    return;
  }
  if (err instanceof SyntaxError) {
    res.status(400).json({ code: 'bad_request', message: 'Request body is not valid JSON' } satisfies ApiErrorBody);
    return;
  }
  console.error(err);
  res.status(500).json({ code: 'internal_error', message: 'Something went wrong on the server' } satisfies ApiErrorBody);
});

// ---------------------------------------------------------------------------
// Socket.IO: rooms "agents" (everyone) and "agent:<id>" (one agent's tabs)
// ---------------------------------------------------------------------------

const http = createServer(app);
const io = new Server<ClientEvents, ServerEvents>(http, { cors: { origin: ORIGIN } });

io.use((socket, next) => {
  const agent = agentForToken(typeof socket.handshake.auth.token === 'string' ? socket.handshake.auth.token : undefined);
  if (!agent) return next(new Error('unauthorized'));
  socket.data.agentId = agent.id;
  next();
});

io.on('connection', (socket) => {
  const agentId: string = socket.data.agentId;
  void socket.join(['agents', `agent:${agentId}`]);

  const agentRef = () => {
    const a = db.agents.find((x) => x.id === agentId);
    return a ? { id: a.id, name: a.name } : null;
  };
  // A socket may only report presence on tickets its agent can open
  const canOpen = (ticketId: unknown): ticketId is string => {
    if (typeof ticketId !== 'string') return false;
    try {
      tickets.visibleTicket(contextFor(socket.handshake.auth.token as string, null), ticketId);
      return true;
    } catch {
      return false;
    }
  };

  socket.on('presence:join', (ticketId) => {
    const ref = agentRef();
    if (ref && canOpen(ticketId)) presence.join(ticketId, ref, socket.id);
  });
  socket.on('presence:leave', (ticketId) => {
    if (typeof ticketId === 'string') presence.leave(ticketId, agentId, socket.id);
  });
  socket.on('presence:typing', (payload) => {
    const { ticketId, typing } = payload ?? {};
    if (typeof ticketId === 'string') presence.typing(ticketId, agentId, Boolean(typing));
  });
  socket.on('disconnect', () => presence.disconnect(agentId, socket.id));
});

/** Who received each ticket's last update, so agents who just lost access get one more and their lists drop it */
const lastAudience = new Map<string, string[]>();

bindRealtime({
  toAgents: (event, ...args) => io.to('agents').emit(event, ...(files.signFileLinks(args) as typeof args)),
  toAgent: (agentId, event, ...args) => io.to(`agent:${agentId}`).emit(event, ...(files.signFileLinks(args) as typeof args)),
  toTicket: (ticketId, event, ...args) => {
    const ticket = db.tickets.find((t) => t.id === ticketId);
    if (!ticket) return;
    const audience = ticketAudience(ticket);
    // Only a ticket's own summary goes to agents who just lost access; conversation and activity never do
    const summary = event === 'ticket:created' || event === 'ticket:updated' || event === 'ticket:assigned';
    const recipients = summary ? [...new Set([...audience, ...(lastAudience.get(ticketId) ?? [])])] : audience;
    if (summary) lastAudience.set(ticketId, audience);
    if (recipients.length) io.to(recipients.map((id) => `agent:${id}`)).emit(event, ...(files.signFileLinks(args) as typeof args));
  },
  dropRevokedSockets: () => {
    for (const socket of io.sockets.sockets.values()) {
      if (!agentForToken((socket.handshake.auth as { token?: string }).token)) socket.disconnect(true);
    }
  },
});

// ---------------------------------------------------------------------------
// Background jobs: SLA checks and a simulator for inbound email / WhatsApp
// ---------------------------------------------------------------------------

const pick = <T>(items: readonly T[]): T => items[Math.floor(Math.random() * items.length)]!;

function simulateInbound() {
  if (Math.random() < 0.55) {
    const template = pick(inboundTemplates);
    // Inactive and expired companies' contacts are skipped: their tickets would be refused
    const contact = pick(db.contacts.filter((c) => (template.source === 'email' ? c.email : (c.phone ?? c.whatsapp)) && tickets.canRaiseTickets(c.companyId)));
    if (contact) tickets.ingestNewTicket({ contact, ...template });
  } else {
    const active = db.tickets.filter((t) => !t.mergedIntoId && db.statuses.find((s) => s.id === t.statusId)?.category !== 'closed');
    if (active.length) tickets.ingestClientReply(pick(active).id, pick(clientFollowUps));
  }
}

// Production must not run with development secrets or the demo password
const problems = [
  ...(integration.usingDevServiceKey() ? ['GSCHAT_SERVICE_KEY'] : []),
  ...(integration.usingDevWebhookSecret() ? ['GSCHAT_WEBHOOK_SECRET'] : []),
  ...(CONFIG.demoPassword === DEV_DEMO_PASSWORD || CONFIG.demoPassword.length < 12 ? ['HELPDESK_DEMO_PASSWORD (12+ characters)'] : []),
  ...(process.env.HELPDESK_FILE_SECRET?.trim() ? [] : ['HELPDESK_FILE_SECRET']),
];
if (production && problems.length) {
  console.error(`Refusing to start in production. Set these environment variables: ${problems.join(', ')}`);
  process.exit(1);
}
// File storage asked for but not configured: never start and silently keep files in memory
const storageProblems = fileStorageProblems();
if (storageProblems.length) {
  console.error(`Refusing to start. Set these file storage variables: ${storageProblems.join(', ')}`);
  process.exit(1);
}
setInterval(sweepSessions, 5 * 60_000).unref();

tickets.seedTicketData();
integration.seedChatTicket();
integration.startIntegration();
const demoOnboardingToken = onboarding.seedOnboarding();
clientUpdates.seedClientUpdates();
setInterval(tickets.checkSlaBreaches, 30_000);
setInterval(admin.expireLeave, 15_000);
// Plan expiry reminders: now for the seeded companies, then every 15 minutes to catch each company's new day
notifications.checkPlanExpiry();
setInterval(() => notifications.checkPlanExpiry(), 15 * 60_000);
if (SIMULATE) setInterval(simulateInbound, 75_000);

http.listen(PORT, () => {
  console.log(`GSIT Helpdesk mock API on http://localhost:${PORT}/api/v1 (Socket.IO on the same port)`);
  if (SIMULATE) console.log('Simulator on: inbound email and WhatsApp every 75 seconds');
  if (fileStorageLabel() === 'memory') console.log('File storage: memory (set FILE_STORAGE=dropbox to hold uploaded files in Dropbox instead)');
  else void checkFileStorage();
  // Secrets never go to production logs
  if (!production) {
    console.log(`Demo password for every account: ${CONFIG.demoPassword}`);
    // The seeded "Falcon Freight" link. Tokens are stored hashed, so this is the one chance to see it.
    console.log(`Demo onboarding link: http://localhost:3000/onboard/${demoOnboardingToken}`);
  }
  if (integration.usingDevSecrets())
    console.warn(
      'GS Chat integration is using the development service key or webhook secret: set GSCHAT_SERVICE_KEY and GSCHAT_WEBHOOK_SECRET outside local development',
    );
});
