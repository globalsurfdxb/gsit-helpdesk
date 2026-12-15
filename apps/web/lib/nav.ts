import type { Permission } from '@helpdesk/api';
import {
  Building2,
  ClipboardList,
  Inbox,
  KeyRound,
  Gauge,
  LayoutDashboard,
  LayoutGrid,
  MessageSquareText,
  Plug,
  Settings,
  ShieldCheck,
  UserCog,
  Users,
  type LucideIcon,
} from 'lucide-react';

export interface ScopeTab {
  href: string;
  label: string;
  /** Shown only with this privilege */
  permission?: Permission;
  /** Exact match only (otherwise sub-paths are active too) */
  exact?: boolean;
  /** Settings only: heading the page is listed under, a one-line description and an icon (home tiles and sub-menu) */
  group?: string;
  description?: string;
  icon?: LucideIcon;
  /** Shows a count next to the label, e.g. requests waiting for review */
  badge?: 'onboarding' | 'client-updates';
}

export interface Section {
  key: string;
  label: string;
  /** Title in the top bar */
  title: string;
  href: string;
  icon: LucideIcon;
  /** Path prefixes that belong to the section */
  match: string[];
  /** Visible when the agent holds any of these (empty = everyone) */
  anyOf?: Permission[];
  tabs: ScopeTab[];
  /** Pinned to the bottom of the rail */
  bottom?: boolean;
  /** Pages listed in a left sub-menu (with a home page) instead of top-bar tabs */
  sidebar?: boolean;
}

export const SECTIONS: Section[] = [
  {
    key: 'tickets',
    label: 'Tickets',
    title: 'Helpdesk',
    href: '/tickets',
    icon: Inbox,
    match: ['/tickets'],
    tabs: [],
  },
  {
    key: 'dashboard',
    label: 'Dashboard',
    title: 'Dashboard',
    href: '/dashboard',
    icon: LayoutDashboard,
    match: ['/dashboard'],
    tabs: [],
  },
  {
    // Everyone sees their own figures; team and everyone's figures, and who is working now, by privilege
    key: 'performance',
    label: 'Performance',
    title: 'Performance',
    href: '/performance',
    icon: Gauge,
    match: ['/performance'],
    tabs: [],
  },
  {
    key: 'clients',
    label: 'Clients',
    title: 'Clients',
    href: '/companies',
    icon: Building2,
    match: ['/companies', '/contacts'],
    tabs: [
      { href: '/companies', label: 'Companies' },
      { href: '/contacts', label: 'Contacts' },
      { href: '/companies/onboarding', label: 'Onboarding', permission: 'clients.manage', badge: 'onboarding' },
      { href: '/companies/updates', label: 'Client updates', permission: 'clients.manage', badge: 'client-updates' },
    ],
  },
  {
    // Everyone can manage their own canned responses; the admin pages appear only with their privilege
    key: 'settings',
    label: 'Settings',
    title: 'Settings',
    href: '/admin',
    icon: Settings,
    match: ['/canned-responses', '/admin'],
    bottom: true,
    sidebar: true,
    tabs: [
      {
        href: '/admin/agents',
        label: 'Agents',
        permission: 'admin.agents',
        group: 'People',
        icon: UserCog,
        description: 'Add agents, set their role, groups, capacity and personal privileges.',
      },
      {
        href: '/admin/roles',
        label: 'Roles & privileges',
        permission: 'admin.roles',
        group: 'People',
        icon: KeyRound,
        description: 'Compare roles and choose what each one can do.',
      },
      {
        href: '/admin/groups',
        label: 'Groups & routing',
        permission: 'admin.groups',
        group: 'People',
        icon: Users,
        description: 'Teams that share tickets, and round-robin assignment.',
      },
      {
        href: '/admin/plans',
        label: 'Plans',
        permission: 'admin.service_plans',
        group: 'Service',
        icon: LayoutGrid,
        description: 'Plan templates such as Business 360 AMC, given to client companies.',
      },
      {
        href: '/admin/sla-policies',
        label: 'SLA policies',
        permission: 'admin.service_plans',
        group: 'Service',
        icon: ShieldCheck,
        description: 'Response and resolution targets per priority.',
      },
      {
        href: '/admin/fields',
        label: 'Ticket fields',
        permission: 'admin.fields',
        group: 'Tickets',
        icon: ClipboardList,
        description: 'Statuses, categories and tags.',
      },
      {
        href: '/admin/integrations',
        label: 'Integrations',
        permission: 'admin.integrations',
        group: 'Integrations',
        icon: Plug,
        description: 'GS Chat connection: service key, webhook and recent activity.',
      },
      {
        href: '/canned-responses',
        label: 'Canned responses',
        group: 'Productivity',
        icon: MessageSquareText,
        description: 'Saved replies with placeholders, personal or shared.',
      },
    ],
  },
];

export const isActivePath = (pathname: string, href: string, exact = false) =>
  exact ? pathname === href : pathname === href || pathname.startsWith(`${href}/`);

/** The tab for the current page: the most specific match wins, so /companies/onboarding is not also "Companies" */
export function activeTab<T extends ScopeTab>(tabs: T[], pathname: string): T | undefined {
  return tabs.filter((t) => isActivePath(pathname, t.href, t.exact)).sort((a, b) => b.href.length - a.href.length)[0];
}

export function sectionFor(pathname: string): Section | undefined {
  return SECTIONS.find((s) => s.match.some((m) => isActivePath(pathname, m)));
}

export const SETTINGS_GROUPS = ['People', 'Service', 'Tickets', 'Productivity', 'Integrations'] as const;

/** Pages of a section the agent may open, in menu order */
export const allowedTabs = (section: Section, can: (permission: Permission) => boolean) => section.tabs.filter((t) => !t.permission || can(t.permission));

/** Where a section's link goes: Settings has no home page, so it opens the first page the agent may use */
export function sectionHref(section: Section, can: (permission: Permission) => boolean): string {
  return section.sidebar ? (allowedTabs(section, can)[0]?.href ?? '/tickets') : section.href;
}

/** The Onboarding page with a client's request open for review */
export const onboardingRequestHref = (submissionId: string) => `/companies/onboarding?request=${encodeURIComponent(submissionId)}`;

/** The Client updates page with a client's changes open for review */
export const clientUpdateHref = (requestId: string) => `/companies/updates?request=${encodeURIComponent(requestId)}`;
