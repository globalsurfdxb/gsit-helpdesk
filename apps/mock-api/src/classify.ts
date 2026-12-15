/**
 * Picks a category and a group for an incoming ticket (email, WhatsApp, GS Chat) from words in its subject and
 * message. Each category has a keyword list; the category with the most matching keywords wins (ties go to the
 * earlier category in the list). With no match the category stays empty rather than guessing.
 *
 * The group follows the category: network issues go to Network, server issues to Server & Backup, everything else
 * to Desktop & M365. A category or group an admin has deleted is skipped; a missing group falls back to
 * Desktop & M365, then to the first group.
 */
import type { ID } from '@helpdesk/api';
import { db } from './db';

interface Rule {
  categoryId: ID;
  groupId: ID;
  /** Whole words or phrases, lower case; a trailing * matches any ending ("print*" = printer, printing) */
  keywords: string[];
}

const DEFAULT_GROUP = 'grp_desktop';

/** In order of preference when two categories match equally */
const RULES: Rule[] = [
  {
    categoryId: 'cat_access',
    groupId: 'grp_desktop',
    keywords: [
      'password*',
      'locked out',
      'lockout',
      'login',
      'log in',
      'sign in',
      'signin',
      'mfa',
      '2fa',
      'authenticator',
      'permission*',
      'access request',
      'need access',
      'grant me',
      'read access',
      'write access',
      'new user',
      'new starter',
      'account disabled',
      'unlock',
      'reset my',
    ],
  },
  {
    categoryId: 'cat_server',
    groupId: 'grp_server',
    keywords: [
      'server*',
      'backup*',
      'restore',
      'hyper-v',
      'vmware',
      'virtual machine',
      'vm',
      'storage',
      'nas',
      'raid',
      'disk space',
      'shared drive',
      'file share',
      'share drive',
      'temperature',
      'domain controller',
      'active directory',
    ],
  },
  {
    categoryId: 'cat_network',
    groupId: 'grp_network',
    keywords: [
      'internet',
      'vpn',
      'wifi',
      'wi-fi',
      'wireless',
      'firewall',
      'network*',
      'router*',
      'switch',
      'dns',
      'dhcp',
      'ip address',
      'lan',
      'wan',
      'isp',
      'bandwidth',
      'connectivity',
      'no connection',
      'teams calls',
      'access point',
    ],
  },
  {
    categoryId: 'cat_email',
    groupId: 'grp_desktop',
    keywords: [
      'email*',
      'e-mail*',
      'outlook',
      'mailbox*',
      'inbox',
      'microsoft 365',
      'office 365',
      'm365',
      'o365',
      'exchange',
      'onedrive',
      'sharepoint',
      'calendar',
      'spam',
      'phishing',
      'teams',
    ],
  },
  {
    categoryId: 'cat_hardware',
    groupId: 'grp_desktop',
    keywords: [
      'print*',
      'toner',
      'scanner',
      'laptop*',
      'desktop',
      'pc',
      'computer',
      'monitor*',
      'screen',
      'keyboard',
      'mouse',
      'docking',
      'dock',
      'headset',
      'webcam',
      'battery',
      'charger',
      'jam*',
      'paper',
      'hardware',
    ],
  },
  {
    categoryId: 'cat_software',
    groupId: 'grp_desktop',
    keywords: [
      'install*',
      'software',
      'application',
      'app',
      'update*',
      'upgrade',
      'licen*',
      'crash*',
      'excel',
      'word',
      'powerpoint',
      'adobe',
      'acrobat',
      'antivirus',
      'browser',
      'chrome',
    ],
  },
];

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Whole-word patterns: "vm" does not match "vmware", "ip address" needs both words */
const PATTERNS = RULES.map((rule) => ({
  rule,
  words: rule.keywords.map((k) => ({
    keyword: k.replace(/\*$/, ''),
    re: new RegExp(`(?<![\\w-])${escape(k.replace(/\*$/, '')).replace(/ /g, '\\s+')}${k.endsWith('*') ? '[\\w-]*' : ''}(?![\\w-])`, 'i'),
  })),
}));

export interface Classification {
  categoryId: ID | null;
  groupId: ID | null;
  /** The keywords that decided it, for the activity log */
  matched: string[];
}

function groupOrFallback(groupId: ID): ID | null {
  if (db.groups.some((g) => g.id === groupId)) return groupId;
  if (db.groups.some((g) => g.id === DEFAULT_GROUP)) return DEFAULT_GROUP;
  return db.groups[0]?.id ?? null;
}

export function classify(text: string): Classification {
  let best: { rule: Rule; matched: string[] } | null = null;
  for (const { rule, words } of PATTERNS) {
    // A category an admin deleted can't be chosen
    if (!db.categories.some((c) => c.id === rule.categoryId)) continue;
    const matched = words.filter((w) => w.re.test(text)).map((w) => w.keyword);
    if (matched.length && (!best || matched.length > best.matched.length)) best = { rule, matched };
  }
  if (!best) return { categoryId: null, groupId: groupOrFallback(DEFAULT_GROUP), matched: [] };
  return { categoryId: best.rule.categoryId, groupId: groupOrFallback(best.rule.groupId), matched: best.matched };
}
