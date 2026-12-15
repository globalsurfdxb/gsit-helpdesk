/**
 * Placeholders available in canned responses and signatures, e.g. "Hi {{contact.first_name}}".
 * Rendering is plain text substitution, shared by web and mobile.
 */
export const PLACEHOLDERS = {
  'contact.name': 'Contact full name',
  'contact.first_name': 'Contact first name',
  'company.name': 'Company name',
  'ticket.id': 'Ticket ID, e.g. TKT-10421',
  'ticket.subject': 'Ticket subject',
  'agent.name': 'Your name',
  'agent.first_name': 'Your first name',
} as const;

export type PlaceholderKey = keyof typeof PLACEHOLDERS;
export type PlaceholderValues = Partial<Record<PlaceholderKey, string | null | undefined>>;

/** Replaces known placeholders; unknown ones are left as typed so the agent notices them. */
export function renderTemplate(template: string, values: PlaceholderValues): string {
  return template.replace(/\{\{\s*([a-z_.]+)\s*\}\}/g, (match, key: string) => {
    const value = values[key as PlaceholderKey];
    return value ?? match;
  });
}
