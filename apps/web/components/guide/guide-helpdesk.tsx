import { Ticket } from 'lucide-react';
import { Bullets, Callout, DataTable, Kbd, Label, Pair, Panel, PartHeader, Section, Steps, Tick } from './guide-ui';

/** Part A of the review guide: GSIT Helpdesk */
export function HelpdeskPart() {
  return (
    <>
      <PartHeader
        id="part-a"
        tag="Part A"
        title="GSIT Helpdesk"
        icon={<Ticket />}
        text="The ticketing workspace for the IT remote support team: tickets from email, WhatsApp, GS Chat, phone and agents; clients, plans and service levels; time tracking; performance; client self-service forms; and role-based access."
      />

      <Section id="a1" title="A1. End-to-end flow" intro="The life of a typical ticket, from the client’s first message to the performance report.">
        <Panel>
          <Steps
            items={[
              <>
                <b>The client gets in touch</b> by email, WhatsApp or GS Chat, or calls an agent who logs a ticket. The contact is matched by email, phone or
                WhatsApp number, or created and linked to the client company by email domain.
              </>,
              <>
                <b>The ticket is checked against the company.</b> If the company is inactive or its plan has expired, no new ticket can be raised, and the
                reason is shown.
              </>,
              <>
                <b>Automatic routing</b> reads the subject and message, sets the category (for example Network &amp; Internet) and the matching group (for
                example Network), and records why in the activity log.
              </>,
              <>
                <b>Round-robin assigns an agent</b> from that group who is online and under their open-ticket limit. If no one is available, the ticket waits
                unassigned and the group’s supervisors are notified.
              </>,
              <>
                <b>SLA timers start</b> from the company’s plan: first response and resolution due times, counted in the company’s business hours and time zone.
              </>,
              <>
                <b>The agent works the ticket.</b> Opening it starts their timer. They reply (with canned responses, macros, attachments and their signature),
                add private notes, update status, priority and tags, and split large jobs into child tickets.
              </>,
              <>
                <b>Waiting on the client</b> (Pending or Awaiting client) pauses the resolution clock; the due time moves back by the time paused.
              </>,
              <>
                <b>The ticket is resolved and closed.</b> Every change is in the activity log, and colleagues see it live.
              </>,
              <>
                <b>Leads and admins review</b> the dashboard and each agent’s performance, and export time for timesheets and billing.
              </>,
            ]}
          />
        </Panel>
        <p>
          Around this flow, the client team keeps company records accurate with the <b>onboarding</b> and <b>client details update</b> forms, and is reminded
          before plans expire.
        </p>
      </Section>

      <Section id="a2" title="A2. Sign-in and navigation">
        <Pair>
          <Panel title="Signing in">
            <Bullets>
              <li>Sign in with work email and password. Microsoft 365 single sign-on is planned for go-live (simulated on the local copy).</li>
              <li>A sign-in ends after 12 hours without use, and after 14 days at most. Repeated failed attempts are blocked for a short time.</li>
              <li>Signing out, deactivation or an expired sign-in also disconnects the person’s other open tabs at once.</li>
            </Bullets>
          </Panel>
          <Panel title="Layout">
            <Bullets>
              <li>
                <b>Left rail:</b> Tickets, Dashboard, Performance, Clients (Companies, Contacts, Onboarding, Client updates, the last two with a count of
                waiting requests), and the Settings gear at the bottom. On a phone, the rail opens from the menu button.
              </li>
              <li>
                <b>Top bar:</b> page title or breadcrumb, notifications bell with unread count, <b>+</b> for a new ticket, and the account menu (profile,
                availability, sign out).
              </li>
              <li>Only pages the signed-in person may use are shown.</li>
            </Bullets>
          </Panel>
        </Pair>
      </Section>

      <Section id="a3" title="A3. Dashboard">
        <Pair>
          <Panel title="What it shows">
            <Bullets>
              <li>A greeting with today’s SLA status.</li>
              <li>
                <b>Six key figures:</b> open, unassigned, overdue, at risk, resolved, and median first response. Each shows the change from the previous period
                and a trend line, and opens the matching ticket list.
              </li>
              <li>
                <b>Ticket volume</b> (created against resolved) and <b>SLA health</b> (open tickets by timer state; share resolved within SLA).
              </li>
              <li>
                <b>Needs attention:</b> tickets closest to their due time, with live countdowns.
              </li>
              <li>Open tickets by priority, and new tickets by channel.</li>
              <li>
                <b>Team workload</b> against round-robin limits (an agent sees <i>My capacity</i>), and the companies with the most open tickets.
              </li>
            </Bullets>
          </Panel>
          <Panel title="How to use">
            <Bullets>
              <li>
                Choose the scope: <b>My work</b>, <b>My groups</b> (agents who can assign and belong to a group) or <b>All</b> (agents who can view all
                tickets).
              </li>
              <li>
                Choose the period: <b>Today</b>, <b>7 days</b> or <b>30 days</b>. Both choices stay in the page address, so a view can be shared.
              </li>
              <li>Figures refresh within about 5 seconds of a ticket change, and every minute otherwise.</li>
              <li>Only tickets the person can see are counted.</li>
            </Bullets>
          </Panel>
        </Pair>
      </Section>

      <Section id="a4" title="A4. Ticket list, views and export">
        <Panel title="Ticket list">
          <Bullets>
            <li>
              <b>Filters:</b> status, priority, source, category, agent, group, company, tags, VIP, SLA state, ticket type (parent, child, standalone) and
              created date. Active filters show as chips that can be removed one by one.
            </li>
            <li>
              <b>Search</b> by subject, contact or ticket number; <b>sort</b> by any column; <b>quick-count tiles</b> at the top.
            </li>
            <li>Filters live in the page address, so a filtered list can be bookmarked or sent to a colleague.</li>
            <li>
              Parent tickets show progress (for example <Kbd>3/8</Kbd>); child tickets show their parent (<Kbd>↳ TKT-…</Kbd>).
            </li>
            <li>People allowed to assign can change the agent straight from the list.</li>
          </Bullets>
        </Panel>
        <Pair>
          <Panel title="Saved views">
            <Bullets>
              <li>System views, private views, and views shared with groups or everyone (sharing needs the privilege).</li>
              <li>
                Save the current filters as a view. Each demo role starts with its own views (for example Ajmal’s network views, Nirmal’s laptop rollout,
                Vishal’s “My urgent work”).
              </li>
            </Bullets>
          </Panel>
          <Panel title="Bulk actions and export">
            <Bullets>
              <li>
                Tick tickets to <b>bulk update</b> (status, priority, agent, group, category, tags) or <b>merge</b> them. Merging keeps one ticket as the main
                one; the others point to it and keep their history.
              </li>
              <li>
                <b>Export</b> downloads the list as Excel or CSV with selectable columns. Nirmal is denied export individually, to show a personal denial.
              </li>
            </Bullets>
          </Panel>
        </Pair>
      </Section>

      <Section id="a5" title="A5. Ticket page">
        <Pair>
          <Panel title="Header and actions">
            <Bullets>
              <li>
                Ticket number, subject, requester, channel, created time, SLA due badge, and a <b>From chat</b> link for tickets from GS Chat.
              </li>
              <li>
                <b>Reply</b>, <b>Add note</b>, <b>Resolve</b>, and <b>More actions</b>: Apply macro, Add child ticket, Link existing ticket as child, Merge
                tickets.
              </li>
              <li>
                <b>Live presence:</b> who else is viewing, and who is typing a reply, so two agents don’t answer at once.
              </li>
            </Bullets>
          </Panel>
          <Panel title="Conversation tab">
            <Bullets>
              <li>Every message in order, with email headers, private notes clearly marked, and attachments as thumbnails or file cards.</li>
              <li>
                <b>Reply</b> with To, Cc, Bcc and Subject, a signature picker with live preview, canned responses by typing <Kbd>/shortcut</Kbd>, macros, and
                attachments.
              </li>
              <li>
                <b>Notes:</b> private (agents only) or public.
              </li>
              <li>
                Tickets from GS Chat show the chat transcript with its files; files not copied are listed as <i>Not copied from GS Chat</i> with the reason and
                an <b>Open chat</b> link.
              </li>
            </Bullets>
          </Panel>
          <Panel title="Activity and time log tabs">
            <Bullets>
              <li>
                <b>Activity:</b> a newest-first log of every change: who, when, from where (web, API, system) and the detail. It covers status changes,
                assignments with the reason, automatic routing with the matched words, SLA pauses and resumes, timer events, macros and child tickets.
              </li>
              <li>
                <b>Time log:</b> every time entry on the ticket (see A10).
              </li>
            </Bullets>
          </Panel>
          <Panel title="Details panel">
            <Bullets>
              <li>
                <b>Properties:</b> status, priority, group, agent, category, tags and Cc, changed directly in the panel.
              </li>
              <li>Contact and company details, the company’s plan and SLA, and the SLA timers with business hours and any pause.</li>
              <li>The timer card and the child tickets section.</li>
              <li>The panel stays in place and scrolls on its own; it can be resized or collapsed, and the browser remembers the choice.</li>
            </Bullets>
          </Panel>
        </Pair>
      </Section>

      <Section id="a6" title="A6. New tickets and automatic routing">
        <Panel title="New ticket (agent)">
          <Bullets>
            <li>
              Click <b>+</b> in the top bar. Choose an existing contact or add a new one, then subject, description, priority, source, status, group, category,
              agent, tags and Cc.
            </li>
            <li>
              Leave the agent empty to assign by round-robin. Choosing <i>No group</i> or <i>No category</i> keeps it empty: agents’ choices are never
              overridden.
            </li>
            <li>If the contact’s company is inactive or its plan has expired, the form warns as soon as the contact is chosen.</li>
          </Bullets>
        </Panel>
        <Panel title="Automatic routing (email, WhatsApp, GS Chat)">
          <p>Incoming tickets get a category from words in their subject and message, and the group follows the category.</p>
          <DataTable
            caption="Routing keywords"
            head={['Example words', 'Category', 'Group']}
            rows={[
              ['password, locked out, MFA, permission, need access', 'Access request', 'Desktop & M365'],
              ['server, backup, restore, VM, NAS, temperature', 'Server & Backup', 'Server'],
              ['VPN, internet, Wi-Fi, router, firewall, Teams calls', 'Network & Internet', 'Network'],
              ['Outlook, mailbox, M365, OneDrive, SharePoint', 'Email & Microsoft 365', 'Desktop & M365'],
              ['printer, laptop, monitor, toner, paper jam', 'Hardware', 'Desktop & M365'],
              ['install, software, licence, crash, Excel, Adobe', 'Software', 'Desktop & M365'],
            ]}
          />
          <Bullets>
            <li>Whole words only. The category with the most matching words wins; a tie goes to the one higher in the table.</li>
            <li>No match: the category stays empty (the system does not guess) and the ticket goes to Desktop &amp; M365.</li>
            <li>A group chosen by the agent in GS Chat is kept. Deleted categories are skipped.</li>
            <li>
              The activity log explains the choice, for example “Set group Network and category Network &amp; Internet automatically (matched: vpn, router)”.
            </li>
          </Bullets>
        </Panel>
        <Panel title="Round-robin assignment">
          <Bullets>
            <li>
              Tickets are shared in turn among the group’s members who are <b>online</b> and below their <b>maximum open tickets</b>. Agents who are away,
              offline or on leave are skipped.
            </li>
            <li>Round-robin is switched on or off per group (Settings › Groups &amp; routing).</li>
            <li>If nobody is available, the ticket waits unassigned, the log records why, and the group’s supervisors are notified (A12).</li>
          </Bullets>
        </Panel>
      </Section>

      <Section
        id="a7"
        title="A7. Child tickets"
        intro={
          <>
            A parent ticket tracks a large job; each child is one piece of it, with its own agent, status, SLA, conversation and time. Demo:{' '}
            <i>Configure Azure for 30 laptops – Atlas Logistics</i>, with 8 laptop children shared between three agents.
          </>
        }
      >
        <Pair>
          <Panel title="How to use">
            <Bullets>
              <li>
                <b>Add one:</b> More actions › Add child ticket. Contact, company and source come from the parent.
              </li>
              <li>
                <b>Add several:</b> one child per line (asset tags, user names) or a number, up to 100, from a template using <Kbd>{'{name}'}</Kbd> and{' '}
                <Kbd>{'{n}'}</Kbd>. Choose several agents to share them in turn. A preview shows every subject and agent first; all are created or none.
              </li>
              <li>
                <b>Link existing:</b> make a standalone ticket a child; unlink it from the row menu.
              </li>
            </Bullets>
          </Panel>
          <Panel title="Rules">
            <Bullets>
              <li>One level only: a child can’t have children, and a parent can’t become a child.</li>
              <li>A parent can’t be resolved or closed while any child is open (bulk-resolving it with its open children is allowed).</li>
              <li>Parent and child tickets can’t be merged; merged or closed tickets can’t be linked.</li>
              <li>The parent shows live progress (“3 of 8 done”); events appear in both tickets’ logs.</li>
            </Bullets>
          </Panel>
        </Pair>
      </Section>

      <Section id="a8" title="A8. Canned responses and macros">
        <Pair>
          <Panel title="Canned responses">
            <Bullets>
              <li>
                Ready-made replies for every agent: <b>personal</b>, <b>group</b>, <b>company</b> or <b>global</b> (shared ones need the privilege).
              </li>
              <li>
                Placeholders such as <Kbd>{'{{contact.first_name}}'}</Kbd> are filled in when inserted.
              </li>
              <li>
                Insert in a reply by typing <Kbd>/</Kbd> and the shortcut, or from the picker. Found in Settings › Productivity.
              </li>
            </Bullets>
          </Panel>
          <Panel title="Macros">
            <Bullets>
              <li>A canned response with up to 10 actions: set status or priority, add or remove tags, assign an agent, move to a group, add a note.</li>
              <li>Picking one inserts its text and lists the actions in a confirmation bar; the agent still reviews and sends the reply.</li>
              <li>
                Macros without text run from <b>More actions › Apply macro</b>.
              </li>
              <li>All actions apply or none; if a privilege is missing, nothing changes and the message names it.</li>
              <li>
                Examples: <Kbd>/waiting</Kbd>, <Kbd>/escalate-network</Kbd>, <Kbd>/vpn-fixed</Kbd>.
              </li>
            </Bullets>
          </Panel>
        </Pair>
      </Section>

      <Section id="a9" title="A9. Attachments">
        <Panel>
          <Bullets>
            <li>Attach files to replies and notes by paperclip, drag and drop, or paste (screenshots included).</li>
            <li>Up to 10 files per message, 10 MB each and 25 MB per message. Executables such as .exe and .bat are refused.</li>
            <li>Images show as thumbnails, other files as download cards. File links are private and expire after some hours.</li>
            <li>Files are kept in Dropbox for now; a move to Azure storage is planned.</li>
          </Bullets>
        </Panel>
      </Section>

      <Section id="a10" title="A10. Time tracking">
        <Panel>
          <Bullets>
            <li>
              <b>Automatic timer:</b> opening an active ticket assigned to you starts your timer. Opening another of your tickets switches the timer to it
              (“Switched to TKT-…”). Each agent has one running timer at a time.
            </li>
            <li>
              <b>Manual timer:</b> start or stop from the timer card on any open ticket.
            </li>
            <li>
              <b>Manual entries:</b> hours and minutes, start time, a note, and <b>Billable</b> or non-billable.
            </li>
            <li>
              The <b>Time log</b> tab lists entries with totals for billable and non-billable time. Time feeds Performance and its export (A17).
            </li>
          </Bullets>
        </Panel>
      </Section>

      <Section id="a11" title="A11. SLA, business hours and pauses">
        <Panel>
          <Bullets>
            <li>
              Due times come from the company’s <b>plan</b> and its <b>SLA policy</b> (or a company override). Policies are set up in Settings (A19).
            </li>
            <li>
              <b>Two clocks:</b> first response (the end of the remote response window) and resolution.
            </li>
            <li>
              <b>Business hours:</b> a policy is 24/7 or a weekly schedule (for example Mon–Fri 09:00–18:00), counted in the <b>company’s time zone</b> with
              daylight saving. Example: a Medium ticket with a 4-hour first response raised at 17:30 on Thursday is due at 12:30 on Friday.
            </li>
            <li>
              <b>At risk</b> means the last quarter of the working time, or the last 10 working minutes.
            </li>
            <li>
              <b>Pauses:</b> a Pending-type status (Pending, Awaiting client, or a custom one) pauses the resolution clock; leaving it pushes the due time back
              by the working time paused. First response never pauses; an overdue clock stays breached.
            </li>
            <li>
              The SLA card shows the hours counted and <i>Paused since …</i>; the log records each pause and resume with the new due time.
            </li>
            <li>Changing a company’s plan, SLA policy or time zone recalculates its open tickets after a confirmation.</li>
          </Bullets>
          <p className="text-muted">Not yet included: public holidays and per-company working hours.</p>
        </Panel>
      </Section>

      <Section id="a12" title="A12. Notifications, availability and leave">
        <Pair>
          <Panel title="Notifications">
            <Bullets>
              <li>A bell in the top bar with an unread count; important ones also appear as a pop-up. Mark one or all as read.</li>
              <li>
                <b>Unassigned ticket:</b> when round-robin finds nobody, the group’s supervisors are notified and can assign from the notification. It clears
                once the ticket has an agent. Groups with round-robin off are not alerted.
              </li>
              <li>
                <b>New onboarding request</b> and <b>new client details update</b>, for agents who manage clients.
              </li>
              <li>
                <b>Plan expiry reminders</b> (A14).
              </li>
            </Bullets>
          </Panel>
          <Panel title="Availability and leave">
            <Bullets>
              <li>
                From the account menu: <b>Online</b>, <b>Away</b>, <b>On leave</b> or <b>Offline</b>.
              </li>
              <li>
                <b>On leave</b> takes an optional return date and shows as “On leave until 18 Dec” across the app. When the date passes, the agent goes offline.
              </li>
              <li>Admins can set or end anyone’s leave from the Agents page. Round-robin only picks online agents.</li>
            </Bullets>
          </Panel>
        </Pair>
      </Section>

      <Section id="a13" title="A13. Companies and contacts">
        <Pair>
          <Panel title="Companies">
            <Bullets>
              <li>The list shows status, plan, supported users (“13 of 30”) and VIP, filtered by status and plan.</li>
              <li>A company holds name, website, phone, address, email domains, time zone, plan and SLA, VIP, supported users and internal notes.</li>
              <li>
                The company page shows contacts, open tickets, a <b>Plan &amp; SLA</b> card (features, coverage, service levels, plan history), and any pending
                request or unused link.
              </li>
              <li>Choosing a plan shows a live preview; an SLA change recalculates open tickets after a confirmation.</li>
              <li>
                Company menu: <b>Send onboarding link</b>, <b>Request details update</b>, <b>Deactivate / Activate</b>, and <b>Delete</b> (Super Admin).
              </li>
            </Bullets>
          </Panel>
          <Panel title="Contacts">
            <Bullets>
              <li>
                Name, email, phone, WhatsApp, job title, company, VIP, and up to 5 other emails. In the contact form, <b>name and email are required</b>.
              </li>
              <li>Other emails can’t repeat the main email or one used by another contact.</li>
              <li>
                Contacts created from an incoming message, a phone ticket, GS Chat or onboarding can have only a phone or WhatsApp number, so no caller is
                turned away.
              </li>
              <li>Contacts are matched by any of their emails, phone or WhatsApp, and linked to a company by email domain.</li>
            </Bullets>
          </Panel>
        </Pair>
      </Section>

      <Section id="a14" title="A14. Lifecycle, supported users, plan expiry">
        <Panel title="Company lifecycle">
          <Bullets>
            <li>
              Each company is <b>Active</b>, <b>Inactive</b> or <b>Plan expired</b>, shown as a badge.
            </li>
            <li>
              A plan has optional start and expiry dates. It runs through the expiry day in the company’s time zone, then the company is <i>Plan expired</i>{' '}
              until the date is moved forward.
            </li>
            <li>While inactive or expired, no new ticket can be raised for the company from any channel; existing tickets stay workable.</li>
            <li>
              <b>Delete</b> (Super Admin) requires typing <Kbd>sudo delete &lt;company name&gt;</Kbd>. Contacts and tickets are kept without a company.
            </li>
          </Bullets>
        </Panel>
        <Pair>
          <Panel title="Supported users">
            <Bullets>
              <li>Optionally, the number of people we support at the client. Each linked contact counts as one (“13 of 30”).</li>
              <li>
                Per company: <b>allow with a warning</b> (default) or <b>don’t allow</b> contacts beyond the number. The form explains how to fix it.
              </li>
              <li>Lowering the number never removes contacts. Contacts created from incoming email are never refused, but they count.</li>
            </Bullets>
          </Panel>
          <Panel title="Plan expiry reminders">
            <Bullets>
              <li>
                People who manage clients are notified <b>30, 7 and 1 day</b> before expiry, and once it <b>has expired</b>.
              </li>
              <li>
                One live reminder per company: the plan, “Expires in 7 days · 22 Dec 2026” and a <b>Renew plan</b> link. Only the current stage is sent.
              </li>
              <li>Renewing, changing the date, removing the plan, or deactivating or deleting the company resolves it.</li>
              <li>
                Demo: <i>Meridian Hotels</i> expires in 12 days, so its 30-day reminder shows straight away.
              </li>
            </Bullets>
          </Panel>
        </Pair>
      </Section>

      <Section
        id="a15"
        title="A15. Client onboarding"
        intro={
          <>
            A new client fills in their own company details and contacts through a secure link, for review before anything is saved. Under{' '}
            <b>Clients › Onboarding</b> (needs <i>Manage companies and contacts</i>).
          </>
        }
      >
        <Panel>
          <Steps
            items={[
              <>
                <b>Create the company</b> with its plan and terms.
              </>,
              <>
                <b>Create a link</b> valid for 3, 7 or 14 days: choose the company in the Company box, or use <b>Send onboarding link</b> in its menu. One
                working link per company; links can be revoked or regenerated.
              </>,
              <>
                <b>Send the link to the client.</b> It opens a standalone form with no sign-in and no access to anything else.
              </>,
              <>
                <b>The client completes the form:</b> company details (pre-filled, never plan, SLA or notes), supported users, a main contact and up to 100
                more. Contacts can be <b>imported</b> from CSV or Excel (with a preview of ready and skipped rows), from a downloadable <b>template</b>, and{' '}
                <b>exported</b>.
              </>,
              <>
                <b>The request waits under Requests</b>, and agents who manage clients are notified.
              </>,
              <>
                <b>Review:</b> edit anything, set plan, SLA, VIP and notes. Possible duplicates are flagged. <b>Approve</b> (optionally applying the client’s
                details, shown as current → sent) or <b>reject</b> with an internal reason.
              </>,
            ]}
          />
          <p className="text-muted">
            Links work once; expired or withdrawn links show a clear message. Demo: <i>Falcon Freight</i>.
          </p>
        </Panel>
      </Section>

      <Section
        id="a16"
        title="A16. Client details updates"
        intro={
          <>
            An existing client corrects their details and contacts. Under <b>Clients › Client updates</b>, separate from onboarding because it changes a live
            record.
          </>
        }
      >
        <Panel>
          <Steps
            items={[
              <>
                From the company menu, choose <b>Request details update</b>. The link is valid 3, 7 or 14 days, single use, one at a time.
              </>,
              <>
                The client sees the current details and every contact (never plan, SLA, VIP, status or notes), corrects anything, adds or removes contacts, and
                submits.
              </>,
              <>
                The review shows <b>only what changed</b>, each as current → proposed: company fields, new, changed and removed contacts.
              </>,
              <>Changes made in the helpdesk after the client opened the form are flagged; an email already used by another contact can’t be applied.</>,
              <>Tick the changes to apply (all by default) and approve, or reject with a reason. A removed contact is unlinked, not deleted.</>,
            ]}
          />
          <p className="text-muted">
            Demo request: <i>Crescent Dental Clinics</i>, UPD-1001.
          </p>
        </Panel>
      </Section>

      <Section id="a17" title="A17. Performance and export">
        <Pair>
          <Panel title="Performance page">
            <Bullets>
              <li>
                Per agent: tickets worked and resolved, replies, notes, time logged and billable time for <b>Today</b>, <b>7 days</b> or <b>30 days</b>, with
                the change from the previous period.
              </li>
              <li>
                Open an agent for time by hour or day and a <b>time per ticket</b> table.
              </li>
              <li>
                <b>Working now</b> (with the privilege): running timers, and who has which ticket open or is typing, refreshed every 15 seconds.
              </li>
            </Bullets>
          </Panel>
          <Panel title="Who sees whom">
            <Bullets>
              <li>Everyone sees their own figures.</li>
              <li>
                <b>View team performance</b> (Leads): agents who share a group with them, not other leads or admins.
              </li>
              <li>
                <b>View everyone’s performance</b> (Super Admin): every agent.
              </li>
              <li>A ticket the viewer can’t open appears by number only.</li>
            </Bullets>
          </Panel>
        </Pair>
        <Panel title="Export">
          <Bullets>
            <li>
              <b>Export</b> (needs <i>Export performance</i>): all agents you can see or ticked agents; Today, 7 days, 30 days or custom dates (up to 366 days);
              and the parts and columns to include:
              <ul>
                <li>
                  <b>Agent summary:</b> one row per agent.
                </li>
                <li>
                  <b>Time per ticket:</b> one row per agent and ticket.
                </li>
                <li>
                  <b>Time entries:</b> every entry, for timesheets and billing.
                </li>
              </ul>
            </li>
            <li>Excel has a sheet per part plus an About sheet and totals; CSV holds one part. Figures match the page exactly.</li>
          </Bullets>
        </Panel>
      </Section>

      <Section id="a18" title="A18. Profile and email signatures">
        <Pair>
          <Panel title="Profile">
            <Bullets>
              <li>An identity panel: role, groups, contact details, availability and a privilege summary.</li>
              <li>
                <b>Details:</b> name, title and phone, plus <i>My workload</i> (open tickets, SLA at risk or breached, round-robin capacity).
              </li>
              <li>
                <b>Privileges:</b> every privilege by group, with personal grants and denials.
              </li>
            </Bullets>
          </Panel>
          <Panel title="Email signatures">
            <Bullets>
              <li>Up to 10 named signatures; rename, duplicate, delete or set as default. The default is added to replies and can be changed per reply.</li>
              <li>Editor: bold, italic, underline, size, colours, links, alignment and up to 3 images, beside a live preview (Desktop/Phone, Light/Dark).</li>
              <li>Each sent reply keeps a copy of the signature used.</li>
            </Bullets>
          </Panel>
        </Pair>
      </Section>

      <Section
        id="a19"
        title="A19. Settings"
        intro={
          <>
            From the gear at the bottom of the rail. The menu shows only pages the person may use: <b>People</b>, <b>Service</b>, <b>Tickets</b>,{' '}
            <b>Productivity</b> and <b>Integrations</b>.
          </>
        }
      >
        <Pair>
          <Panel title="Agents">
            <Bullets>
              <li>Name, work email, job title, phone, role, groups, maximum open tickets, and active or not. Filter by role.</li>
              <li>
                <b>Individual privileges:</b> grant or deny single privileges on top of the role. Set or end leave.
              </li>
            </Bullets>
          </Panel>
          <Panel title="Roles & privileges">
            <Bullets>
              <li>Role cards with members; edit, duplicate, or delete unused custom roles.</li>
              <li>
                A privilege comparison table (search, <i>Show differences only</i>); the confirmation lists what each role gains and loses.
              </li>
              <li>
                <b>Personal changes</b> lists agents whose privileges differ from their role.
              </li>
            </Bullets>
          </Panel>
          <Panel title="Groups & routing · Ticket fields">
            <Bullets>
              <li>Groups (Network, Desktop &amp; M365, Server) with description, members and round-robin on or off.</li>
              <li>Statuses (each behaves as Open, Pending, Resolved or Closed, which drives SLA pauses), categories and tags.</li>
            </Bullets>
          </Panel>
          <Panel title="Plans · SLA policies · Integrations">
            <Bullets>
              <li>
                <b>Plans</b> (Essential, Business, Enterprise 360 AMC): features, coverage, scoping factors and linked SLA; table or <b>Compare</b> view;
                duplicate, reorder, archive.
              </li>
              <li>
                <b>SLA policies:</b> per priority, remote and onsite response windows, resolution target and approach; 24/7 or business hours.
              </li>
              <li>
                <b>Integrations:</b> the GS Chat connection status, with secrets masked.
              </li>
            </Bullets>
          </Panel>
        </Pair>
      </Section>

      <Section
        id="a20"
        title="A20. Privileges"
        intro={
          <>
            <b className="text-ink">What a person can do = their role’s privileges + individual grants − individual denials.</b> The server enforces every
            privilege; the screens also hide what a person can’t use.
          </>
        }
      >
        <DataTable
          caption="GSIT Helpdesk privileges by role"
          head={['Privilege', 'Super Admin', 'Lead', 'Agent']}
          center={[1, 2, 3]}
          rows={[
            ['View all tickets (otherwise own groups and assigned)', <Tick key="a" on />, <Tick key="b" on />, <Tick key="c" />],
            ['Create, edit and reply to tickets', <Tick key="a" on />, <Tick key="b" on />, <Tick key="c" on />],
            ['Assign, merge, bulk update, export tickets', <Tick key="a" on />, <Tick key="b" on />, <Tick key="c" />],
            ['Manage child tickets', <Tick key="a" on />, <Tick key="b" on />, <Tick key="c" />],
            [
              'Manage clients, shared canned responses, share views (plans, onboarding, updates, expiry reminders)',
              <Tick key="a" on />,
              <Tick key="b" on />,
              <Tick key="c" />,
            ],
            ['View team performance', <Tick key="a" on />, <Tick key="b" on />, <Tick key="c" />],
            ['View everyone’s performance', <Tick key="a" on />, <Tick key="b" />, <Tick key="c" />],
            ['See who is working now', <Tick key="a" on />, <Tick key="b" on />, <Tick key="c" />],
            ['Export performance', <Tick key="a" on />, <Tick key="b" on />, <Tick key="c" />],
            ['Settings: groups', <Tick key="a" on />, <Tick key="b" on />, <Tick key="c" />],
            ['Settings: agents, roles, ticket fields', <Tick key="a" on />, <Tick key="b" />, <Tick key="c" />],
            ['Settings: SLA policies and plans', <Tick key="a" on />, <Tick key="b" />, <Tick key="c" />],
            ['Settings: integrations (secrets masked)', <Tick key="a" on />, <Tick key="b" />, <Tick key="c" />],
          ]}
        />
        <Callout title="Nobody can hand out more than they have">
          <Bullets>
            <li>Only a Super Admin can make someone a Super Admin, or change a Super Admin’s account.</li>
            <li>Others can only give a role, or grant a privilege, that they hold themselves.</li>
            <li>Nobody can change their own role or privileges, or deactivate themselves.</li>
            <li>At least one active Super Admin must remain. Role and privilege changes reach the person’s screens straight away.</li>
          </Bullets>
        </Callout>
      </Section>

      <Section id="a21" title="A21. Security and sign-in rules">
        <Panel>
          <Bullets>
            <li>Every agent has their own account; Microsoft 365 sign-in replaces passwords at go-live.</li>
            <li>Sign-in attempts are limited (20 per 10 minutes per network address).</li>
            <li>Live updates (ticket changes, notes, presence) go only to agents allowed to open that ticket.</li>
            <li>File links are signed and expire after 12 to 18 hours; agents can attach only files they uploaded.</li>
            <li>
              Client forms use single-use, expiring links that reveal nothing when wrong, limit submissions, block bots and can’t be embedded in other sites.
              Exported spreadsheets are protected against formula injection.
            </li>
          </Bullets>
          <Label>Before go-live</Label>
          <p>The review account list and this guide are for the review stage and will be switched off.</p>
        </Panel>
      </Section>
    </>
  );
}
