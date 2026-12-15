'use client';

import { COVERAGE_AREAS, COVERAGE_LABELS, PLAN_LIMITS, planSchema, queryKeys, type CoverageArea, type PlanInput, type ServicePlan } from '@helpdesk/api';
import { Button, Checkbox, Drawer, Dropdown, Field, IconButton, Input, Toggle } from '@helpdesk/ui';
import { ArrowDown, ArrowUp, Plus, X } from 'lucide-react';
import { FormGrid, FormSection, SaveError } from '@/components/common/bits';
import { mergeErrors, useFormState } from '@/components/common/form-state';
import { api } from '@/lib/api';
import { useApiMutation, useSlaPolicies } from '@/lib/queries';

interface Row {
  key: number;
  label: string;
  value: string;
}

interface PlanForm {
  name: string;
  tagline: string;
  slaPolicyId: string;
  archived: boolean;
  features: Row[];
  coverage: CoverageArea[];
  costFactors: { key: number; text: string }[];
}

let rowKey = 0;
const nextKey = () => ++rowKey;

const NEW_FEATURES = ['Remote support', 'Onsite support', 'Preventive maintenance', 'Monitoring', 'Technical lead', 'Reports'];
const NEW_FACTORS = ['Number of users and devices', 'Number of sites and locations', 'Onsite visit frequency', 'Coverage areas included'];

function initialForm(p: ServicePlan | null): PlanForm {
  return {
    name: p?.name ?? '',
    tagline: p?.tagline ?? '',
    slaPolicyId: p?.slaPolicyId ?? '',
    archived: p?.archived ?? false,
    features: (p?.features ?? NEW_FEATURES.map((label) => ({ label, value: '' }))).map((f) => ({ key: nextKey(), ...f })),
    coverage: p?.coverage ?? [...COVERAGE_AREAS],
    costFactors: (p?.costFactors ?? NEW_FACTORS).map((text) => ({
      key: nextKey(),
      text,
    })),
  };
}

function move<T>(list: T[], from: number, to: number) {
  const next = [...list];
  const [item] = next.splice(from, 1);
  next.splice(to, 0, item!);
  return next;
}

/** Create or edit a plan template. Mount it only while open so the form resets. */
export function PlanDrawer({ plan, onClose }: { plan: ServicePlan | null; onClose: () => void }) {
  const policies = useSlaPolicies();
  const form = useFormState<PlanForm>(initialForm(plan));
  const { values: v, set } = form;
  const save = useApiMutation((input: PlanInput) => (plan ? api.plans.update(plan.id, input) : api.plans.create(input)), {
    invalidate: [queryKeys.plans, queryKeys.slaPolicies, queryKeys.companies.all],
    success: (p) => (plan ? `${p.name} updated` : `${p.name} created`),
    toastErrors: false,
    onSuccess: onClose,
  });
  const errors = mergeErrors(form.errors, save.error);
  const policyChanged = plan && plan.companyCount > 0 && v.slaPolicyId !== plan.slaPolicyId;

  const onSubmit = () => {
    const input: PlanInput = {
      name: v.name,
      tagline: v.tagline,
      slaPolicyId: v.slaPolicyId,
      archived: v.archived,
      features: v.features.map(({ label, value }) => ({ label, value })),
      coverage: v.coverage,
      costFactors: v.costFactors.map((f) => f.text),
    };
    const data = form.validate(planSchema, input);
    if (data) save.mutate(data);
  };

  const setFeature = (i: number, patch: Partial<Row>) =>
    set(
      'features',
      v.features.map((f, j) => (j === i ? { ...f, ...patch } : f)),
    );

  return (
    <Drawer
      open
      onClose={onClose}
      busy={save.isPending}
      size="lg"
      title={plan ? `Edit ${plan.name}` : 'New plan'}
      description="A plan template agents can give to client companies. Its SLA policy sets the ticket timers."
      onSubmit={onSubmit}
      footer={
        <>
          <Button onClick={onClose} disabled={save.isPending}>
            Cancel
          </Button>
          <Button type="submit" variant="primary" loading={save.isPending}>
            {plan ? 'Save changes' : 'Create plan'}
          </Button>
        </>
      }
    >
      <SaveError error={save.error} />
      <FormSection title="Plan">
        <FormGrid>
          <Field label="Name" required error={errors.name}>
            <Input value={v.name} onChange={(e) => set('name', e.target.value)} placeholder="e.g. Business 360 AMC" />
          </Field>
          <Field label="Tagline" error={errors.tagline}>
            <Input value={v.tagline} onChange={(e) => set('tagline', e.target.value)} placeholder="e.g. Best for growing businesses" />
          </Field>
        </FormGrid>
        <Field
          label="SLA policy"
          required
          error={errors.slaPolicyId}
          hint={
            policyChanged
              ? `The ${plan.companyCount} companies on this plan will move to the new policy, and their open tickets get new due times.`
              : 'Sets response and resolution targets for companies on this plan.'
          }
        >
          <Dropdown
            options={(policies.data ?? []).map((p) => ({
              value: p.id,
              label: p.name,
              description: p.businessHours,
            }))}
            value={v.slaPolicyId || null}
            onChange={(id) => id && set('slaPolicyId', id)}
            placeholder={policies.isPending ? 'Loading…' : 'Choose a policy'}
          />
        </Field>
        {plan && (
          <Toggle
            checked={v.archived}
            onChange={(on) => set('archived', on)}
            label="Archived"
            description="Archived plans cannot be given to more companies. Companies already on it keep it."
          />
        )}
      </FormSection>

      <FormSection title="Features" description="What the client gets, e.g. Remote support: 24×7.">
        <ol className="space-y-2">
          {v.features.map((f, i) => (
            <li key={f.key} className="flex items-start gap-2">
              <div className="grid min-w-0 flex-1 gap-2 sm:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)]">
                <Field label={`Feature ${i + 1}`} hideLabel error={errors[`features.${i}.label`]}>
                  <Input value={f.label} onChange={(e) => setFeature(i, { label: e.target.value })} placeholder="Feature, e.g. Monitoring" />
                </Field>
                <Field label={`Feature ${i + 1} value`} hideLabel error={errors[`features.${i}.value`]}>
                  <Input value={f.value} onChange={(e) => setFeature(i, { value: e.target.value })} placeholder="Value, e.g. Proactive" />
                </Field>
              </div>
              <div className="flex shrink-0 pt-0.5">
                <IconButton
                  label={`Move ${f.label || `feature ${i + 1}`} up`}
                  size="sm"
                  disabled={i === 0}
                  onClick={() => set('features', move(v.features, i, i - 1))}
                >
                  <ArrowUp />
                </IconButton>
                <IconButton
                  label={`Move ${f.label || `feature ${i + 1}`} down`}
                  size="sm"
                  disabled={i === v.features.length - 1}
                  onClick={() => set('features', move(v.features, i, i + 1))}
                >
                  <ArrowDown />
                </IconButton>
                <IconButton
                  label={`Remove ${f.label || `feature ${i + 1}`}`}
                  size="sm"
                  onClick={() =>
                    set(
                      'features',
                      v.features.filter((_, j) => j !== i),
                    )
                  }
                >
                  <X />
                </IconButton>
              </div>
            </li>
          ))}
        </ol>
        {errors.features && <p className="text-[11.5px] font-medium text-danger">{errors.features}</p>}
        <Button
          size="sm"
          icon={<Plus />}
          disabled={v.features.length >= PLAN_LIMITS.features}
          onClick={() => set('features', [...v.features, { key: nextKey(), label: '', value: '' }])}
        >
          Add feature
        </Button>
      </FormSection>

      <FormSection title="Coverage" description="Areas of IT the plan covers.">
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          {COVERAGE_AREAS.map((c) => (
            <Checkbox
              key={c}
              label={COVERAGE_LABELS[c]}
              checked={v.coverage.includes(c)}
              onChange={(e) => set('coverage', e.target.checked ? [...v.coverage, c] : v.coverage.filter((x) => x !== c))}
            />
          ))}
        </div>
      </FormSection>

      <FormSection title="Scoping factors" description="What the price depends on. Prices themselves are agreed per client.">
        <ul className="space-y-2">
          {v.costFactors.map((f, i) => (
            <li key={f.key} className="flex items-start gap-2">
              <Field label={`Cost factor ${i + 1}`} hideLabel error={errors[`costFactors.${i}`]} className="flex-1">
                <Input
                  value={f.text}
                  onChange={(e) =>
                    set(
                      'costFactors',
                      v.costFactors.map((x, j) => (j === i ? { ...x, text: e.target.value } : x)),
                    )
                  }
                  placeholder="e.g. Number of sites"
                />
              </Field>
              <div className="shrink-0 pt-0.5">
                <IconButton
                  label={`Remove ${f.text || `cost factor ${i + 1}`}`}
                  size="sm"
                  onClick={() =>
                    set(
                      'costFactors',
                      v.costFactors.filter((_, j) => j !== i),
                    )
                  }
                >
                  <X />
                </IconButton>
              </div>
            </li>
          ))}
        </ul>
        <Button
          size="sm"
          icon={<Plus />}
          disabled={v.costFactors.length >= PLAN_LIMITS.costFactors}
          onClick={() => set('costFactors', [...v.costFactors, { key: nextKey(), text: '' }])}
        >
          Add factor
        </Button>
      </FormSection>
    </Drawer>
  );
}
