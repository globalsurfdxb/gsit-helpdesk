# GSIT Helpdesk: in-house Freshservice replacement (web)

Agent workspace for the IT remote support team. Phase 1 covers the Freshservice part (tickets, clients, canned responses, roles and privileges). The chat app (WhatsApp and website bot, today in Freshchat) will be a separate app that creates tickets here through the API.

Design follows **GS HRMS** (`gs-hrms`): navy rail, gradient top bar, DM Sans, `#28469a` primary, small corner radii (8px cards and dialogs, 6px controls).

## Quick start

```bash
npm install
npm run dev        # mock API on :4000 and web app on :3000 (Turborepo)
```

Open http://localhost:3000 and sign in.

| Account             | Role        | Notes                                         |
| ------------------- | ----------- | --------------------------------------------- |
| muneer@example.com  | Super Admin | Every privilege                               |
| ajmal@example.com   | Lead        | Network & Server groups                       |
| nirmal@example.com  | Lead        | Desktop group; export **denied** individually |
| vishal@example.com  | Agent       | Merge **granted** individually                |
| rinshin@example.com | Agent       |                                               |
| saheer@example.com  | Agent       | Away; signature off by default                |
| goodwin@example.com | Agent       | Desktop & Server groups                       |

Password for every account: `demo1234` (set `HELPDESK_DEMO_PASSWORD` to change it). **Continue with Microsoft** simulates Microsoft 365 SSO with an account picker. The demo account list, the shared password and the simulated Microsoft sign-in exist in local development only (see [Sign-in and security](#sign-in-and-security)).

The mock API simulates inbound email and WhatsApp tickets and client replies every 75 seconds (turn off with `MOCK_SIMULATE=off`). Data is in memory and resets on restart.

## Configuration

| Variable                             | Where            | Default                                                                                                                         |
| ------------------------------------ | ---------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| `NEXT_PUBLIC_API_URL`                | web              | `http://localhost:4000`                                                                                                         |
| `PORT`                               | mock API         | `4000`                                                                                                                          |
| `WEB_ORIGIN`                         | mock API (CORS)  | `http://localhost:3000`                                                                                                         |
| `MOCK_LATENCY_MS`                    | mock API         | `150`                                                                                                                           |
| `MOCK_SIMULATE`                      | mock API         | on (`off` disables)                                                                                                             |
| `GSCHAT_SERVICE_KEY`                 | mock API         | development key (see Integration API)                                                                                           |
| `GSCHAT_WEBHOOK_SECRET`              | mock API         | development secret                                                                                                              |
| `GSCHAT_WEBHOOK_URL`                 | mock API         | `http://localhost:4100/webhooks/service-desk`                                                                                   |
| `GSCHAT_ORIGIN`                      | mock API         | `http://localhost:3001`                                                                                                         |
| `HELPDESK_DEMO_PASSWORD`             | mock API         | `demo1234`                                                                                                                      |
| `HELPDESK_FILE_SECRET`               | mock API         | random per start (file links then end on restart)                                                                               |
| `HELPDESK_DEMO_LOGIN`                | mock API         | on in development (`off` disables); always off in production                                                                    |
| `HELPDESK_DEMO_ACCOUNTS`             | mock API         | off in production; `on` lists the demo accounts for a review site's picker (the password is still required)                     |
| `NEXT_PUBLIC_HELPDESK_DEMO_LOGIN`    | web (build time) | account picker shown in development only; `on` keeps it on a review site, where it fills the email only                         |
| `NEXT_PUBLIC_HELPDESK_DEMO_PASSWORD` | web (build time) | empty; on a review site, the picker also fills this password (must equal `HELPDESK_DEMO_PASSWORD`; readable in the site's code) |

The GS Chat key and secret must match GS Chat's own settings. The mock API warns at startup while either is the development default.

**Production refuses to start** (`NODE_ENV=production`, exit code 1) until `GSCHAT_SERVICE_KEY`, `GSCHAT_WEBHOOK_SECRET`, `HELPDESK_FILE_SECRET` and `HELPDESK_DEMO_PASSWORD` (12+ characters, not `demo1234`) are set; the message names the missing ones. Production never prints the demo password or the demo onboarding link.

## Repository

```
apps/
  web/        Next.js 16 (App Router), Tailwind 4, TanStack Query 5
  mock-api/   Express 5 + Socket.IO, in-memory store; same contract as the real backend
packages/
  api/        Shared contract: types, zod schemas, REST client, Socket.IO events, query keys, formatters
  ui/         Component library and design tokens (GS HRMS look)
```

`packages/api` has no React dependency, so the React Native app can reuse it unchanged.

## Features

- **Dashboard** (`/dashboard`, second in the rail after Tickets): a greeting with today's SLA status, then six key figures (open, unassigned, overdue, at risk, resolved, median first response), each with the change from the previous period, a trend line and a link to the matching ticket list. Below them: ticket volume (created against resolved), SLA health (open tickets by timer state, and the share resolved within SLA), a _Needs attention_ list with live countdowns to each due time, open tickets by priority, new tickets by channel, team workload against round-robin limits (or _My capacity_ for an agent) and the companies with the most open tickets. A switch chooses **My work**, **My groups** (agents with the assign privilege and at least one group) or **All** (agents who can view all tickets), and another chooses **Today**, **7 days** or **30 days**; both stay in the URL. Figures refresh within about 5 seconds of a ticket change and every minute otherwise.
- **Sign-in:** Microsoft 365 SSO (simulated) or email and password. A demo account dropdown fills the form (development only).
- **Ticket list:** saved views (system, private, shared with groups or everyone), full filters (status, category, priority, source, agent, group, company, category, tags, VIP, SLA, created date), search, sort and quick-count tiles. Filters live in the URL. Bulk update, merge and export (Excel or CSV, columns selectable). Every demo role starts with its own saved views and some shared ones (for example Ajmal's network views, Nirmal's laptop rollout and Vishal's "My urgent work").
- **Ticket detail:** conversation with email headers, reply (To, Cc, Bcc, Subject, a signature picker with a live preview of each saved signature), private and public notes, canned responses by typing `/shortcut`, and a Freshservice-style details panel (contact, status, priority, group, agent, category, tags, Cc) that stays fixed and scrolls on its own, and can be resized or collapsed (remembered per browser). Also live presence (who is viewing and typing), SLA timers, ticket timer and manual time, activity log, and merge.
- **Child tickets:** split a parent ticket into child tickets, for example one per laptop in an Azure rollout. See [Child tickets](#child-tickets).
- **New ticket:** agents create tickets for an existing or new contact. Leave the agent empty to assign by round-robin.
- **Macros:** a canned response with actions (set status or priority, add or remove tags, assign an agent, move to a group, add a private note), up to 10, run in order. Picking a macro in the reply editor inserts its text and shows a confirmation bar listing the actions; the reply is still reviewed and sent by the agent. Macros without reply text are applied from the ticket's **More actions › Apply macro**. The API applies all actions or none: if the agent lacks a privilege for any action, nothing changes and the message names it. The ticket's activity log records one _applied a macro_ entry with every change. The Canned responses page marks macros and filters by type. Seeded examples: `/waiting`, `/escalate-network`, `/vpn-fixed`.
- **Availability and leave:** agents set themselves Online, Away, On leave or Offline from the account menu. _On leave_ asks for an optional return date and shows as "On leave until 18 Dec" in the top bar, agent pickers, the Agents page and the dashboard. When the date passes the agent goes offline. Admins can set any agent on leave or end it from the Agents page. Round-robin only picks online agents, so agents on leave are skipped.
- **Notifications:** a bell in the top bar with an unread count. When round-robin finds no agent for a ticket (nobody online, everyone on leave, or everyone at capacity), the ticket waits in the unassigned queue, its activity log records the reason, and the group's supervisors (members with _Assign and reassign_, plus agents who can view all tickets) get a notification and a toast. They can assign the ticket from the notification. It resolves itself once the ticket has an agent, and is not repeated until the ticket is unassigned again. Groups with round-robin switched off are not alerted.
- **Client onboarding:** _Clients › Onboarding_ (needs _Manage companies and contacts_). Create a single-use link (3, 7 or 14 days) and send it to a new client. The link opens a standalone form at `/onboard/<token>`: no sign-in, no app shell, and no access to anything else. The client enters company details, address, a main contact and up to five more contacts. Their request waits under _Requests_. Agents who manage clients get a notification and a toast. A reviewer can edit everything, set the plan or SLA policy, VIP flag and internal notes, then approve or reject the request. Approval either creates a new company or adds the contacts to an existing company, all in one step. Possible duplicates (same company name, a shared domain or a known contact email) are flagged. A rejection needs an internal reason. A company created this way shows which request it came from and who approved it. The mock API prints the seeded _Falcon Freight_ demo link when it starts.
- **Clients:** companies (address, domains, plan, SLA policy, VIP) and contacts (email, phone, WhatsApp, VIP). Each company page has a **Plan & SLA** card: the plan's features and coverage, the service levels that apply (from the plan, or an override), and the plan history. Agents who can manage clients choose a company's plan with a live card preview; when the policy changes, the due times of the company's open tickets are recalculated (targets already met stay as they were) after a confirmation, and each ticket's activity log records it. The companies list can be filtered by plan.
- **Settings** (gear at the bottom of the rail): opens the first page the agent can access (Agents for a Super Admin, Groups & routing for a Lead, Canned responses for an Agent). A left menu groups the pages by People (Agents, Roles & privileges, Groups & routing), Service (Plans, SLA policies), Tickets (Ticket fields) and Productivity (Canned responses), showing only the pages the agent's privileges allow; it becomes a page picker on small screens and is hidden for agents with a single page. The top bar shows a "Settings / Page" breadcrumb. **Canned responses** are available to every agent (personal, group, company or global, with placeholders such as `{{contact.first_name}}`).
- **Attachments:** attach files to replies and notes with the paperclip, by dragging them onto the composer or by pasting (screenshots included). Up to 10 files, 10 MB each and 25 MB per message; executables such as .exe and .bat are refused. Images show as thumbnails, other files as download cards.
- **Profile:** an identity panel (role, groups, contact details, availability, privilege summary) beside three tabs that follow the URL (`#details`, `#signatures`, `#privileges`): **Details** (editable name, title and phone, plus _My workload_: open tickets, SLA at risk or breached, and round-robin capacity, each linking to the ticket list), **Privileges** (every privilege by group, with personal grants and denials), and **Email signatures**: up to 10 named email signatures (for example Formal, Short, AMC clients). Each signature can be renamed, duplicated, deleted or set as the default; the default is added to replies automatically, and agents can switch or remove it per reply. The Outlook-style editor (bold, italic, underline, text size, colours, links to web, email or phone, alignment, and up to 3 inline images such as a logo or photo that can be resized and described) sits beside a live email preview with Desktop/Phone and Light/Dark modes. Unsaved edits are flagged, and switching signatures asks to save or discard. Signatures are stored as structured data, not HTML, so they cannot carry script, and each sent reply keeps a copy of the signature used.
- **Admin pages in Settings:** agents (filterable by role, e.g. `/admin/agents?roleId=role_engineer` for Agent; role IDs are unchanged from before the rename) with per-user privilege grants and denials; groups and round-robin; customisable statuses, categories and tags; and **Roles & privileges**: role cards with member avatars, an agent count linking to the filtered agent list, edit, duplicate, and delete for unused custom roles. Below them, a privilege comparison table across all roles (search, "Show differences only", per-group counts) where cells can be switched on or off and saved together; the confirmation lists what each role gains and loses and how many agents are affected. Super Admin always keeps every privilege. A **Personal changes** panel lists agents whose privileges differ from their role, with a shortcut to edit them.
- **Plans and SLA policies (Settings):** SLA policies set, per priority, the impact, remote and onsite response windows (e.g. 0–10 min remote, 1–4 hr onsite), a resolution target and approach; they are shown as an agreement table. The end of the remote window is the first-response timer. Plan templates (seeded: Essential, Business and Enterprise 360 AMC) have a tagline, features with values, coverage areas (IT, Cloud, Cybersecurity, AV, ELV, SIRA), scoping factors and a linked SLA policy. They are shown as a table or in a **Compare** view: plans side by side, grouped into features, coverage, service levels (each priority's remote and onsite response from the linked policy) and scoping factors, with _Show differences only_ and _Show archived_ switches. On small screens Compare becomes one summary card per plan. Plans can be duplicated, reordered or archived (archived plans stay with current companies but can't be given to new ones). Policies or plans in use can't be deleted. Editing a policy affects new tickets only; changing a plan's policy recalculates its companies' open tickets.
- **Business hours and pauses (SLA clocks):** each SLA policy is either **24/7** or a weekly schedule (working days plus opening and closing time; seeded: Standard Mon–Fri 09:00–18:00, IT AMC Standard and VIP 24/7). Each company has a **time zone** (UAE and the Gulf, the UK and European cities; a new company's zone follows its country, Dubai when unknown), and its tickets' clocks count only the policy's hours in that zone, with daylight saving from the real calendar. Example: a Medium ticket with a 4-hour first response, raised at 17:30 on a Thursday by a Standard client, is due at 12:30 on Friday. Tickets with no company use Dubai. "At risk" means the last quarter of the working time, or the last 10 working minutes. A ticket in a **Pending**-type status (Pending, Awaiting client, or any custom status in that category) **pauses the resolution clock**; leaving it pushes the due time back by the working time the pause lasted. First response never pauses, a clock that was already overdue stays breached, and resolving a paused ticket just stops the clock. The ticket's SLA card shows the hours it counts and _Paused since …_, and the activity log records each pause and resume with the new due time. Changing a company's time zone, like changing its policy, recalculates its open tickets after a confirmation. Not yet: public holidays and per-company hours.

## Privileges

Effective privileges = role privileges + individual grants − individual denials. The **API enforces** every privilege; the web app only hides controls the agent cannot use.

| Privilege                                            | Super Admin | Lead | Agent |
| ---------------------------------------------------- | :---------: | :--: | :---: |
| View all tickets (otherwise own groups and assigned) |      ✓      |  ✓   |       |
| Create, edit and reply                               |      ✓      |  ✓   |   ✓   |
| Assign, merge, bulk update, export                   |      ✓      |  ✓   |       |
| Manage child tickets (add, link, unlink)             |      ✓      |  ✓   |       |
| Manage clients, shared canned responses, share views |      ✓      |  ✓   |       |
| Admin: groups                                        |      ✓      |  ✓   |       |
| Admin: agents, roles, ticket fields                  |      ✓      |      |       |
| Admin: SLA policies and plans                        |      ✓      |      |       |
| Admin: view integrations (secrets masked)            |      ✓      |      |       |

Choosing a company's plan or SLA override is part of **Manage clients**. Everyone can see a company's plan and service levels.

**Nobody can hand out more than they have.** These rules stop _Manage agents_ or _Manage roles_ from leading to every privilege when a Super Admin gives them to someone else:

- Only a Super Admin can make someone a Super Admin, or change a Super Admin's account.
- Outside Super Admin, an agent manager can only give a role, or grant a privilege, that they hold themselves. A role editor can only add privileges they hold.
- Nobody can change their own role, their own individual privileges, or deactivate themselves.
- At least one active Super Admin must remain. The Super Admin role always has every privilege, whatever its individual denials say.

## Sign-in and security

- **Accounts:** every agent signs in with their own account. Microsoft 365 SSO replaces the demo password at go-live.
- **Review site:** set `HELPDESK_DEMO_ACCOUNTS=on` on the API and `NEXT_PUBLIC_HELPDESK_DEMO_LOGIN=on` on the web app to keep the account picker for team reviews. On a deployed site the picker fills the email only, and reviewers type the password set in `HELPDESK_DEMO_PASSWORD`. To have it fill the password too, set `NEXT_PUBLIC_HELPDESK_DEMO_PASSWORD` on the web app to the same value. The password is then readable in the site's code, so anyone with the link can sign in: use this for review stages only and remove it before real use. The simulated Microsoft sign-in stays off either way.
- **Demo helpers, development only:** the demo account list (`GET /auth/demo-accounts`), the shared demo password and the simulated Microsoft sign-in (`POST /auth/microsoft`, which trusts the email address alone). The API returns 404 for both routes in production, and production web builds leave the picker, the Microsoft button and the password out of the bundle.
- **Sign-in attempts:** 20 per 10 minutes per IP address, then 429.
- **Sign-in expiry:** a sign-in ends after 12 hours without use, and after 14 days at most. Expired sign-ins are cleared every 5 minutes.
- **Signing out:** sign-out, deactivation and expiry also disconnect that sign-in's open tabs from live updates at once. A role or privilege change reaches the agent's screens straight away and applies on their next request.
- **Live updates:** ticket changes, conversation items (private notes included), activity and presence go only to agents who can open the ticket. When a ticket moves out of an agent's view, they get one last list refresh so the row disappears, and nothing after that.
- **Files:** attachment and signature-image links are signed and expire after 12 to 18 hours (HMAC with `HELPDESK_FILE_SECRET`). Bare, altered and expired links get 404. Every API response and live event carries freshly signed links, and agents can attach only files they uploaded themselves.

## Child tickets

A parent ticket tracks a larger job; each child ticket is one piece of it, with its own agent, status, SLA, conversation and time log. The demo has **Configure Azure for 30 laptops – Atlas Logistics** with 8 laptop children shared between three agents.

- **Add:** on a ticket, open **⋯ → Add child ticket**, or use **Add / Add several / Link existing** in the parent's _Child tickets_ section.
  - _One ticket:_ subject, description, priority, group, category and agent. The contact, company and source come from the parent.
  - _Several at once:_ one child per line of a list (asset tags, user names) or a number, up to 100. Subjects and descriptions are built from a template with `{name}` (the item) and `{n}` (its number). Choose several agents to share the children between them in turn. A preview shows every subject and agent before anything is created, and the API creates all or none.
  - _Link existing:_ make an existing standalone ticket a child. Unlink it from the row menu; it stays a normal ticket.
- **Rules (enforced by the API):**
  - One level only: a child can't have children, and a parent can't become a child.
  - A parent can't be resolved or closed while any child is open. Bulk-resolving a parent together with its open children is allowed.
  - Parent and child tickets can't be merged.
  - Merged or closed tickets can't be linked, and a parent must be open to get new children.
- **Tracking:** the parent shows progress ("3 of 8 done"), live as children change. The ticket list marks parents with a count (e.g. `3/8`) and children with `↳ TKT-…`, and the **Ticket type** filter shows parents, children or standalone tickets. Child events are recorded in the activity log of both tickets.
- **API:** `GET /tickets/:id/children`, `POST /tickets/:id/children` (`{ items, assignees? }`), `POST /tickets/:id/children/link` (`{ ticketId }`), `DELETE /tickets/:id/children/:childId`. List filters: `hierarchy=parents|children|standalone` and `parentId`.

## Dashboard API

`GET /api/v1/dashboard?scope=me|groups|all&range=today|7d|30d` returns every figure on the dashboard in one response (`DashboardSummary` in `packages/api/src/dashboard.ts`). The API counts only tickets the agent can see, and returns 403 for a scope the agent may not use (`dashboardScopesFor`). Periods follow the ticket list's _Created within_ filter (from midnight, 0, 7 or 30 days back), so a linked list shows the same tickets. Live counts (open, unassigned, overdue, at risk) are compared with their value at the start of the period; resolved tickets and first-response time are compared with the previous period of the same length. The mock API seeds 60 days of resolved tickets so the trends have history.

## Notifications, macros and availability API

- `GET /api/v1/notifications[?unread=1]` returns `{ items, unreadCount }` (newest 50). `POST /notifications/:id/read` and `POST /notifications/read-all` mark them read. Socket events `notification:created` and `notification:updated` go to the recipient only.
- `POST /api/v1/tickets/:id/macros/:cannedId/apply` runs a macro's actions and returns the ticket. Actions live on the canned response (`actions: CannedAction[]`; `body` may be empty when there is at least one action). Privileges per action: status, priority and tags need _Edit ticket properties_, agent and group need _Assign and reassign_, a note needs _Reply and add notes_.
- `PATCH /api/v1/me/availability` and, for admins, `PATCH /api/v1/agents/:id/availability` take `{ availability, leaveUntil? }`. `leaveUntil` is only accepted with `on_leave` and must be in the future.

## Client onboarding API and security

- **Agent endpoints** (all need `clients.manage`):
  - `GET /api/v1/onboarding/links`
  - `POST /onboarding/links` with `{ clientName?, email?, expiryDays: 3|7|14, note? }`, which returns `{ link, token }`
  - `POST /onboarding/links/:id/revoke`
  - `POST /onboarding/links/:id/regenerate`: issues a new token, the old one stops working and the expiry restarts
  - `GET /onboarding/submissions[?status=pending|approved|rejected]`, which returns `{ items, pendingCount }`
  - `GET /onboarding/submissions/:id`
  - `POST /onboarding/submissions/:id/approve` with `{ target: 'new_company', company, contacts }` or `{ target: 'existing_company', companyId, contacts }`
  - `POST /onboarding/submissions/:id/reject` with `{ reason }`
  - Socket event `onboarding:changed` refreshes the lists.
- **Public endpoints** (no session):
  - `GET /api/v1/public/onboarding/:token` returns only `{ status, prefillName, expiresAt, organisationName }`.
  - `POST /api/v1/public/onboarding/:token` validates with `onboardingSubmissionSchema` and returns `{ reference }`.
- **Tokens:**
  - 32 random bytes, base64url-encoded.
  - Only their SHA-256 hash is stored. The full URL is shown once, when the link is created or regenerated.
  - Unknown, expired and revoked tokens all get the same 404, so a response never confirms whether a token exists.
  - A used link returns 410.
- **The public router:**
  - Has its own CORS policy: the web app's host only, or `WEB_ORIGIN` when set.
  - Accepts bodies up to 20 KB.
  - Limits each IP to 20 views per minute and 5 submissions per hour, then returns 429.
  - Sends `Cache-Control: no-store` and `Referrer-Policy: no-referrer`.
  - Ignores any session token.
- **Honeypot:** a hidden `fax` field. A bot that fills it in gets a normal-looking reply, but nothing is stored.
- **The web page:**
  - Sits outside the `(app)` route group. The session, data and realtime providers now live in the `(app)` and `login` layouts, not the root layout, so the page never loads them.
  - Uses its own client (`lib/public-api.ts`), which never reads or sends the agent session.
  - Is served with `noindex, nofollow`, `Referrer-Policy: no-referrer`, `X-Frame-Options: DENY` and `Cache-Control: no-store`.

## Integration API (GS Chat)

GS Chat is a separate app with its own sign-in. Its **server** calls this API with a service key; browsers never see the key. The code is in `apps/mock-api/src/integration.ts`.

**Scope.** A request carrying `X-Service-Key` is handled only by the integration router:

| Route                     | Purpose                                                               |
| ------------------------- | --------------------------------------------------------------------- |
| `POST /api/v1/tickets`    | Create a ticket from a conversation                                   |
| `GET /api/v1/groups`      | Group IDs and names, for routing                                      |
| `GET /api/v1/tickets/:id` | Status summary, only for tickets created through GS Chat (others 404) |

Any other route with the key returns `403 service_key_not_allowed`; a wrong key returns `401 invalid_service_key`. Keys are compared in constant time.

**Create a ticket**

```http
POST /api/v1/tickets
X-Service-Key: <GSCHAT_SERVICE_KEY>
Idempotency-Key: gschat:conv_1003:<uuid>
Content-Type: application/json

{
  "requester": { "name": "Khalid Mansour", "email": "khalid@meridianhotels.example" },
  "subject": "Printer offline",
  "description": "Summary of the chat",
  "source": "whatsapp",
  "priority": "medium",
  "groupId": "grp_desktop",
  "actingAgentEmail": "vishal@example.com",
  "externalRef": { "source": "chat", "id": "C-1003", "url": "http://localhost:3001/c/conv_1003" },
  "transcript": [{ "from": "client", "authorName": "Khalid", "body": "Hi…", "sentAt": "2026-12-14T08:00:00Z" }]
}
```

Response `201`: `{ id, number, subject, status: { id, name, category }, assignee: { id, name } | null, updatedAt }`.

- **Idempotency.** `Idempotency-Key` is required (`400` without it). The same key and body within 24 hours replays the first response with `Idempotent-Replayed: true`; the same key with a different body returns `409`. Only successful creations are stored, so a failed attempt can be retried with the same key.
- **Creator.** `actingAgentEmail` is matched to an active GSIT Helpdesk agent, who becomes the creator. With no match the creator is the system actor "GS Chat integration". The activity log reads "Created via GS Chat from conversation C-1003".
- **Requester.** The standard contact rule applies: an existing contact is reused when the email (including other emails) or the phone or WhatsApp number matches; otherwise a contact is created and linked to a company by email domain.
- **Assignment.** `assigneeId` is ignored; round-robin assigns the ticket as for any new ticket.
- **Chat link.** `externalRef.source` must be `chat`, and `url` must be on `GSCHAT_ORIGIN` (`422` otherwise). The ticket page shows a "From chat" link only when the stored URL is on that origin.
- Validation errors return `422` with `fields`, in the same format as the agent API.

**Webhook to GS Chat.** When a GS Chat ticket's status or assignee changes, the API posts to `GSCHAT_WEBHOOK_URL`:

```http
POST /webhooks/service-desk
X-Timestamp: 1765700000
X-Signature: sha256=<hex HMAC-SHA256 of "<timestamp>.<raw body>" with GSCHAT_WEBHOOK_SECRET>

{ "event": "ticket.updated", "ticket": { …same summary… }, "occurredAt": "2026-12-14T10:00:00Z" }
```

Delivery runs in the background and never delays the agent's change. Changes within 300 ms are combined; a failed delivery is retried after 2, 10 and 30 seconds, then logged. Receivers should reject signatures older than 5 minutes and ignore payloads whose `updatedAt` is older than what they hold.

**Status page.** Admin → Integrations (privilege `admin.integrations`, Super Admin by default) shows the masked key and secret, webhook URL, trusted origin, tickets created and the last delivery.

**Demo link.** The mock seeds ticket `tkt_chat_c1003` (Khalid Mansour, WhatsApp) linked to GS Chat conversation C-1003, which GS Chat's seed links back to.

Emails to the support mailbox are ingested by the backend in the same way (the mock API simulates this).

## Design system rules

1. **Tokens only.** Colours, shadows and radii come from `packages/ui/src/theme.css` (`bg-primary`, `text-muted`, `border-line`, `shadow-card`…). No ad-hoc hex values in app code.
2. **Use the library.** Buttons, badges, fields, comboboxes, drawers, menus, tabs, tables and toasts come from `@helpdesk/ui`. A link that looks like a button uses `buttonClass()`; never nest a `<button>` in a link.
3. **Accessible by default.** Every control has a label (`Field` wires `id`, `aria-describedby` and `aria-invalid`). Icon buttons use `IconButton label=…`. Comboboxes, menus and tabs follow the WAI-ARIA patterns. Dialogs are native `<dialog>` elements.
4. **No business logic in the frontend.** Data comes only through `lib/queries.ts` (reads) and `useApiMutation` (writes). Forms validate with the shared zod schema before sending, so the agent sees the same messages the API returns.
5. **Real time** comes through `lib/realtime.tsx`: Socket.IO events invalidate TanStack Query keys, and presence is held there.
6. **Tables** use `Table`/`TH`/`TD`, which draw light column lines (`border-line-soft`) between visible columns. Mark a row-checkbox cell with `data-select` so no line separates it from the title, and pass `dividers={false}` for small key-value tables.
7. **Dropdowns.** Every choice list uses one custom panel; native `<select>` is not used (`Select` is deprecated).
   - **Single choice in a form or toolbar:** `Dropdown`. A search box appears automatically above 8 options; use `noneLabel` for "Any", "No change" or "Unassigned"; use `size="sm"` in toolbars; use `className` to set the width (for example `w-40`), because `cn` does not merge conflicting classes.
   - **Server-side search** (contacts): `Combobox`. **Several values:** `MultiCombobox`. **Actions** (More, Export, Unlink): `Menu`, never a dropdown.
   - **Inline triggers** (agent cell, link-ticket picker, demo accounts): `Picker` with a custom `trigger`, so the panel stays identical.
   - **Panel style:** `rounded-lg`, `shadow-pop`, `p-1.5`; options `px-2.5 py-1.5` at 13px; `primary-50` highlight; a check mark on the selected option; uppercase 10.5px group headings; an optional leading icon, dot or avatar; an optional muted description line.
   - **Behaviour:** the panel is at least as wide as its trigger and opens upwards near the bottom of the screen. Arrow keys, Home/End and Enter work; typing a letter jumps to a matching option; Escape closes the panel and returns focus to the trigger. Wrap a dropdown in `Field` so its label, hint and error are linked.
   - **Values:** never use `'__none__'` as an option value, because the Picker reserves it.

## Scripts

| Command             | What it does                                          |
| ------------------- | ----------------------------------------------------- |
| `npm run dev`       | Mock API and web app with hot reload                  |
| `npm run build`     | Production build of the web app                       |
| `npm run typecheck` | TypeScript across all packages                        |
| `npm run lint`      | ESLint (Next.js core-web-vitals and TypeScript rules) |
