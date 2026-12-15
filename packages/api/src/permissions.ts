/**
 * Privilege catalogue. Roles grant a set of privileges; each agent can also be granted or denied
 * individual privileges on top of their role. The backend computes the effective set and enforces it;
 * the front end only uses it to show or hide controls.
 */

export const PERMISSIONS = {
  // Tickets
  'tickets.view_all': {
    group: 'Tickets',
    label: 'View all tickets',
    description: 'Without this, agents see only tickets in their groups or assigned to them.',
  },
  'tickets.create': { group: 'Tickets', label: 'Create tickets', description: 'Raise tickets on behalf of clients.' },
  'tickets.edit': { group: 'Tickets', label: 'Edit ticket properties', description: 'Change status, priority, category, tags and other fields.' },
  'tickets.assign': { group: 'Tickets', label: 'Assign and reassign', description: 'Assign tickets to any agent or group.' },
  'tickets.reply': { group: 'Tickets', label: 'Reply and add notes', description: 'Send replies to clients and add notes.' },
  'tickets.merge': { group: 'Tickets', label: 'Merge tickets', description: 'Combine duplicate tickets into one.' },
  'tickets.manage_children': { group: 'Tickets', label: 'Manage child tickets', description: 'Split work into child tickets, and link or unlink them.' },
  'tickets.bulk_update': { group: 'Tickets', label: 'Bulk update', description: 'Update many tickets at once from the list.' },
  'tickets.export': { group: 'Tickets', label: 'Export tickets', description: 'Download ticket lists as Excel or CSV.' },
  'tickets.delete': { group: 'Tickets', label: 'Delete tickets', description: 'Move tickets to trash.' },
  'time.edit_others': { group: 'Tickets', label: 'Edit others’ time entries', description: 'Correct time logged by other agents.' },
  // Clients
  'clients.manage': {
    group: 'Clients',
    label: 'Manage companies and contacts',
    description: 'Create and edit companies, contacts, VIP flags and each company’s plan.',
  },
  // Productivity
  'canned.manage_shared': { group: 'Productivity', label: 'Manage shared canned responses', description: 'Create global, group and client canned responses.' },
  'views.share': { group: 'Productivity', label: 'Share saved filters', description: 'Share saved ticket filters with groups or everyone.' },
  // Performance (everyone always sees their own figures)
  'performance.view_team': {
    group: 'Performance',
    label: 'View team performance',
    description: 'See the figures of members of your groups who don’t view performance themselves, e.g. a lead and their agents.',
  },
  'performance.view_all': {
    group: 'Performance',
    label: 'View everyone’s performance',
    description: 'See the figures of every agent, including leads and admins.',
  },
  'performance.live': {
    group: 'Performance',
    label: 'See who is working now',
    description: 'See which tickets the agents you can view have a timer running on, are viewing or are typing on.',
  },
  'performance.export': {
    group: 'Performance',
    label: 'Export performance',
    description: 'Download performance reports (Excel or CSV) for the agents you can view.',
  },
  // Administration
  'admin.fields': { group: 'Administration', label: 'Manage statuses, categories and tags', description: 'Customise ticket fields.' },
  'admin.groups': { group: 'Administration', label: 'Manage groups and assignment', description: 'Edit groups and round-robin rules.' },
  'admin.agents': { group: 'Administration', label: 'Manage agents', description: 'Add agents, change roles and individual privileges.' },
  'admin.roles': { group: 'Administration', label: 'Manage roles', description: 'Create roles and edit their privileges.' },
  'admin.service_plans': {
    group: 'Administration',
    label: 'Manage SLA policies and plans',
    description: 'Create SLA policies and plan templates such as Business 360 AMC.',
  },
  'admin.integrations': { group: 'Administration', label: 'View integrations', description: 'See the GS Chat connection status (secrets stay masked).' },
} as const;

export type Permission = keyof typeof PERMISSIONS;
export const ALL_PERMISSIONS = Object.keys(PERMISSIONS) as Permission[];

export const PERMISSION_GROUPS = ['Tickets', 'Clients', 'Productivity', 'Performance', 'Administration'] as const;

/** Default privileges of the built-in roles (editable by a super admin, except Super Admin itself). */
export const DEFAULT_ROLE_PERMISSIONS: Record<'super_admin' | 'lead' | 'agent', Permission[]> = {
  super_admin: ALL_PERMISSIONS,
  lead: [
    'tickets.view_all',
    'tickets.create',
    'tickets.edit',
    'tickets.assign',
    'tickets.reply',
    'tickets.merge',
    'tickets.manage_children',
    'tickets.bulk_update',
    'tickets.export',
    'time.edit_others',
    'clients.manage',
    'canned.manage_shared',
    'views.share',
    'performance.view_team',
    'performance.live',
    'performance.export',
    'admin.groups',
  ],
  agent: ['tickets.create', 'tickets.edit', 'tickets.reply'],
};
