'use client';

import { formatDateTime, ONBOARDING_EXPIRY_DAYS, onboardingLinkSchema, queryKeys, type OnboardingLinkCreated, type OnboardingLinkInput } from '@helpdesk/api';
import { Alert, Button, Drawer, Field, Input, Textarea } from '@helpdesk/ui';
import { Check, Copy, LinkIcon, ShieldCheck } from 'lucide-react';
import { useState } from 'react';
import { SaveError, SegmentedRadio } from '@/components/common/bits';
import { mergeErrors, useFormState } from '@/components/common/form-state';
import { api } from '@/lib/api';
import { useApiMutation } from '@/lib/queries';

interface LinkForm {
  clientName: string;
  email: string;
  expiryDays: (typeof ONBOARDING_EXPIRY_DAYS)[number];
  note: string;
}

export const onboardingUrl = (token: string) => `${window.location.origin}/onboard/${token}`;

/** Create a single-use onboarding link. Shows the URL once it exists; it can't be shown again later. */
export function CreateLinkDrawer({ onClose }: { onClose: () => void }) {
  const form = useFormState<LinkForm>({ clientName: '', email: '', expiryDays: 7, note: '' });
  const { values: v, set } = form;
  const [created, setCreated] = useState<OnboardingLinkCreated | null>(null);
  const create = useApiMutation((input: OnboardingLinkInput) => api.onboarding.createLink(input), {
    invalidate: [queryKeys.onboarding.links],
    toastErrors: false,
    onSuccess: setCreated,
  });
  const errors = mergeErrors(form.errors, create.error);

  if (created) return <LinkReadyDialog created={created} onClose={onClose} />;

  return (
    <Drawer
      open
      onClose={onClose}
      busy={create.isPending}
      title="Create onboarding link"
      description="A secure, single-use link to a form where the client enters their company and contacts. Nothing is created until you approve what they send."
      onSubmit={() => {
        const data = form.validate(onboardingLinkSchema, v);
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
        <Field label="Client name" hint="Prefills the company name on the form. Leave blank if you don’t know it." error={errors.clientName}>
          <Input value={v.clientName} onChange={(e) => set('clientName', e.target.value)} placeholder="e.g. Falcon Freight" />
        </Field>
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
          <Textarea rows={3} value={v.note} onChange={(e) => set('note', e.target.value)} placeholder="e.g. Three branches; ask about the POS systems" />
        </Field>
      </div>
    </Drawer>
  );
}

/** The link's URL, shown once after it is created or regenerated. Only a hash of the token is stored. */
export function LinkReadyDialog({ created, onClose, regenerated = false }: { created: OnboardingLinkCreated; onClose: () => void; regenerated?: boolean }) {
  const url = onboardingUrl(created.token);
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2500);
    } catch {
      // Clipboard blocked: the field is selectable as a fallback
      document.getElementById('onboarding-url')?.focus();
    }
  };
  const who = created.link.clientName ?? 'the client';
  return (
    <Drawer
      open
      variant="modal"
      onClose={onClose}
      title={regenerated ? 'New link ready' : 'Link ready'}
      description={`Send this link to ${who}. It works once and expires on ${formatDateTime(created.link.expiresAt)}.`}
      footer={
        <Button variant="primary" onClick={onClose}>
          Done
        </Button>
      }
    >
      <div className="space-y-4">
        {regenerated && <Alert tone="info">The previous link for {who} no longer works.</Alert>}
        <Field label="Onboarding link">
          <div className="flex gap-2">
            <Input id="onboarding-url" readOnly value={url} onFocus={(e) => e.currentTarget.select()} className="font-mono text-[12px]" />
            <Button variant={copied ? 'secondary' : 'primary'} icon={copied ? <Check /> : <Copy />} onClick={copy} aria-live="polite">
              {copied ? 'Copied' : 'Copy'}
            </Button>
          </div>
        </Field>
        <Alert tone="warning" title="Copy it now">
          For security, the link is shown only once. If you lose it, regenerate the link from the Links list; the old one then stops working.
        </Alert>
        <p className="flex items-start gap-2 text-[12.5px] text-muted">
          <ShieldCheck aria-hidden className="mt-0.5 size-4 shrink-0 text-success-700" />
          The form opens without signing in and gives no access to GSIT Helpdesk. The client sees only the form.
        </p>
      </div>
    </Drawer>
  );
}
