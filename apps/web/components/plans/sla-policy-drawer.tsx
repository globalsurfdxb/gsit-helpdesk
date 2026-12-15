'use client';

import {
  PRIORITY_LABELS,
  queryKeys,
  SLA_PRIORITY_ORDER,
  slaPolicySchema,
  type DurationRange,
  type Priority,
  type SlaPolicy,
  type SlaPolicyInput,
  type SlaPriorityTerms,
} from '@helpdesk/api';
import { Button, Drawer, Field, Input, Textarea, Toggle } from '@helpdesk/ui';
import { FormGrid, FormSection, SaveError } from '@/components/common/bits';
import { mergeErrors, useFormState } from '@/components/common/form-state';
import { api } from '@/lib/api';
import { useApiMutation } from '@/lib/queries';
import { DurationField, DurationRangeField } from './duration-field';

type Terms = Record<Priority, SlaPriorityTerms & { onsite: DurationRange }>;

interface PolicyForm {
  name: string;
  businessHours: string;
  description: string;
  terms: Terms;
  /** Onsite visits per priority; the window is kept while switched off */
  onsite: Record<Priority, boolean>;
}

const HR = 60;
/** Starting point for a new policy, taken from the IT AMC agreement */
const DEFAULT_TERMS: Terms = {
  urgent: {
    impact: 'Total outage – business stopped',
    remote: { minMinutes: 0, maxMinutes: 10 },
    onsite: { minMinutes: HR, maxMinutes: 4 * HR },
    resolutionMinutes: 8 * HR,
    approach: 'Same-day restoration',
  },
  high: {
    impact: 'Total outage',
    remote: { minMinutes: 0, maxMinutes: 10 },
    onsite: { minMinutes: HR, maxMinutes: 4 * HR },
    resolutionMinutes: 8 * HR,
    approach: 'Same-day restoration',
  },
  medium: {
    impact: 'Partial outage',
    remote: { minMinutes: 0, maxMinutes: 10 },
    onsite: { minMinutes: 4 * HR, maxMinutes: 8 * HR },
    resolutionMinutes: 24 * HR,
    approach: 'Same or next business day',
  },
  low: {
    impact: 'Minor issue or single user',
    remote: { minMinutes: 0, maxMinutes: 10 },
    onsite: { minMinutes: 8 * HR, maxMinutes: 36 * HR },
    resolutionMinutes: 72 * HR,
    approach: 'Queue-based resolution',
  },
};

function initialForm(p: SlaPolicy | null): PolicyForm {
  const terms = structuredClone(DEFAULT_TERMS);
  const onsite = { urgent: true, high: true, medium: true, low: true };
  if (p) {
    for (const k of SLA_PRIORITY_ORDER) {
      terms[k] = {
        ...p.terms[k],
        onsite: p.terms[k].onsite ?? DEFAULT_TERMS[k].onsite,
      };
      onsite[k] = p.terms[k].onsite !== null;
    }
  }
  return {
    name: p?.name ?? '',
    businessHours: p?.businessHours ?? '24/7',
    description: p?.description ?? '',
    terms,
    onsite,
  };
}

/** Create or edit an SLA policy. Mount it only while open so the form resets. */
export function SlaPolicyDrawer({ policy, onClose }: { policy: SlaPolicy | null; onClose: () => void }) {
  const form = useFormState<PolicyForm>(initialForm(policy));
  const { values: v, set } = form;
  const save = useApiMutation((input: SlaPolicyInput) => (policy ? api.slaPolicies.update(policy.id, input) : api.slaPolicies.create(input)), {
    invalidate: [queryKeys.slaPolicies, queryKeys.plans, queryKeys.companies.all],
    success: (p) => (policy ? `${p.name} updated` : `${p.name} created`),
    toastErrors: false,
    onSuccess: onClose,
  });
  const errors = mergeErrors(form.errors, save.error);

  const setTerm = <K extends keyof SlaPriorityTerms>(p: Priority, key: K, value: Terms[Priority][K]) =>
    set('terms', { ...v.terms, [p]: { ...v.terms[p], [key]: value } });
  const err = (p: Priority, path: string) => errors[`terms.${p}.${path}`];

  const onSubmit = () => {
    const input: SlaPolicyInput = {
      name: v.name,
      businessHours: v.businessHours,
      description: v.description,
      terms: Object.fromEntries(
        SLA_PRIORITY_ORDER.map((p) => [p, { ...v.terms[p], onsite: v.onsite[p] ? v.terms[p].onsite : null }]),
      ) as SlaPolicyInput['terms'],
    };
    const data = form.validate(slaPolicySchema, input);
    if (data) save.mutate(data);
  };

  return (
    <Drawer
      open
      onClose={onClose}
      busy={save.isPending}
      size="lg"
      title={policy ? `Edit ${policy.name}` : 'New SLA policy'}
      description="Response and resolution promised to clients for each priority. The remote response sets the first-response timer."
      onSubmit={onSubmit}
      footer={
        <>
          <Button onClick={onClose} disabled={save.isPending}>
            Cancel
          </Button>
          <Button type="submit" variant="primary" loading={save.isPending}>
            {policy ? 'Save changes' : 'Create policy'}
          </Button>
        </>
      }
    >
      <SaveError error={save.error} />
      <FormSection title="Policy">
        <FormGrid>
          <Field label="Name" required error={errors.name}>
            <Input value={v.name} onChange={(e) => set('name', e.target.value)} placeholder="e.g. IT AMC Standard" />
          </Field>
          <Field label="Business hours" required error={errors.businessHours}>
            <Input value={v.businessHours} onChange={(e) => set('businessHours', e.target.value)} placeholder="e.g. Mon–Fri, 09:00–18:00" />
          </Field>
        </FormGrid>
        <Field label="Description" error={errors.description}>
          <Textarea value={v.description} onChange={(e) => set('description', e.target.value)} rows={2} placeholder="Shown with the agreement" />
        </Field>
        {policy && <p className="text-[12px] text-muted">Changes apply to new tickets. Open tickets keep the due times they were given.</p>}
      </FormSection>

      {SLA_PRIORITY_ORDER.map((p) => (
        <FormSection key={p} title={`${PRIORITY_LABELS[p]} priority`}>
          <FormGrid>
            <Field label="Impact" required error={err(p, 'impact')}>
              <Input value={v.terms[p].impact} onChange={(e) => setTerm(p, 'impact', e.target.value)} placeholder="e.g. Partial outage" />
            </Field>
            <Field label="Resolution approach" required error={err(p, 'approach')}>
              <Input value={v.terms[p].approach} onChange={(e) => setTerm(p, 'approach', e.target.value)} placeholder="e.g. Same-day restoration" />
            </Field>
          </FormGrid>
          <div className="grid gap-4 sm:grid-cols-2">
            <DurationRangeField
              label="Remote response"
              value={v.terms[p].remote}
              onChange={(r) => setTerm(p, 'remote', r)}
              errors={{
                minMinutes: err(p, 'remote.minMinutes'),
                maxMinutes: err(p, 'remote.maxMinutes'),
              }}
              hint="The upper limit is the first-response target."
            />
            <DurationField
              label="Resolution target"
              required
              value={v.terms[p].resolutionMinutes}
              onChange={(m) => setTerm(p, 'resolutionMinutes', m)}
              error={err(p, 'resolutionMinutes')}
            />
          </div>
          <Toggle
            checked={v.onsite[p]}
            onChange={(on) => set('onsite', { ...v.onsite, [p]: on })}
            label="Onsite visits"
            description="Include an onsite response window for this priority."
          />
          {v.onsite[p] && (
            <DurationRangeField
              label="Onsite response"
              value={v.terms[p].onsite}
              onChange={(r) => setTerm(p, 'onsite', r)}
              errors={{
                minMinutes: err(p, 'onsite.minMinutes'),
                maxMinutes: err(p, 'onsite.maxMinutes'),
              }}
            />
          )}
        </FormSection>
      ))}
    </Drawer>
  );
}
