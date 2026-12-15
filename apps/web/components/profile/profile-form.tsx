'use client';

import { profileSchema, queryKeys, type Me, type ProfileInput } from '@helpdesk/api';
import { Badge, Button, Card, CardBody, CardHeader, Field, Input } from '@helpdesk/ui';
import { Save } from 'lucide-react';
import { FormGrid, SaveError } from '@/components/common/bits';
import { mergeErrors, useFormState } from '@/components/common/form-state';
import { api } from '@/lib/api';
import { useApiMutation } from '@/lib/queries';

interface ProfileForm {
  name: string;
  phone: string;
  jobTitle: string;
}

const toForm = (me: Me): ProfileForm => ({
  name: me.name,
  phone: me.phone ?? '',
  jobTitle: me.jobTitle ?? '',
});

/** Personal details; role, groups and availability are shown in the identity card. Key it by the agent's id. */
export function ProfileForm({ me }: { me: Me }) {
  const form = useFormState<ProfileForm>(toForm(me));
  const { values: v, set } = form;
  const save = useApiMutation((input: ProfileInput) => api.me.update(input), {
    invalidate: [queryKeys.me, queryKeys.agents],
    success: 'Profile saved',
    toastErrors: false,
    onSuccess: (updated) => form.setValues(toForm(updated)),
  });
  const errors = mergeErrors(form.errors, save.error);
  const initial = toForm(me);
  const dirty = (Object.keys(initial) as (keyof ProfileForm)[]).some((k) => initial[k] !== v[k]);

  return (
    <form
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        // Signatures (and whether replies get one) are saved in the signatures section
        const data = form.validate(profileSchema, { ...v, signatureOnReply: me.signatureOnReply });
        if (data) save.mutate(data);
      }}
      className="space-y-5"
    >
      <SaveError error={save.error} />
      <Card>
        <CardHeader title="Details" description="How you appear to clients and other agents." />
        <CardBody>
          <FormGrid>
            <Field label="Full name" required error={errors.name}>
              <Input value={v.name} onChange={(e) => set('name', e.target.value)} autoComplete="name" />
            </Field>
            <Field label="Job title" error={errors.jobTitle}>
              <Input value={v.jobTitle} onChange={(e) => set('jobTitle', e.target.value)} autoComplete="organization-title" />
            </Field>
            <Field label="Phone" error={errors.phone}>
              <Input type="tel" value={v.phone} onChange={(e) => set('phone', e.target.value)} autoComplete="tel" placeholder="+971 50 123 4567" />
            </Field>
            <Field label="Work email" hint="Managed by Microsoft 365. Ask an admin to change it.">
              <Input value={me.email} readOnly disabled />
            </Field>
          </FormGrid>
        </CardBody>
        <footer className="flex flex-wrap items-center justify-end gap-2 border-t border-line-soft px-[22px] py-3.5">
          <p aria-live="polite" className="mr-auto text-[12.5px] text-muted">
            {dirty ? (
              <Badge tone="amber" size="sm">
                Unsaved changes
              </Badge>
            ) : (
              'All changes saved'
            )}
          </p>
          <Button onClick={() => form.setValues(initial)} disabled={!dirty || save.isPending}>
            Discard changes
          </Button>
          <Button type="submit" variant="primary" icon={<Save />} loading={save.isPending} disabled={!dirty}>
            Save profile
          </Button>
        </footer>
      </Card>
    </form>
  );
}
