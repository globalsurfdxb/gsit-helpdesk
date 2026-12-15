/** SLA policies, service plan templates, and which policy sets a company's ticket timers. */
import { randomUUID } from 'node:crypto';
import { formatBusinessHours, targetsFromTerms, type ID, type PlanInput, type ServicePlan, type SlaPolicy, type SlaPolicyData } from '@helpdesk/api';
import { requirePermission, type Ctx } from './access';
import { db, type CompanyRec, type PlanRec, type SlaPolicyRec } from './db';
import { conflict, invalid, notFound } from './errors';
import { rt } from './realtime';

const nowIso = () => new Date().toISOString();
const sameName = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** Fallback when a company has no usable policy (never expected, but timers must always have one) */
const FALLBACK_POLICY = 'sla_standard';

// ---------------------------------------------------------------------------
// Which policy applies
// ---------------------------------------------------------------------------

export const findPolicy = (id: ID | null | undefined) => (id ? db.slaPolicies.find((p) => p.id === id) : undefined);
export const findPlan = (id: ID | null | undefined) => (id ? db.plans.find((p) => p.id === id) : undefined);

/** The policy that sets a company's ticket timers: an override, else the plan's, else the one chosen directly */
export function effectivePolicy(company: CompanyRec | undefined): SlaPolicyRec {
  const plan = findPlan(company?.planId);
  return findPolicy(company?.slaPolicyId) ?? findPolicy(plan?.slaPolicyId) ?? findPolicy(FALLBACK_POLICY) ?? db.slaPolicies[0]!;
}

export const slaSourceOf = (company: CompanyRec): 'plan' | 'override' | 'manual' => (!company.planId ? 'manual' : company.slaPolicyId ? 'override' : 'plan');

export const targetsOf = (policy: SlaPolicyRec) => targetsFromTerms(policy.terms);

// ---------------------------------------------------------------------------
// Serialise
// ---------------------------------------------------------------------------

export function toSlaPolicy(p: SlaPolicyRec): SlaPolicy {
  return {
    ...p,
    businessHours: formatBusinessHours(p.hours),
    targets: targetsOf(p),
    planCount: db.plans.filter((x) => x.slaPolicyId === p.id).length,
    companyCount: db.companies.filter((c) => c.slaPolicyId === p.id).length,
  };
}

export function toPlan(p: PlanRec): ServicePlan {
  return {
    ...p,
    slaPolicyName: findPolicy(p.slaPolicyId)?.name ?? '—',
    companyCount: db.companies.filter((c) => c.planId === p.id).length,
  };
}

// ---------------------------------------------------------------------------
// SLA policies
// ---------------------------------------------------------------------------

export const listSlaPolicies = () => [...db.slaPolicies].sort((a, b) => a.name.localeCompare(b.name)).map(toSlaPolicy);

function checkPolicyName(name: string, id?: ID) {
  if (db.slaPolicies.some((p) => p.id !== id && sameName(p.name, name)))
    throw conflict('A policy with this name exists', {
      name: 'Already in use',
    });
}

const policyFields = (input: SlaPolicyData) => ({
  name: input.name.trim(),
  description: input.description ?? null,
  hours: input.hours,
  terms: input.terms,
});

export function createSlaPolicy(ctx: Ctx, input: SlaPolicyData) {
  requirePermission(ctx, 'admin.service_plans');
  checkPolicyName(input.name);
  const policy: SlaPolicyRec = {
    id: `sla_${randomUUID().slice(0, 8)}`,
    ...policyFields(input),
    updatedAt: nowIso(),
  };
  db.slaPolicies.push(policy);
  rt.toAgents('config:changed', 'plans');
  return toSlaPolicy(policy);
}

/** Changes apply to new tickets; open tickets keep the due times they were given. */
export function updateSlaPolicy(ctx: Ctx, id: ID, input: SlaPolicyData) {
  requirePermission(ctx, 'admin.service_plans');
  const policy = findPolicy(id);
  if (!policy) throw notFound('SLA policy');
  checkPolicyName(input.name, id);
  Object.assign(policy, policyFields(input), { updatedAt: nowIso() });
  rt.toAgents('config:changed', 'plans');
  return toSlaPolicy(policy);
}

export function deleteSlaPolicy(ctx: Ctx, id: ID) {
  requirePermission(ctx, 'admin.service_plans');
  const policy = findPolicy(id);
  if (!policy) throw notFound('SLA policy');
  const plans = db.plans.filter((p) => p.slaPolicyId === id).length;
  const companies = db.companies.filter((c) => c.slaPolicyId === id).length;
  if (plans || companies) {
    const users = [plans && plural(plans, 'plan'), companies && plural(companies, 'company', 'companies')].filter(Boolean).join(' and ');
    throw conflict(`${policy.name} is used by ${users}. Move them to another policy first, then delete it.`);
  }
  if (db.slaPolicies.length === 1) throw conflict('Keep at least one SLA policy.');
  db.slaPolicies.splice(db.slaPolicies.indexOf(policy), 1);
  rt.toAgents('config:changed', 'plans');
}

// ---------------------------------------------------------------------------
// Plans
// ---------------------------------------------------------------------------

/** In display order (the order the cards appear in) */
export const listPlans = () => db.plans.map(toPlan);

function checkPlan(input: PlanInput, id?: ID) {
  if (db.plans.some((p) => p.id !== id && sameName(p.name, input.name))) throw conflict('A plan with this name exists', { name: 'Already in use' });
  if (!findPolicy(input.slaPolicyId)) throw invalid('SLA policy not found', { slaPolicyId: 'Not found' });
}

const planFields = (input: PlanInput) => ({
  name: input.name.trim(),
  tagline: input.tagline ?? null,
  slaPolicyId: input.slaPolicyId,
  archived: input.archived,
  features: input.features,
  coverage: input.coverage,
  costFactors: input.costFactors,
});

export function createPlan(ctx: Ctx, input: PlanInput) {
  requirePermission(ctx, 'admin.service_plans');
  checkPlan(input);
  const plan: PlanRec = {
    id: `plan_${randomUUID().slice(0, 8)}`,
    ...planFields(input),
    updatedAt: nowIso(),
  };
  db.plans.push(plan);
  rt.toAgents('config:changed', 'plans');
  return toPlan(plan);
}

/** Companies on the plan follow its SLA policy, so changing the policy recalculates their open tickets. */
export function updatePlan(ctx: Ctx, id: ID, input: PlanInput, recalculate: (company: CompanyRec, fromPolicy: SlaPolicyRec) => number) {
  requirePermission(ctx, 'admin.service_plans');
  const plan = findPlan(id);
  if (!plan) throw notFound('Plan');
  checkPlan(input, id);
  const before = new Map(db.companies.filter((c) => c.planId === id).map((c) => [c.id, effectivePolicy(c)]));
  Object.assign(plan, planFields(input), { updatedAt: nowIso() });
  for (const c of db.companies) {
    const from = before.get(c.id);
    if (from && from.id !== effectivePolicy(c).id) recalculate(c, from);
  }
  rt.toAgents('config:changed', 'plans');
  return toPlan(plan);
}

export function duplicatePlan(ctx: Ctx, id: ID) {
  requirePermission(ctx, 'admin.service_plans');
  const plan = findPlan(id);
  if (!plan) throw notFound('Plan');
  let name = `${plan.name} (copy)`;
  for (let n = 2; db.plans.some((p) => sameName(p.name, name)); n++) name = `${plan.name} (copy ${n})`;
  const copy: PlanRec = {
    ...structuredClone(plan),
    id: `plan_${randomUUID().slice(0, 8)}`,
    name: name.slice(0, 60),
    archived: false,
    updatedAt: nowIso(),
  };
  db.plans.splice(db.plans.indexOf(plan) + 1, 0, copy);
  rt.toAgents('config:changed', 'plans');
  return toPlan(copy);
}

export function deletePlan(ctx: Ctx, id: ID) {
  requirePermission(ctx, 'admin.service_plans');
  const plan = findPlan(id);
  if (!plan) throw notFound('Plan');
  const companies = db.companies.filter((c) => c.planId === id).length;
  if (companies)
    throw conflict(
      `${plural(companies, 'company', 'companies')} ${companies === 1 ? 'is' : 'are'} on ${plan.name}. Archive it instead, or move them to another plan first.`,
    );
  db.plans.splice(db.plans.indexOf(plan), 1);
  rt.toAgents('config:changed', 'plans');
}

export function reorderPlans(ctx: Ctx, ids: ID[]) {
  requirePermission(ctx, 'admin.service_plans');
  if (ids.length !== db.plans.length || new Set(ids).size !== ids.length || ids.some((id) => !findPlan(id))) {
    throw invalid('Send every plan exactly once');
  }
  db.plans.sort((a, b) => ids.indexOf(a.id) - ids.indexOf(b.id));
  rt.toAgents('config:changed', 'plans');
  return listPlans();
}
