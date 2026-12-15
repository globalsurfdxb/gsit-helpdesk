/**
 * Company lifecycle: a company is Active, Inactive (switched off by an agent) or Expired (its plan's expiry date has
 * passed in the company's time zone). Only an Active company, and its contacts, can raise new tickets.
 * Renewing means moving the expiry date forward: the company is Active again at once.
 */

export const COMPANY_STATUSES = ['active', 'inactive', 'expired'] as const;
export type CompanyStatus = (typeof COMPANY_STATUSES)[number];

export const COMPANY_STATUS_LABELS: Record<CompanyStatus, string> = { active: 'Active', inactive: 'Inactive', expired: 'Plan expired' };

/** Calendar date (YYYY-MM-DD) at `ms` in an IANA time zone */
export function dateInZone(ms: number, timeZone: string): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(ms);
}

/** The plan runs through the whole expiry day; the next morning (company time) it has expired. */
export function companyStatusOf(c: { active: boolean; planExpiresOn: string | null; timeZone: string }, now = Date.now()): CompanyStatus {
  if (!c.active) return 'inactive';
  if (c.planExpiresOn && c.planExpiresOn < dateInZone(now, c.timeZone)) return 'expired';
  return 'active';
}

/** Most users a company can be supported for */
export const MAX_SUPPORTED_USERS = 100_000;

export interface SupportedUsersTerms {
  supportedUsers: number | null;
  enforceSupportedUsers: boolean;
}

/**
 * How a company's contact count compares with the users it is supported for. Every contact linked to the
 * company counts. "over" is allowed after a warning; "blocked" is refused (the company enforces its number).
 */
export function supportedUsersCheck(terms: SupportedUsersTerms, contactCount: number): 'ok' | 'over' | 'blocked' {
  if (terms.supportedUsers === null || contactCount <= terms.supportedUsers) return 'ok';
  return terms.enforceSupportedUsers ? 'blocked' : 'over';
}

/** "Atlas Logistics is supported for 30 users and has 30 contacts. This makes 31." */
export function supportedUsersMessage(name: string, terms: SupportedUsersTerms, current: number, adding: number): string {
  const after = current + adding;
  const base = `${name} is supported for ${terms.supportedUsers} ${terms.supportedUsers === 1 ? 'user' : 'users'} and has ${current} ${current === 1 ? 'contact' : 'contacts'}.`;
  return terms.enforceSupportedUsers
    ? `${base} ${after} contacts would go over the limit. Raise the number of supported users or remove a contact first.`
    : `${base} This makes ${after}, over the agreed number.`;
}

/** What an agent types to delete a company, e.g. "sudo delete Atlas Logistics" */
export const deleteCompanyPhrase = (name: string) => `sudo delete ${name}`;

/** Website as typed: "example.com", "www.example.com" or a full URL. Saved with https:// when no scheme was given. */
export function normalizeWebsite(value: string): string {
  const v = value.trim();
  return /^https?:\/\//i.test(v) ? v : `https://${v}`;
}

/** "14 Dec 2026" for a plan date (YYYY-MM-DD), the same in every time zone */
export function formatPlanDate(ymd: string): string {
  return new Date(`${ymd}T00:00:00Z`).toLocaleDateString('en-GB', { timeZone: 'UTC', day: 'numeric', month: 'short', year: 'numeric' });
}

/** Why new tickets are refused, or null when the company can raise them */
export function companyBlockReason(c: { name: string; active: boolean; planExpiresOn: string | null; timeZone: string }, now = Date.now()): string | null {
  const status = companyStatusOf(c, now);
  if (status === 'inactive') return `${c.name} is inactive. New tickets can’t be raised for the company or its contacts until it is activated again.`;
  if (status === 'expired')
    return `${c.name}’s plan expired on ${formatPlanDate(c.planExpiresOn!)}. New tickets can’t be raised for the company or its contacts until the plan is renewed.`;
  return null;
}

// ---------------------------------------------------------------------------
// Plan expiry reminders
// ---------------------------------------------------------------------------

/** Reminder stages: 30, 7 and 1 day before the plan ends, then once it has expired */
export const PLAN_EXPIRY_STAGES = ['d30', 'd7', 'd1', 'expired'] as const;
export type PlanExpiryStage = (typeof PLAN_EXPIRY_STAGES)[number];

/** Whole days from today (in the company's time zone) to the expiry day: 0 on the last day, negative once expired */
export function planDaysLeft(expiresOn: string, timeZone: string, now = Date.now()): number {
  const today = dateInZone(now, timeZone);
  return Math.round((Date.parse(`${expiresOn}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / 86_400_000);
}

/** The reminder due now, or null when the expiry is more than 30 days away */
export function planExpiryStage(daysLeft: number): PlanExpiryStage | null {
  if (daysLeft < 0) return 'expired';
  if (daysLeft <= 1) return 'd1';
  if (daysLeft <= 7) return 'd7';
  if (daysLeft <= 30) return 'd30';
  return null;
}

/** "Expires in 7 days", "Expires tomorrow", "Expires today", "Expired 2 days ago" */
export function planExpiryPhrase(daysLeft: number): string {
  if (daysLeft > 1) return `Expires in ${daysLeft} days`;
  if (daysLeft === 1) return 'Expires tomorrow';
  if (daysLeft === 0) return 'Expires today';
  return daysLeft === -1 ? 'Expired yesterday' : `Expired ${-daysLeft} days ago`;
}
