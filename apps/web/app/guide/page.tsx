import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { ChatPart, TogetherPart } from '@/components/guide/guide-chat';
import { HelpdeskPart } from '@/components/guide/guide-helpdesk';
import { GUIDE_PARTS } from '@/components/guide/guide-nav';
import { GuideShell } from '@/components/guide/guide-shell';
import { Bullets, Callout, DataTable, Pair, Panel, Section } from '@/components/guide/guide-ui';

export const metadata: Metadata = {
  title: 'Review guide',
  description: 'Front-end review guide for GSIT Helpdesk and GS Chat: every feature, how to use it, and how access works.',
  robots: { index: false, follow: false },
};

/**
 * Review guide for the front-end mockup (/guide). Public, like the client forms: no sign-in, and none of the agent app's providers.
 * It is for the review stage; build with NEXT_PUBLIC_HELPDESK_GUIDE=off to remove it (the page then answers 404).
 */
export default function GuidePage() {
  if (process.env.NEXT_PUBLIC_HELPDESK_GUIDE === 'off') notFound();
  return (
    <GuideShell parts={GUIDE_PARTS}>
      <header className="rounded-lg border border-line bg-surface px-6 py-7 shadow-card sm:px-8">
        <p className="text-[11.5px] font-bold tracking-[0.12em] text-primary uppercase">Front-end mockup · review guide</p>
        <h1 className="mt-1.5 text-[30px] leading-tight font-extrabold tracking-[-0.025em] text-heading sm:text-[34px]">GSIT Helpdesk and GS Chat</h1>
        <p className="mt-3 max-w-2xl text-[15px] leading-relaxed text-muted">
          Every feature in both apps, how to use it, and how access works, for review before the production back end is built. Use the menu to jump to any
          section; section numbers (for example A5 or B4) can be quoted in feedback.
        </p>
        <dl className="mt-5 grid gap-3 text-[13.5px] sm:grid-cols-3">
          {[
            ['Part A', 'GSIT Helpdesk', 'Tickets, clients, SLA, time and performance; replaces Freshservice'],
            ['Part B', 'GS Chat', 'WhatsApp, website bot and live chat; replaces Freshchat'],
            ['Part C', 'Working together', 'Tickets from chats, files, routing and status'],
          ].map(([tag, title, text]) => (
            <div key={tag} className="rounded-md border border-line-soft bg-subtle px-4 py-3">
              <dt className="text-[11px] font-bold tracking-[0.08em] text-label uppercase">{tag}</dt>
              <dd className="mt-0.5 font-bold text-heading">{title}</dd>
              <dd className="mt-0.5 text-[12.5px] leading-snug text-muted">{text}</dd>
            </div>
          ))}
        </dl>
      </header>

      <div className="space-y-10 text-[14.5px] leading-relaxed text-ink-2 [&_b]:font-semibold [&_b]:text-ink">
        <Section id="about" title="About this review">
          <p className="max-w-3xl">
            GSIT Helpdesk and GS Chat are two in-house applications for the IT remote support team. They replace Freshservice (tickets, clients, service levels)
            and Freshchat (WhatsApp, the website bot and live chat). Each has its own sign-in, and they are connected: an agent in GS Chat can turn a
            conversation into a GSIT Helpdesk ticket.
          </p>
          <p className="max-w-3xl">
            This is the <b>front-end mockup</b>: every screen, form, rule and permission works as it will in production, on a demonstration back end. The review
            confirms the screens, flow, wording and access rules before the production back end is built.
          </p>
          <Callout tone="warning" title="Please note while reviewing">
            <Bullets>
              <li>
                <b>Demonstration data</b> resets whenever the review server restarts; anything you create may disappear.
              </li>
              <li>
                <b>The review server sleeps when idle.</b> The first page after a quiet period can take up to a minute.
              </li>
              <li>
                <b>No real emails or WhatsApp messages are sent.</b> Incoming messages are simulated, so new tickets and replies appear on their own.
              </li>
              <li>Both apps work on desktop, tablet and phone. Please review on more than one if you can.</li>
            </Bullets>
          </Callout>
          <Panel title="How to give feedback">
            <p>
              For each comment, note the app, the page, the account you signed in as, what you did, what you expected and what happened. A screenshot helps, and
              section numbers from this guide make references easy.
            </p>
          </Panel>
        </Section>

        <Section
          id="accounts"
          title="Review accounts and roles"
          intro={
            <>
              Both apps use the same three roles: <b>Super Admin</b>, <b>Lead</b> and <b>Agent</b>. Sign in as any account below to see the app as that person
              would. The review password is shared separately by the project team.
            </>
          }
        >
          <Pair>
            <div className="space-y-2">
              <h3 className="text-[15px] font-bold text-heading">GSIT Helpdesk</h3>
              <DataTable
                caption="GSIT Helpdesk review accounts"
                head={['Account', 'Role', 'Look for']}
                rows={[
                  ['muneer@example.com', 'Super Admin', 'Every privilege and setting'],
                  ['ajmal@example.com', 'Lead', 'Network and Server groups'],
                  ['nirmal@example.com', 'Lead', 'Desktop group; export denied to him'],
                  ['vishal@example.com', 'Agent', 'Merge granted to him'],
                  ['rinshin@example.com', 'Agent', 'Standard agent'],
                  ['saheer@example.com', 'Agent', 'Away; no default signature'],
                  ['goodwin@example.com', 'Agent', 'Desktop and Server groups'],
                ]}
              />
            </div>
            <div className="space-y-2">
              <h3 className="text-[15px] font-bold text-heading">GS Chat</h3>
              <DataTable
                caption="GS Chat review accounts"
                head={['Account', 'Role', 'Look for']}
                rows={[
                  ['muneer@example.com', 'Super Admin', 'Settings and agents'],
                  ['ajmal@example.com', 'Lead', 'Support and Sales'],
                  ['nirmal@example.com', 'Lead', 'Support'],
                  ['vishal@example.com', 'Agent', 'Support'],
                  ['rinshin@example.com', 'Agent', 'Support'],
                  ['saheer@example.com', 'Agent', 'Support and Sales; Away'],
                  ['sara@gschat.example', 'Agent', 'Sales; no helpdesk account'],
                ]}
              />
            </div>
          </Pair>
          <Callout>
            <p>
              A good review covers each app at least twice: once as a <b>Super Admin</b> to see everything, and once as an <b>Agent</b> to confirm what is
              hidden or refused.
            </p>
          </Callout>
        </Section>

        <HelpdeskPart />
        <ChatPart />
        <TogetherPart />
      </div>
    </GuideShell>
  );
}
