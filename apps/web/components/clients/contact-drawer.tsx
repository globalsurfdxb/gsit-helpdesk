'use client';

import { contactSchema, queryKeys, type Contact, type ContactInput, type ID } from '@helpdesk/api';
import { Button, Combobox, Drawer, Field, Input, MultiCombobox, Toggle } from '@helpdesk/ui';
import { FormGrid, FormSection, SaveError } from '@/components/common/bits';
import { mergeErrors, useFormState } from '@/components/common/form-state';
import { api } from '@/lib/api';
import { useApiMutation, useCompanies } from '@/lib/queries';

interface ContactForm {
  name: string;
  email: string;
  otherEmails: string[];
  phone: string;
  whatsapp: string;
  jobTitle: string;
  companyId: ID | null;
  vip: boolean;
}

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Create or edit a contact (client member). Mount it only while open. */
export function ContactDrawer({ contact, companyId, onClose }: { contact: Contact | null; companyId?: ID | null; onClose: () => void }) {
  const companies = useCompanies();
  const form = useFormState<ContactForm>({
    name: contact?.name ?? '',
    email: contact?.email ?? '',
    otherEmails: contact?.otherEmails ?? [],
    phone: contact?.phone ?? '',
    whatsapp: contact?.whatsapp ?? '',
    jobTitle: contact?.jobTitle ?? '',
    companyId: contact ? contact.companyId : (companyId ?? null),
    vip: contact?.vip ?? false,
  });
  const { values: v, set } = form;

  const save = useApiMutation((input: ContactInput) => (contact ? api.contacts.update(contact.id, input) : api.contacts.create(input)), {
    invalidate: [queryKeys.contacts.all, queryKeys.companies.all],
    success: (c) => (contact ? `${c.name} updated` : `${c.name} added`),
    toastErrors: false,
    onSuccess: onClose,
  });
  const errors = mergeErrors(form.errors, save.error);
  const companyVip = companies.data?.find((c) => c.id === v.companyId)?.vip ?? false;

  const onSubmit = () => {
    const data = form.validate(contactSchema, v);
    if (data) save.mutate(data);
  };

  return (
    <Drawer
      open
      onClose={onClose}
      busy={save.isPending}
      title={contact ? `Edit ${contact.name}` : 'New contact'}
      description="A member of a client company who raises tickets by email, WhatsApp or chat."
      onSubmit={onSubmit}
      footer={
        <>
          <Button onClick={onClose} disabled={save.isPending}>
            Cancel
          </Button>
          <Button type="submit" variant="primary" loading={save.isPending}>
            {contact ? 'Save changes' : 'Add contact'}
          </Button>
        </>
      }
    >
      <SaveError error={save.error} />
      <FormSection title="Contact">
        <Field label="Full name" required error={errors.name}>
          <Input value={v.name} onChange={(e) => set('name', e.target.value)} autoComplete="off" />
        </Field>
        <Field label="Job title" error={errors.jobTitle}>
          <Input value={v.jobTitle} onChange={(e) => set('jobTitle', e.target.value)} />
        </Field>
        <Field label="Company" error={errors.companyId}>
          <Combobox
            value={v.companyId}
            onChange={(id) => set('companyId', id)}
            clearable
            noneLabel="No company"
            placeholder="Search companies"
            options={(companies.data ?? []).map((c) => ({ value: c.id, label: c.name, description: c.domains.join(', ') || undefined }))}
          />
        </Field>
      </FormSection>
      <FormSection title="How to reach them" description="Add at least one: email, phone or WhatsApp.">
        <Field label="Email" error={errors.email}>
          <Input type="email" value={v.email} onChange={(e) => set('email', e.target.value)} placeholder="name@company.com" />
        </Field>
        <Field label="Other emails" hint="Replies from these addresses thread into the same contact." error={errors.otherEmails}>
          <MultiCombobox
            options={[]}
            values={v.otherEmails}
            onChange={(list) => set('otherEmails', list)}
            creatable
            normaliseCreated={(t) => {
              const e = t.trim().toLowerCase();
              return EMAIL.test(e) ? e : null;
            }}
            placeholder="Add an email"
          />
        </Field>
        <FormGrid>
          <Field label="Phone" error={errors.phone}>
            <Input type="tel" value={v.phone} onChange={(e) => set('phone', e.target.value)} placeholder="+971 50 123 4567" />
          </Field>
          <Field label="WhatsApp" error={errors.whatsapp}>
            <Input type="tel" value={v.whatsapp} onChange={(e) => set('whatsapp', e.target.value)} placeholder="+971 50 123 4567" />
          </Field>
        </FormGrid>
      </FormSection>
      <FormSection title="Priority">
        <Toggle
          checked={v.vip || companyVip}
          disabled={companyVip}
          onChange={(on) => set('vip', on)}
          label="VIP contact"
          description={companyVip ? 'This company is VIP, so its contacts are always treated as VIP.' : 'Contacts of VIP companies are always treated as VIP.'}
        />
      </FormSection>
    </Drawer>
  );
}
