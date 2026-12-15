'use client';

import {
  companySchema,
  dateInZone,
  formatPlanDate,
  queryKeys,
  TIME_ZONES,
  timeZoneForCountry,
  timeZoneLabel,
  type Company,
  type CompanyInput,
  type ID,
} from '@helpdesk/api';
import { Alert, Button, cn, ConfirmDialog, Drawer, Dropdown, Field, Input, Meter, MultiCombobox, Textarea, Toggle } from '@helpdesk/ui';
import { BadgeCheck, Building2, MapPin, NotebookPen, Star, Timer, UsersRound } from 'lucide-react';
import { useState } from 'react';
import { FormGrid, FormPanel, SaveError } from '@/components/common/bits';
import { mergeErrors, useFormState } from '@/components/common/form-state';
import { PlanPicker } from '@/components/plans/plan-picker';
import { api } from '@/lib/api';
import { useApiMutation, usePlans, useSlaPolicies } from '@/lib/queries';
import { useNow } from '@/lib/use-now';

export interface CompanyForm {
  name: string;
  domains: string[];
  phone: string;
  website: string;
  line1: string;
  line2: string;
  city: string;
  state: string;
  country: string;
  postalCode: string;
  /** SLA clocks count business hours in this zone */
  timeZone: string;
  vip: boolean;
  planId: ID | null;
  planNotes: string;
  /** Plan term, YYYY-MM-DD or empty */
  planStartsOn: string;
  planExpiresOn: string;
  /** With a plan: use slaPolicyId instead of the plan's policy */
  overrideSla: boolean;
  slaPolicyId: string;
  notes: string;
  /** Whole number as typed, or empty for no agreed number */
  supportedUsers: string;
  enforceSupportedUsers: boolean;
}

function initialForm(c: Company | null, defaultSla: string, seed: Partial<CompanyForm> = {}): CompanyForm {
  const country = seed.country ?? c?.address.country ?? 'United Arab Emirates';
  return {
    name: c?.name ?? '',
    domains: c?.domains ?? [],
    phone: c?.phone ?? '',
    website: c?.website ?? '',
    line1: c?.address.line1 ?? '',
    line2: c?.address.line2 ?? '',
    city: c?.address.city ?? '',
    state: c?.address.state ?? '',
    country: c?.address.country ?? 'United Arab Emirates',
    postalCode: c?.address.postalCode ?? '',
    timeZone: c?.timeZone ?? timeZoneForCountry(country),
    vip: c?.vip ?? false,
    planId: c?.planId ?? null,
    planNotes: c?.planNotes ?? '',
    planStartsOn: c?.planStartsOn ?? '',
    planExpiresOn: c?.planExpiresOn ?? '',
    overrideSla: c?.slaSource === 'override',
    slaPolicyId: c?.slaPolicyId ?? c?.effectiveSlaPolicyId ?? defaultSla,
    notes: c?.notes ?? '',
    supportedUsers: c?.supportedUsers ? String(c.supportedUsers) : '',
    enforceSupportedUsers: c?.enforceSupportedUsers ?? false,
    ...seed,
  };
}

const DOMAIN = /^[a-z0-9.-]+\.[a-z]{2,}$/;

/**
 * Company form state and the plan / SLA rules behind it. Shared by the company drawer and the onboarding
 * review, so both create companies the same way.
 */
export function useCompanyForm(company: Company | null, seed?: Partial<CompanyForm>) {
  const plansQuery = usePlans();
  const policiesQuery = useSlaPolicies();
  const plans = plansQuery.data ?? [];
  const policies = policiesQuery.data ?? [];
  const defaultSla = policies.find((p) => p.id === 'sla_standard')?.id ?? policies[0]?.id ?? '';
  const form = useFormState<CompanyForm>(initialForm(company, defaultSla, seed));
  const v = form.values;
  // The policies may arrive after the form opened
  const slaPolicyId = v.slaPolicyId || defaultSla;
  const plan = plans.find((p) => p.id === v.planId) ?? null;
  const usesOwnPolicy = !v.planId || v.overrideSla;
  const effectiveId = usesOwnPolicy ? slaPolicyId : plan?.slaPolicyId;
  const effective = policies.find((p) => p.id === effectiveId);
  // Open tickets get new due times when the policy or the time zone their clocks follow changes
  const policyChanges = Boolean(company && effectiveId && effectiveId !== company.effectiveSlaPolicyId);
  const zoneChanges = Boolean(company && v.timeZone !== company.timeZone);
  const slaChanges = Boolean(company && (policyChanges || zoneChanges) && company.openTicketCount > 0);

  const toInput = (): CompanyInput => ({
    name: v.name,
    domains: v.domains,
    phone: v.phone,
    website: v.website,
    address: {
      line1: v.line1,
      line2: v.line2,
      city: v.city,
      state: v.state,
      country: v.country,
      postalCode: v.postalCode,
    },
    timeZone: v.timeZone,
    vip: v.vip,
    planId: v.planId,
    planNotes: v.planId ? v.planNotes : null,
    planStartsOn: v.planId ? v.planStartsOn : null,
    planExpiresOn: v.planId ? v.planExpiresOn : null,
    slaPolicyId: usesOwnPolicy ? slaPolicyId || null : null,
    notes: v.notes,
    supportedUsers: v.supportedUsers.trim(),
    enforceSupportedUsers: v.supportedUsers.trim() ? v.enforceSupportedUsers : false,
  });

  return {
    company,
    form,
    plans,
    policies,
    plansQuery,
    policiesQuery,
    slaPolicyId,
    plan,
    usesOwnPolicy,
    effective,
    policyChanges,
    zoneChanges,
    slaChanges,
    toInput,
  };
}

export type CompanyFormModel = ReturnType<typeof useCompanyForm>;

/** Supported users and what happens beyond it, with the current count when editing. */
function SupportedUsersPanel({ model, errors }: { model: CompanyFormModel; errors: Record<string, string> }) {
  const { company, form } = model;
  const { values: v, set } = form;
  const typed = v.supportedUsers.trim();
  const limit = /^\d+$/.test(typed) && Number(typed) > 0 ? Number(typed) : null;
  const count = company?.contactCount ?? 0;
  const over = limit !== null && count > limit;
  return (
    <FormPanel icon={<UsersRound />} title="Users" description="How many people at this company we support. Every contact counts as one user.">
      <Field label="Supported users" hint={limit === null ? 'Leave empty if no number was agreed.' : undefined} error={errors.supportedUsers}>
        <Input
          inputMode="numeric"
          value={v.supportedUsers}
          onChange={(e) => set('supportedUsers', e.target.value.replace(/[^\d]/g, '').slice(0, 6))}
          placeholder="e.g. 30"
          className="max-w-40"
        />
      </Field>
      {company && limit !== null && (
        <div className="space-y-1.5">
          <p className="flex items-baseline justify-between gap-3 text-[12.5px]">
            <span className="text-ink-2">Contacts now</span>
            <span className={cn('font-semibold tabular-nums', over ? 'text-danger-700' : 'text-heading')}>
              {count} of {limit}
            </span>
          </p>
          <Meter value={count} max={limit} label={`${count} of ${limit} supported users`} />
        </div>
      )}
      {limit !== null && (
        <Toggle
          checked={v.enforceSupportedUsers}
          onChange={(on) => set('enforceSupportedUsers', on)}
          label="Don’t allow contacts beyond this number"
          description={
            v.enforceSupportedUsers
              ? 'New contacts, and approvals that add contacts, are refused once the number is reached.'
              : 'Contacts beyond the number can still be added, after a warning.'
          }
        />
      )}
      {over && (
        <Alert tone="warning">
          {company!.name} already has {count} contacts, more than {limit}. Existing contacts stay;
          {v.enforceSupportedUsers ? ' no new ones can be added until some are removed or the number is raised.' : ' new ones will show a warning.'}
        </Alert>
      )}
    </FormPanel>
  );
}

/**
 * The company form, in panels: details, address, users, plan, service level, priority and internal notes.
 * `errors` uses the form's own keys (name, domains, address.city…).
 */
export function CompanyFields({
  model,
  errors,
  notesHint = 'Visible to agents only.',
  termsNote,
}: {
  model: CompanyFormModel;
  errors: Record<string, string>;
  notesHint?: string;
  /** Shown above the terms panels, e.g. that the client never sees them */
  termsNote?: string;
}) {
  const { company, form, plans, policies, plansQuery, policiesQuery, slaPolicyId, plan, usesOwnPolicy, effective, slaChanges } = model;
  const { values: v, set } = form;
  const now = useNow();

  const text = (
    key: keyof CompanyForm,
    label: string,
    props: {
      required?: boolean;
      placeholder?: string;
      type?: string;
      inputMode?: 'url';
      error?: string;
      hint?: string;
    } = {},
  ) => (
    <Field label={label} required={props.required} error={props.error ?? errors[key]} hint={props.hint}>
      <Input
        type={props.type}
        inputMode={props.inputMode}
        value={v[key] as string}
        placeholder={props.placeholder}
        onChange={(e) => set(key, e.target.value)}
      />
    </Field>
  );
  // The plan runs through the expiry day in the company's time zone
  const today = dateInZone(now, v.timeZone);
  const expired = Boolean(v.planId && v.planExpiresOn && v.planExpiresOn < today);

  return (
    <div className="space-y-4">
      <FormPanel icon={<Building2 />} title="Company" description="Name, email domains and how to reach them.">
        {text('name', 'Company name', { required: true })}
        <Field label="Email domains" hint="Emails from these domains are linked to this company. Press Enter or comma to add." error={errors.domains}>
          <MultiCombobox
            options={[]}
            values={v.domains}
            onChange={(d) => set('domains', d)}
            creatable
            normaliseCreated={(t) => {
              const d = t.trim().toLowerCase().replace(/^@/, '');
              return DOMAIN.test(d) ? d : null;
            }}
            placeholder="example.com"
          />
        </Field>
        <FormGrid>
          {text('phone', 'Phone', {
            placeholder: '+971 4 123 4567',
            type: 'tel',
          })}
          {/* "example.com" is enough: https:// is added on save */}
          {text('website', 'Website', {
            placeholder: 'example.com',
            inputMode: 'url',
          })}
        </FormGrid>
      </FormPanel>

      <FormPanel icon={<MapPin />} title="Address" description="Where engineers go for onsite visits.">
        {text('line1', 'Address line 1', { error: errors['address.line1'] })}
        {text('line2', 'Address line 2', { error: errors['address.line2'] })}
        <FormGrid>
          {text('city', 'City', { error: errors['address.city'] })}
          {text('state', 'State / emirate', {
            error: errors['address.state'],
          })}
          <Field label="Country" error={errors['address.country']}>
            <Input
              value={v.country}
              onChange={(e) => {
                // A new company's time zone follows its country until someone picks one
                if (!company && v.timeZone === timeZoneForCountry(v.country)) set('timeZone', timeZoneForCountry(e.target.value));
                set('country', e.target.value);
              }}
            />
          </Field>
          {text('postalCode', 'Postal code', {
            error: errors['address.postalCode'],
          })}
        </FormGrid>
      </FormPanel>

      {termsNote && <p className="px-1 text-[12.5px] text-muted">{termsNote}</p>}

      <SupportedUsersPanel model={model} errors={errors} />

      <FormPanel icon={<BadgeCheck />} title="Plan" description="The service plan and its term.">
        <Field label="Plan" error={errors.planId} hint={plansQuery.isError ? 'Plans could not be loaded.' : undefined}>
          <PlanPicker plans={plans} value={v.planId} onChange={(id) => set('planId', id)} />
        </Field>
        {v.planId && (
          <Field label="Plan notes" hint="Anything agreed beyond the template, e.g. extra sites." error={errors.planNotes}>
            <Input value={v.planNotes} onChange={(e) => set('planNotes', e.target.value)} placeholder="e.g. Includes 2 extra sites" />
          </Field>
        )}
        {v.planId && (
          <FormGrid>
            {text('planStartsOn', 'Start date', { type: 'date' })}
            {text('planExpiresOn', 'Expiry date', {
              type: 'date',
              hint: expired ? undefined : 'Leave empty for no end date. The plan runs through this day.',
            })}
          </FormGrid>
        )}
        {expired && (
          <Alert tone="danger">
            The plan expired on {formatPlanDate(v.planExpiresOn)}. Until the expiry date is moved forward, no new tickets can be raised for this company or its
            contacts.
          </Alert>
        )}
      </FormPanel>

      <FormPanel icon={<Timer />} title="Service level" description="Which SLA policy sets ticket due times, and the hours it counts.">
        {v.planId && (
          <Toggle
            checked={v.overrideSla}
            onChange={(on) => set('overrideSla', on)}
            label="Override the plan’s SLA policy"
            description={plan ? `${plan.name} uses ${plan.slaPolicyName}.` : undefined}
          />
        )}
        {usesOwnPolicy && (
          <Field label="SLA policy" required error={errors.slaPolicyId}>
            <Dropdown
              options={policies.map((p) => ({
                value: p.id,
                label: p.name,
                description: p.businessHours,
              }))}
              value={slaPolicyId || null}
              onChange={(id) => id && set('slaPolicyId', id)}
              placeholder={policiesQuery.isPending ? 'Loading…' : 'Choose a policy'}
            />
          </Field>
        )}
        <Field label="Time zone" hint="SLA clocks count the policy’s business hours in this time zone." error={errors.timeZone}>
          <Dropdown
            options={TIME_ZONES.map((z) => ({ value: z.id, label: z.city, description: z.region }))}
            value={v.timeZone}
            onChange={(id) => id && set('timeZone', id)}
            searchable
          />
        </Field>
        {effective && (
          <p className="rounded-md bg-subtle px-3.5 py-2.5 text-[12.5px] text-ink-2">
            Tickets follow <span className="font-semibold text-heading">{effective.name}</span> (
            {effective.hours.alwaysOpen ? '24/7' : `${effective.businessHours}, ${timeZoneLabel(v.timeZone)}`})
            {v.planId && !v.overrideSla ? ', from the plan.' : v.planId ? ', overriding the plan.' : '.'}
            {slaChanges && ` Due times of ${company!.openTicketCount} open ${company!.openTicketCount === 1 ? 'ticket' : 'tickets'} will be recalculated.`}
          </p>
        )}
      </FormPanel>

      <FormPanel icon={<Star />} title="Priority">
        <Toggle
          checked={v.vip}
          onChange={(on) => set('vip', on)}
          label="VIP company"
          description="Tickets from this company and all its contacts are flagged VIP."
        />
      </FormPanel>

      <FormPanel icon={<NotebookPen />} title="Internal notes" description={notesHint}>
        <Field label="Notes" error={errors.notes}>
          <Textarea value={v.notes} onChange={(e) => set('notes', e.target.value)} rows={3} />
        </Field>
      </FormPanel>
    </div>
  );
}

/** Create or edit a company. Mount it only while open so the form resets. */
export function CompanyDrawer({ company, onClose, onSaved }: { company: Company | null; onClose: () => void; onSaved?: (c: Company) => void }) {
  const model = useCompanyForm(company);
  const { form, effective, policyChanges, slaChanges } = model;
  const zone = timeZoneLabel(form.values.timeZone);
  const [confirming, setConfirming] = useState<CompanyInput | null>(null);

  const save = useApiMutation((input: CompanyInput) => (company ? api.companies.update(company.id, input) : api.companies.create(input)), {
    invalidate: [queryKeys.companies.all, queryKeys.contacts.all, queryKeys.plans, queryKeys.slaPolicies, ...(slaChanges ? [queryKeys.tickets.all] : [])],
    success: (c) =>
      company
        ? `${c.name} updated${c.recalculatedTickets ? ` · SLA due times updated on ${c.recalculatedTickets} open ${c.recalculatedTickets === 1 ? 'ticket' : 'tickets'}` : ''}`
        : `${c.name} added`,
    toastErrors: false,
    onSuccess: (c) => {
      setConfirming(null);
      onSaved?.(c);
      onClose();
    },
  });
  const errors = mergeErrors(form.errors, save.error);

  const onSubmit = () => {
    const data = form.validate(companySchema, model.toInput());
    if (!data) return;
    if (slaChanges) setConfirming(data);
    else save.mutate(data);
  };

  return (
    <>
      <Drawer
        open
        onClose={onClose}
        busy={save.isPending}
        size="lg"
        title={company ? `Edit ${company.name}` : 'New company'}
        description="Client organisation, its email domains and support terms."
        onSubmit={onSubmit}
        footer={
          <>
            <Button onClick={onClose} disabled={save.isPending}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" loading={save.isPending}>
              {company ? 'Save changes' : 'Add company'}
            </Button>
          </>
        }
      >
        <SaveError error={save.error} />
        <CompanyFields model={model} errors={errors} />
      </Drawer>
      <ConfirmDialog
        open={confirming !== null}
        tone="primary"
        title={policyChanges ? `Change the SLA policy to ${effective?.name ?? 'the new policy'}?` : `Count SLA clocks in ${zone}?`}
        description={`${company?.name ?? 'This company'} has ${company?.openTicketCount ?? 0} open ${company?.openTicketCount === 1 ? 'ticket' : 'tickets'}. Their due times will be recalculated from ${effective?.name ?? 'the new policy'} in ${zone}, counted from when each ticket was raised. Targets already met don’t change.`}
        confirmLabel="Save and recalculate"
        busy={save.isPending}
        onConfirm={() => confirming && save.mutate(confirming, { onError: () => setConfirming(null) })}
        onCancel={() => setConfirming(null)}
      />
    </>
  );
}
