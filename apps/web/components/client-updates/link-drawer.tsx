'use client';

import { clientUpdateLinkSchema, ONBOARDING_EXPIRY_DAYS, queryKeys, type ClientUpdateLinkCreated, type ClientUpdateLinkInput } from '@helpdesk/api';
import { Alert, Button, Combobox, Drawer, Field, Input, Textarea } from '@helpdesk/ui';
import { LinkIcon } from 'lucide-react';
import { useState } from 'react';
import { SaveError, SegmentedRadio } from '@/components/common/bits';
import { mergeErrors, useFormState } from '@/components/common/form-state';
import { ShareLinkDialog } from '@/components/onboarding/link-drawer';
import { api } from '@/lib/api';
import { useApiMutation, useCompanies } from '@/lib/queries';

interface LinkForm {
  companyId: string;
  email: string;
  expiryDays: (typeof ONBOARDING_EXPIRY_DAYS)[number];
  note: string;
}

export const clientUpdateUrl = (token: string) => `${window.location.origin}/update/${token}`;

/**
 * Create a single-use link that shows a client their company's current details to correct.
 * Pass a company to fix it (company page and list); without one, the agent picks it.
 */
export function CreateUpdateLinkDrawer({ company, onClose }: { company?: { id: string; name: string }; onClose: () => void }) {
  const form = useFormState<LinkForm>({ companyId: company?.id ?? '', email: '', expiryDays: 7, note: '' });
  const { values: v, set } = form;
  const companies = useCompanies();
  const [created, setCreated] = useState<ClientUpdateLinkCreated | null>(null);
  const create = useApiMutation((input: ClientUpdateLinkInput) => api.clientUpdates.createLink(input), {
    invalidate: [queryKeys.clientUpdates.all],
    toastErrors: false,
    onSuccess: setCreated,
  });
  const errors = mergeErrors(form.errors, create.error);
  const name = company?.name ?? companies.data?.find((c) => c.id === v.companyId)?.name;

  if (created) return <UpdateLinkReadyDialog created={created} onClose={onClose} />;

  return (
    <Drawer
      open
      onClose={onClose}
      busy={create.isPending}
      title={company ? `Request details update: ${company.name}` : 'Request details update'}
      description="A secure, single-use link to a form showing the company’s current details and contacts. The client corrects them and sends them back; nothing changes until you approve."
      onSubmit={() => {
        const data = form.validate(clientUpdateLinkSchema, v);
        if (data) create.mutate(data);
      }}
      footer={
        <>
          <Button onClick={onClose} disabled={create.isPending}>
            Cancel
          </Button>
          <Button type="submit" variant="primary" icon={<LinkIcon />} loading={create.isPending}>
            Create link
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <SaveError error={create.error} />
        {!company && (
          <Field label="Company" required error={errors.companyId}>
            <Combobox
              aria-label="Company"
              options={(companies.data ?? []).map((x) => ({ value: x.id, label: x.name, description: x.domains.join(', ') || undefined }))}
              value={v.companyId}
              onChange={(id) => set('companyId', id ?? '')}
              placeholder={companies.isPending ? 'Loading…' : 'Choose a company'}
            />
          </Field>
        )}
        <Field label="Sending to" hint="For your reference only. No email is sent; you share the link yourself." error={errors.email}>
          <Input type="email" value={v.email} onChange={(e) => set('email', e.target.value)} placeholder="name@client.com" />
        </Field>
        <SegmentedRadio
          legend="Link expires after"
          name="expiry"
          value={String(v.expiryDays) as `${LinkForm['expiryDays']}`}
          onChange={(d) => set('expiryDays', Number(d) as LinkForm['expiryDays'])}
          options={ONBOARDING_EXPIRY_DAYS.map((d) => ({ value: String(d) as `${LinkForm['expiryDays']}`, label: `${d} days` }))}
        />
        <Field label="Internal note" hint="Only agents see this." error={errors.note}>
          <Textarea rows={3} value={v.note} onChange={(e) => set('note', e.target.value)} placeholder="e.g. Annual check of contacts" />
        </Field>
        <Alert tone="info" title="What the client sees">
          The company’s name, website, phone, email domains and address, and the name, email, phone, WhatsApp and job title of every contact
          {name ? ` at ${name}` : ''}. Plan, SLA, VIP, status and internal notes are never shown. Send the link only to someone at the company.
        </Alert>
      </div>
    </Drawer>
  );
}

export function UpdateLinkReadyDialog({
  created,
  onClose,
  regenerated = false,
}: {
  created: ClientUpdateLinkCreated;
  onClose: () => void;
  regenerated?: boolean;
}) {
  const who = created.link.email ?? created.link.company?.name ?? 'the client';
  return (
    <ShareLinkDialog
      url={clientUpdateUrl(created.token)}
      fieldLabel="Details update link"
      who={who}
      expiresAt={created.link.expiresAt}
      regenerated={regenerated}
      onClose={onClose}
    >
      {created.replaced > 0 && (
        <Alert tone="info">
          The earlier unused link for {created.link.company?.name ?? 'this company'} no longer works. A company has one working link at a time.
        </Alert>
      )}
    </ShareLinkDialog>
  );
}
