import { ArrowLeftRight, MessagesSquare } from 'lucide-react';
import { Bullets, DataTable, Kbd, Pair, Panel, PartHeader, Section, Steps, Tick } from './guide-ui';

/** Part B of the review guide: GS Chat */
export function ChatPart() {
  return (
    <>
      <PartHeader
        id="part-b"
        tag="Part B"
        title="GS Chat"
        icon={<MessagesSquare />}
        text="The agents’ inbox for client conversations on WhatsApp, the website bot and live chat. Agents pick up chats, reply, add private notes, and turn a conversation into a GSIT Helpdesk ticket when follow-up work is needed."
      />

      <Section id="b1" title="B1. End-to-end flow">
        <Panel>
          <Steps
            items={[
              <>
                <b>A client writes in</b> on WhatsApp, or on the company website, where the <b>bot</b> greets them, asks their name and email, and answers
                common questions.
              </>,
              <>
                <b>The bot hands over</b> to the Support group when the visitor asks for a person or the bot misses repeatedly. WhatsApp and live chats go
                straight to the inbox.
              </>,
              <>
                <b>The chat waits in Needs pickup</b>, oldest waiting customer first.
              </>,
              <>
                <b>An agent picks it up</b> and becomes its only <b>handler</b>, so the customer never gets two answers. Colleagues can still add private notes
                and @mention each other.
              </>,
              <>
                <b>The agent replies</b> with canned responses, emoji and files. On WhatsApp, after 24 hours of customer silence, only approved templates can be
                sent.
              </>,
              <>
                <b>If follow-up work is needed</b>, the agent creates a GSIT Helpdesk ticket from the chat; the transcript and files go with it (Part C).
              </>,
              <>
                <b>The agent resolves the chat</b> or releases it to Needs pickup. If the customer writes again, the same thread reopens with every earlier
                message.
              </>,
            ]}
          />
        </Panel>
      </Section>

      <Section id="b2" title="B2. Sign-in and passwords">
        <Pair>
          <Panel title="Accounts and passwords">
            <Bullets>
              <li>Everyone signs in with their own work email and password. Super Admin is a role, not a separate account.</li>
              <li>
                <b>Super Admins</b> set a first password when adding an agent, and use <b>Reset password</b> (Settings › Agents, ⋯ menu) when someone forgets
                it; the agent is signed out everywhere.
              </li>
              <li>
                <b>Every agent</b> can use <b>Change password</b> in the profile menu after entering the current one; other sessions are signed out.
              </li>
              <li>Passwords need 8 to 128 characters. Microsoft sign-in is planned for go-live.</li>
            </Bullets>
          </Panel>
          <Panel title="Layout and availability">
            <Bullets>
              <li>A left rail (Inbox, Canned, Settings) and a top bar with notifications and the profile menu.</li>
              <li>
                From the profile menu, agents set themselves <b>Online</b>, <b>Away</b> or <b>Offline</b>.
              </li>
              <li>Sign-ins expire after 12 hours idle and 14 days at most; sign-in and password changes are rate limited.</li>
            </Bullets>
          </Panel>
        </Pair>
      </Section>

      <Section id="b3" title="B3. Inbox and views">
        <Panel>
          <Bullets>
            <li>
              <b>Three panes:</b> the conversation list, the conversation, and the details panel. Updates arrive live.
            </li>
            <li>
              <b>Views</b>, each with a count: <b>Needs pickup</b> (default; oldest waiting first), <b>Handled by me</b>, <b>All chats</b>, <b>With the bot</b>,
              and one per group.
            </li>
            <li>
              <b>Filters</b> for channel (WhatsApp, website bot, live chat) and status; <b>search</b> by name, phone, email or C-number.
            </li>
            <li>Each row shows “Picked up by X · 5m ago” or “Needs pickup”, and the last message.</li>
            <li>Every agent sees every conversation. Groups are a label and a filter; any agent can change a chat’s group.</li>
          </Bullets>
        </Panel>
      </Section>

      <Section
        id="b4"
        title="B4. Picking up chats"
        intro="Chats are never assigned automatically: agents pick them up, as in Freshchat. Each chat has one handler, and only the handler can reply to the customer."
      >
        <Pair>
          <Panel title="Picking up and replying">
            <Bullets>
              <li>
                <b>Pick up</b> with one click (<b>Take from bot</b> while the bot has it). A first reply or note on an unclaimed chat also picks it up. If two
                agents click together, the first wins.
              </li>
              <li>
                Others see “X is handling this chat”, with <b>Take over</b> and <b>Add a private note</b>. A refused reply keeps the typed text.
              </li>
              <li>On an unclaimed chat, the composer warns when another agent is already typing.</li>
            </Bullets>
          </Panel>
          <Panel title="Handing over and closing">
            <Bullets>
              <li>
                <b>Take over</b> asks for confirmation and an optional reason; the thread shows “Y took over from X” and X is notified.
              </li>
              <li>Only the handler can resolve or set pending. Group, labels, tickets and contact details stay open to everyone.</li>
              <li>
                <b>Release chat</b> (Resolve menu) hands it back to Needs pickup. Resolving clears the handler.
              </li>
              <li>Deactivating an agent returns their open chats to Needs pickup.</li>
            </Bullets>
          </Panel>
        </Pair>
      </Section>

      <Section id="b5" title="B5. Conversation and composer">
        <Panel>
          <Bullets>
            <li>
              The full thread: customer and agent messages, private notes (marked), system lines (picked up, took over, bot handoff), bot buttons, images and
              files, and WhatsApp delivery and read ticks.
            </li>
            <li>
              <b>Composer:</b> switch between <b>Reply</b> and <b>Private note</b>; canned responses with <Kbd>/</Kbd>; emoji; attach images and PDFs (up to 5
              MB).
            </li>
            <li>A message with unfilled placeholders cannot be sent.</li>
            <li>Repeat customers see earlier, resolved conversations above the current one. Arabic and mixed-language chats are supported.</li>
          </Bullets>
        </Panel>
      </Section>

      <Section id="b6" title="B6. WhatsApp, website bot and live chat">
        <Pair>
          <Panel title="WhatsApp">
            <Bullets>
              <li>Messages arrive in the official WhatsApp Business format and are verified on arrival.</li>
              <li>
                <b>24-hour rule:</b> free-form replies for 24 hours after the customer’s last message; after that, <b>approved templates</b> only.
              </li>
              <li>One continuous thread per customer, as in WhatsApp Web; history is never removed.</li>
              <li>Delivery and read ticks follow WhatsApp’s status updates; a failed template is marked.</li>
            </Bullets>
          </Panel>
          <Panel title="Website bot and live chat">
            <Bullets>
              <li>The bot asks name and email, answers FAQs by question or keyword, offers buttons, and hands over to Support.</li>
              <li>The live chat widget has its own title, welcome message, button text and colour; Settings gives the embed code.</li>
              <li>Visitors see agents’ first names only, never notes or other conversations.</li>
              <li>
                Try it on the demo client website: <Kbd>gsit-livechat.vercel.app/demo-site</Kbd>
              </li>
            </Bullets>
          </Panel>
        </Pair>
      </Section>

      <Section id="b7" title="B7. Details panel and contacts">
        <Panel>
          <Bullets>
            <li>
              <b>Contact:</b> name, email and phone, editable with <b>Edit contact</b>. Contacts match GSIT Helpdesk’s, so tickets find the existing requester.
            </li>
            <li>
              <b>Conversation:</b> the handler, group and <b>labels</b>.
            </li>
            <li>
              <b>GSIT Helpdesk tickets</b> created from the chat, with live status; <b>Create ticket</b> and <b>Refresh</b>.
            </li>
            <li>
              <b>Previous conversations</b> with the same customer.
            </li>
          </Bullets>
        </Panel>
      </Section>

      <Section id="b8" title="B8. Notes and notifications">
        <Panel>
          <Bullets>
            <li>
              Private notes are for agents only. Any agent can add one to any chat, for example to help or to @mention someone; a note never takes a chat over.
            </li>
            <li>Notes never reach the customer and are left out of the ticket transcript.</li>
            <li>The bell notifies @mentions in notes and take-overs of your chats.</li>
          </Bullets>
        </Panel>
      </Section>

      <Section id="b9" title="B9. Canned responses">
        <Panel>
          <Bullets>
            <li>
              <b>Personal</b> or <b>shared</b> (shared need the privilege), grouped by category.
            </li>
            <li>
              Placeholders such as <Kbd>{'{{contact.first_name}}'}</Kbd>, with a live preview while editing.
            </li>
            <li>
              Type <Kbd>/</Kbd> in the composer to pick one. In the rail (Canned) and Settings › Productivity.
            </li>
          </Bullets>
        </Panel>
      </Section>

      <Section id="b10" title="B10. Settings" intro="Grouped like GSIT Helpdesk. Everything except canned responses is for Super Admins.">
        <Pair>
          <Panel title="People">
            <Bullets>
              <li>
                <b>Agents:</b> add, edit, search and filter by role; Edit, Reset password and Deactivate in the ⋯ menu.
              </li>
              <li>
                <b>Groups:</b> name, description and members (for example Support, Sales).
              </li>
            </Bullets>
          </Panel>
          <Panel title="Channels">
            <Bullets>
              <li>
                <b>WhatsApp:</b> number, display name, free-form reply window, approved templates.
              </li>
              <li>
                <b>Website bot &amp; widget:</b> bot on or off, name, greeting, FAQ answers and keywords, handover group; widget title, welcome message, button,
                colour and embed code.
              </li>
            </Bullets>
          </Panel>
          <Panel title="Productivity · Integrations">
            <Bullets>
              <li>
                <b>Canned responses</b> (also in the rail).
              </li>
              <li>
                <b>GSIT Helpdesk:</b> connection status, masked key and secret, the last update received, and exactly what GS Chat may do in GSIT Helpdesk.
              </li>
            </Bullets>
          </Panel>
        </Pair>
      </Section>

      <Section id="b11" title="B11. Privileges and security">
        <DataTable
          caption="GS Chat privileges by role"
          head={['Privilege', 'Super Admin', 'Lead', 'Agent']}
          center={[1, 2, 3]}
          rows={[
            ['Manage shared canned responses', <Tick key="a" on />, <Tick key="b" on />, <Tick key="c" />],
            ['Create GSIT Helpdesk tickets', <Tick key="a" on />, <Tick key="b" on />, <Tick key="c" on />],
            ['Settings: channels, bot, widget, integration', <Tick key="a" on />, <Tick key="b" />, <Tick key="c" />],
            ['Manage agents and groups', <Tick key="a" on />, <Tick key="b" />, <Tick key="c" />],
          ]}
        />
        <Panel>
          <Bullets>
            <li>The server enforces every privilege and the one-handler rule; the screens explain it.</li>
            <li>Nobody can change their own role or deactivate themselves. Sign-out, password changes and deactivation end live connections at once.</li>
            <li>The website widget uses a separate, locked-down public channel with limits and bot protection.</li>
            <li>WhatsApp and GSIT Helpdesk messages are verified; file links are signed and expire after 12 to 18 hours.</li>
          </Bullets>
        </Panel>
      </Section>
    </>
  );
}

/** Part C and the checklist */
export function TogetherPart() {
  return (
    <>
      <PartHeader
        id="part-c"
        tag="Part C"
        title="Working together"
        icon={<ArrowLeftRight />}
        text="How a GS Chat conversation becomes a GSIT Helpdesk ticket, and how files, routing and status move between the two apps."
      />

      <Section id="c1" title="C1. Creating a ticket from a chat">
        <Panel>
          <Steps
            items={[
              <>
                In GS Chat, open the conversation and choose <b>Create ticket</b> in the details panel.
              </>,
              <>Check subject, description, priority and requester (filled in from the contact). The drawer says how many files go with the ticket.</>,
              <>
                Choose a <b>group</b>, or leave <b>Let GSIT Helpdesk route it</b> so GSIT Helpdesk picks the group and category from the ticket’s words.
              </>,
              <>
                Create. The ticket is created by the matching GSIT Helpdesk agent (or “GS Chat integration”), assigned by round-robin, and checked against the
                company’s status and plan.
              </>,
              <>A confirmation shows the ticket number and files copied; the ticket chip in the chat opens the ticket in GSIT Helpdesk.</>,
            ]}
          />
          <Bullets>
            <li>
              A double click or <b>Try again</b> never creates a second ticket. If GSIT Helpdesk can’t be reached, nothing is created.
            </li>
            <li>Demo: conversation C-1003 (Khalid Mansour, WhatsApp) is already linked to a ticket with a screenshot and a PDF.</li>
          </Bullets>
        </Panel>
      </Section>

      <Section id="c2" title="C2. Files, routing and status sync">
        <Panel>
          <Bullets>
            <li>
              <b>Transcript:</b> chat messages go to the ticket’s conversation, without private notes or system lines.
            </li>
            <li>
              <b>Files</b> from the client (including WhatsApp media) and the agent appear on the message they came with. Up to 50 files and 100 MB per ticket;
              anything else is listed as <i>Not copied from GS Chat</i> with the reason and an <b>Open chat</b> link.
            </li>
            <li>
              <b>Routing:</b> a group chosen in GS Chat is kept; otherwise automatic routing applies (A6). The category is always set by GSIT Helpdesk.
            </li>
            <li>
              <b>Status sync:</b> status and agent changes reach GS Chat within seconds; <b>Refresh</b> fetches them on demand.
            </li>
            <li>The ticket page links back to the conversation (From chat).</li>
          </Bullets>
        </Panel>
      </Section>

      <Section id="checklist" title="Review checklist and known limits" intro="A suggested path through both apps, about 60–90 minutes.">
        <DataTable
          caption="Suggested review path"
          head={['#', 'Try this', 'Sign in as']}
          rows={[
            ['1', 'Dashboard: switch scope and period; click a key figure', 'Muneer, then Vishal'],
            ['2', 'Ticket list: filter, save a view, bulk update, export', 'Ajmal; then Nirmal (export denied)'],
            ['3', 'Ticket: reply with a canned response and signature, add a note and file, apply a macro, check the logs', 'Vishal'],
            ['4', 'Create a ticket with the agent left empty; check round-robin and the log', 'Muneer'],
            ['5', 'Atlas Logistics parent: add several child tickets', 'Ajmal'],
            ['6', 'Put a ticket in Awaiting client and back; check the SLA card', 'Rinshin'],
            ['7', 'Companies: plan and SLA, deactivate then try a ticket, supported users, Meridian Hotels reminder', 'Muneer'],
            ['8', 'Onboarding (Falcon Freight) and client update (Crescent Dental, UPD-1001)', 'Ajmal'],
            ['9', 'Performance: agent detail, working now, export', 'Ajmal, then Muneer'],
            ['10', 'Profile: create a signature; Settings: compare plans, edit a role', 'Muneer'],
            ['11', 'GS Chat: pick up, reply, try as a second agent, take over, @mention in a note', 'Vishal, then Rinshin'],
            ['12', 'GS Chat: C-1002 (WhatsApp after 24 hours), send a template; demo website bot', 'Vishal'],
            ['13', 'GS Chat: create a ticket with files and “Let GSIT Helpdesk route it”; change its status in GSIT Helpdesk', 'Vishal (both apps)'],
          ]}
        />
        <Panel title="Known limits of the mockup">
          <Bullets>
            <li>Demonstration data that resets on restart; the review server may take up to a minute to wake.</li>
            <li>No real email or WhatsApp is sent; incoming traffic is simulated. The WhatsApp simulator runs on the local copy only.</li>
            <li>Microsoft 365 sign-in is simulated locally; the review sites use passwords.</li>
            <li>SLA public holidays and per-company working hours are not yet included.</li>
            <li>Routing uses a fixed keyword list; an admin screen to edit keywords can be added if needed.</li>
            <li>The production back end (permanent database, real email and WhatsApp, Microsoft sign-in) follows this review.</li>
          </Bullets>
        </Panel>
      </Section>
    </>
  );
}
