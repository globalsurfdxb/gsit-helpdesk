/** Sections of the review guide, in page order. Ids are the page anchors (/guide#a5). */
export interface GuideItem {
  id: string;
  code?: string;
  label: string;
  /** Extra words the section filter matches */
  keywords?: string;
}

export interface GuidePart {
  title: string;
  /** Id of the part's banner, which counts as its first section when highlighting the menu */
  anchor?: string;
  items: GuideItem[];
}

export const GUIDE_PARTS: GuidePart[] = [
  {
    title: 'Before you start',
    items: [
      { id: 'about', label: 'About this review', keywords: 'mockup feedback limits' },
      { id: 'accounts', label: 'Review accounts and roles', keywords: 'sign in login password demo' },
    ],
  },
  {
    title: 'Part A · GSIT Helpdesk',
    anchor: 'part-a',
    items: [
      { id: 'a1', code: 'A1', label: 'End-to-end flow', keywords: 'ticket lifecycle' },
      { id: 'a2', code: 'A2', label: 'Sign-in and navigation', keywords: 'login rail menu' },
      { id: 'a3', code: 'A3', label: 'Dashboard', keywords: 'figures kpi charts' },
      { id: 'a4', code: 'A4', label: 'Ticket list, views and export', keywords: 'filters bulk merge saved views excel csv' },
      { id: 'a5', code: 'A5', label: 'Ticket page', keywords: 'reply note conversation activity details presence' },
      { id: 'a6', code: 'A6', label: 'New tickets and routing', keywords: 'round-robin category group automatic assign' },
      { id: 'a7', code: 'A7', label: 'Child tickets', keywords: 'parent split rollout' },
      { id: 'a8', code: 'A8', label: 'Canned responses and macros', keywords: 'templates shortcuts' },
      { id: 'a9', code: 'A9', label: 'Attachments', keywords: 'files images upload' },
      { id: 'a10', code: 'A10', label: 'Time tracking', keywords: 'timer billable time log' },
      { id: 'a11', code: 'A11', label: 'SLA, business hours, pauses', keywords: 'due response resolution time zone' },
      { id: 'a12', code: 'A12', label: 'Notifications and availability', keywords: 'bell leave away online' },
      { id: 'a13', code: 'A13', label: 'Companies and contacts', keywords: 'clients customers' },
      { id: 'a14', code: 'A14', label: 'Lifecycle, users, plan expiry', keywords: 'inactive expired supported users reminders renew' },
      { id: 'a15', code: 'A15', label: 'Client onboarding', keywords: 'link form new client import' },
      { id: 'a16', code: 'A16', label: 'Client details updates', keywords: 'link form update review' },
      { id: 'a17', code: 'A17', label: 'Performance and export', keywords: 'agents timesheet billing working now' },
      { id: 'a18', code: 'A18', label: 'Profile and signatures', keywords: 'email signature workload' },
      { id: 'a19', code: 'A19', label: 'Settings', keywords: 'admin agents roles groups fields plans sla integrations' },
      { id: 'a20', code: 'A20', label: 'Privileges', keywords: 'permissions roles access super admin lead agent' },
      { id: 'a21', code: 'A21', label: 'Security and sign-in rules', keywords: 'sessions files links' },
    ],
  },
  {
    title: 'Part B · GS Chat',
    anchor: 'part-b',
    items: [
      { id: 'b1', code: 'B1', label: 'End-to-end flow', keywords: 'conversation lifecycle' },
      { id: 'b2', code: 'B2', label: 'Sign-in and passwords', keywords: 'login reset change availability' },
      { id: 'b3', code: 'B3', label: 'Inbox and views', keywords: 'needs pickup filters search' },
      { id: 'b4', code: 'B4', label: 'Picking up chats', keywords: 'handler take over release resolve' },
      { id: 'b5', code: 'B5', label: 'Conversation and composer', keywords: 'reply emoji files' },
      { id: 'b6', code: 'B6', label: 'WhatsApp, bot and live chat', keywords: 'channels templates 24 hours widget' },
      { id: 'b7', code: 'B7', label: 'Details panel and contacts', keywords: 'labels previous conversations' },
      { id: 'b8', code: 'B8', label: 'Notes and notifications', keywords: 'mentions private' },
      { id: 'b9', code: 'B9', label: 'Canned responses', keywords: 'templates shortcuts' },
      { id: 'b10', code: 'B10', label: 'Settings', keywords: 'agents groups channels integration' },
      { id: 'b11', code: 'B11', label: 'Privileges and security', keywords: 'permissions roles' },
    ],
  },
  {
    title: 'Part C · Working together',
    anchor: 'part-c',
    items: [
      { id: 'c1', code: 'C1', label: 'Creating a ticket from a chat', keywords: 'gs chat helpdesk integration' },
      { id: 'c2', code: 'C2', label: 'Files, routing, status sync', keywords: 'attachments transcript webhook' },
      { id: 'checklist', label: 'Review checklist and limits', keywords: 'appendix test path known limits' },
    ],
  },
];
