/**
 * SLA policies and service plan templates (e.g. "Business 360 AMC").
 * A company is on a plan; the plan links an SLA policy, which sets the ticket timers.
 */
import { z } from 'zod';
import { businessHoursSchema, type BusinessHours } from './business-hours';
import { PRIORITIES, type ID, type ISODate, type Priority, type SlaTarget } from './types';

// ---------------------------------------------------------------------------
// SLA policies
// ---------------------------------------------------------------------------

/** A response window, e.g. 0–10 min or 1–4 hr. Stored in minutes. */
export interface DurationRange {
  minMinutes: number;
  maxMinutes: number;
}

/** What the client is promised for one priority */
export interface SlaPriorityTerms {
  /** e.g. "Total outage" */
  impact: string;
  /** Remote response window; its upper bound is the first-response target */
  remote: DurationRange;
  /** Onsite response window, or null when onsite visits are not part of the policy */
  onsite: DurationRange | null;
  /** Resolution target used by the SLA timer */
  resolutionMinutes: number;
  /** e.g. "Same-day restoration" */
  approach: string;
}

export interface SlaPolicy {
  id: ID;
  name: string;
  description: string | null;
  /** When the clocks run; counted in each client company's time zone */
  hours: BusinessHours;
  /** e.g. "Mon–Fri, 09:00–18:00" or "24/7", from `hours` */
  businessHours: string;
  terms: Record<Priority, SlaPriorityTerms>;
  /** Timer targets derived from the terms */
  targets: Record<Priority, SlaTarget>;
  /** Plans that link this policy */
  planCount: number;
  /** Companies using it directly (no plan, or an override) */
  companyCount: number;
  updatedAt: ISODate;
}

/** Priorities from most to least urgent, the order agreements list them in */
export const SLA_PRIORITY_ORDER: Priority[] = ['urgent', 'high', 'medium', 'low'];

/** Timer targets from terms: first response = end of the remote window */
export const targetsFromTerms = (terms: Record<Priority, SlaPriorityTerms>): Record<Priority, SlaTarget> =>
  Object.fromEntries(
    PRIORITIES.map((p) => [
      p,
      {
        firstResponseMinutes: terms[p].remote.maxMinutes,
        resolutionMinutes: terms[p].resolutionMinutes,
      },
    ]),
  ) as Record<Priority, SlaTarget>;

// ---------------------------------------------------------------------------
// Plans
// ---------------------------------------------------------------------------

export const COVERAGE_AREAS = ['it', 'cloud', 'cybersecurity', 'av', 'elv', 'sira'] as const;
export type CoverageArea = (typeof COVERAGE_AREAS)[number];
export const COVERAGE_LABELS: Record<CoverageArea, string> = {
  it: 'IT',
  cloud: 'Cloud',
  cybersecurity: 'Cybersecurity',
  av: 'AV',
  elv: 'ELV',
  sira: 'SIRA',
};

export interface PlanFeature {
  label: string;
  value: string;
}

export interface ServicePlan {
  id: ID;
  name: string;
  /** e.g. "Best for small offices" */
  tagline: string | null;
  slaPolicyId: ID;
  slaPolicyName: string;
  /** Archived plans cannot be given to more companies */
  archived: boolean;
  features: PlanFeature[];
  coverage: CoverageArea[];
  /** "Why your final cost is scoped" */
  costFactors: string[];
  companyCount: number;
  updatedAt: ISODate;
}

/** One change of a company's plan, newest first on the company */
export interface PlanChange {
  at: ISODate;
  byName: string;
  fromName: string | null;
  toName: string | null;
}

export const PLAN_LIMITS = { features: 20, costFactors: 10 } as const;

// ---------------------------------------------------------------------------
// Formatting
// ---------------------------------------------------------------------------

export const DURATION_UNITS = [
  { key: 'min', label: 'minutes', minutes: 1 },
  { key: 'hr', label: 'hours', minutes: 60 },
  { key: 'day', label: 'days', minutes: 1440 },
] as const;
export type DurationUnit = (typeof DURATION_UNITS)[number]['key'];

const unitOf = (m: number): DurationUnit => (m >= 1440 && m % 1440 === 0 ? 'day' : m >= 60 && m % 30 === 0 ? 'hr' : 'min');
const amount = (m: number, unit: DurationUnit) => {
  const n = m / DURATION_UNITS.find((u) => u.key === unit)!.minutes;
  return Number.isInteger(n) ? String(n) : n.toFixed(1);
};
const suffix = (unit: DurationUnit, n: string) => (unit === 'day' ? (n === '1' ? 'day' : 'days') : unit);

/** "10 min", "4 hr", "1.5 hr", "3 days" */
export function formatMinutes(m: number): string {
  const unit = unitOf(m);
  const n = amount(m, unit);
  return `${n} ${suffix(unit, n)}`;
}

/** "0–10 min", "1–4 hr", "8–36 hr", "30 min – 2 hr" */
export function formatRange(r: DurationRange): string {
  if (r.minMinutes === r.maxMinutes) return formatMinutes(r.maxMinutes);
  const unit = unitOf(r.maxMinutes);
  // The lower bound reads in the upper bound's unit when it converts cleanly (0 always does)
  const lower = amount(r.minMinutes, unit);
  if (r.minMinutes === 0 || unitOf(r.minMinutes) === unit || (unit === 'hr' && r.minMinutes % 30 === 0)) {
    return `${lower}–${amount(r.maxMinutes, unit)} ${suffix(unit, amount(r.maxMinutes, unit))}`;
  }
  return `${formatMinutes(r.minMinutes)} – ${formatMinutes(r.maxMinutes)}`;
}

/** Splits minutes into the largest unit that divides them, for editing */
export function splitMinutes(m: number): { value: number; unit: DurationUnit } {
  const unit: DurationUnit = m >= 1440 && m % 1440 === 0 ? 'day' : m >= 60 && m % 60 === 0 ? 'hr' : 'min';
  return {
    value: m / DURATION_UNITS.find((u) => u.key === unit)!.minutes,
    unit,
  };
}

export const toMinutes = (value: number, unit: DurationUnit) => Math.round(value * DURATION_UNITS.find((u) => u.key === unit)!.minutes);

// ---------------------------------------------------------------------------
// Schemas
// ---------------------------------------------------------------------------

const MAX_MINUTES = 60 * 24 * 90;

const requiredText = (label: string, max: number) =>
  z
    .string({ error: `${label} is required` })
    .trim()
    .min(1, { error: `${label} is required` })
    .max(max, { error: `${label} must be ${max} characters or fewer` });

const minutes = (label: string, min: number) =>
  z
    .number({ error: `${label} is required` })
    .int({ error: `${label} must be whole minutes` })
    .min(min, {
      error: min ? `${label} must be at least ${min} minute` : `${label} cannot be negative`,
    })
    .max(MAX_MINUTES, { error: `${label} must be 90 days or less` });

const rangeSchema = z.object({ minMinutes: minutes('From', 0), maxMinutes: minutes('To', 1) }).refine((r) => r.minMinutes <= r.maxMinutes, {
  error: '“From” must not be after “To”',
  path: ['maxMinutes'],
});

export const slaTermsSchema = z
  .object({
    impact: requiredText('Impact', 80),
    remote: rangeSchema,
    onsite: rangeSchema.nullable(),
    resolutionMinutes: minutes('Resolution', 1),
    approach: requiredText('Resolution approach', 120),
  })
  .refine((t) => t.resolutionMinutes >= t.remote.maxMinutes, {
    error: 'Resolution cannot be sooner than the remote response',
    path: ['resolutionMinutes'],
  });

export const slaPolicySchema = z.object({
  name: requiredText('Name', 60),
  description: z
    .string()
    .trim()
    .max(300)
    .transform((v) => v || null)
    .nullable()
    .optional(),
  hours: businessHoursSchema,
  terms: z.object({
    urgent: slaTermsSchema,
    high: slaTermsSchema,
    medium: slaTermsSchema,
    low: slaTermsSchema,
  }),
});
export type SlaPolicyInput = z.input<typeof slaPolicySchema>;
export type SlaPolicyData = z.output<typeof slaPolicySchema>;

export const planSchema = z.object({
  name: requiredText('Name', 60),
  tagline: z
    .string()
    .trim()
    .max(120)
    .transform((v) => v || null)
    .nullable()
    .optional(),
  slaPolicyId: z.string({ error: 'Choose an SLA policy' }).min(1, { error: 'Choose an SLA policy' }),
  archived: z.boolean(),
  features: z
    .array(
      z.object({
        label: requiredText('Feature', 60),
        value: requiredText('Value', 80),
      }),
    )
    .min(1, { error: 'Add at least one feature' })
    .max(PLAN_LIMITS.features, {
      error: `Up to ${PLAN_LIMITS.features} features`,
    }),
  coverage: z
    .array(z.enum(COVERAGE_AREAS))
    .max(COVERAGE_AREAS.length)
    .transform((a) => COVERAGE_AREAS.filter((c) => a.includes(c))),
  costFactors: z.array(requiredText('Cost factor', 120)).max(PLAN_LIMITS.costFactors, {
    error: `Up to ${PLAN_LIMITS.costFactors} factors`,
  }),
});
export type PlanInput = z.input<typeof planSchema>;

export const planOrderSchema = z.object({
  ids: z.array(z.string().min(1)).min(1),
});
