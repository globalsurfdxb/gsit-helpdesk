'use client';

import { formatDateTime, ONBOARDING_EXPIRY_DAYS, onboardingLinkSchema, queryKeys, type OnboardingLinkCreated, type OnboardingLinkInput } from '@helpdesk/api';
import { Alert, Button, Combobox, Drawer, Field, Input, Textarea } from '@helpdesk/ui';
import { Check, Copy, LinkIcon, ShieldCheck } from 'lucide-react';
import { useId, useState, type ReactNode } from 'react';
import { SaveError, SegmentedRadio } from '@/components/common/bits';
import { mergeErrors, useFormState } from '@/components/common/form-state';
import { api } from '@/lib/api';
import { useApiMutation, useCompanies } from '@/lib/queries';
import Link from 'next/link';

interface LinkForm {
  companyId: string;
  email: string;
  expiryDays: (typeof ONBOARDING_EXPIRY_DAYS)[number];
  note: string;
}

export const onboardingUrl = (token: string) => `${window.location.origin}/onboard/${token}`;

/**
 * Create a single-use onboarding link for a company an agent has already created. Pass a company to fix
 * it (company menu); without one, the agent picks it. Shows the URL once; it can't be shown again later.
 */
export function CreateLinkDrawer({ company, onClose }: { company?: { id: string; name: string }; onClose: () => void }) {
  const form = useFormState<LinkForm>({ companyId: company?.id ?? '', email: '', expiryDays: 7, note: '' });
  const companies = useCompanies();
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
      title={company ? `Send onboarding link: ${company.name}` : 'Create onboarding link'}
      description="A secure, single-use link to a form where the client completes their company details and adds their contacts. Nothing changes until you approve what they send."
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
        {!company && (
          <Field
            label="Company"
            required
            error={errors.companyId}
            hint="Create the company first, with its plan and terms."
            aside={
              <Link href="/companies?new=1" className="text-[12px] font-semibold text-primary hover:underline">
                New company
              </Link>
            }
          >
            <Combobox
              aria-label="Company"
              options={(companies.data ?? []).map((x) => ({ value: x.id, label: x.name, description: x.domains.join(', ') || undefined }))}
              value={v.companyId}
              onChange={(id) => set('companyId', id ?? '')}
              placeholder={companies.isPending ? 'Loading…' : 'Choose a company'}
            />
          </Field>
        )}
        <p className="text-[12.5px] text-muted">
          The form is filled in with what you entered for the company (name, website, phone, email domains and address). Plan, SLA and notes are never shown.
        </p>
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
  return (
    <ShareLinkDialog
      url={onboardingUrl(created.token)}
      fieldLabel="Onboarding link"
      who={created.link.company?.name ?? created.link.clientName ?? 'the client'}
      expiresAt={created.link.expiresAt}
      regenerated={regenerated}
      onClose={onClose}
    >
      {(created.replaced ?? 0) > 0 && (
        <Alert tone="info">
          The earlier unused onboarding link for {created.link.company?.name ?? 'this company'} no longer works. A company has one working link at a time.
        </Alert>
      )}
    </ShareLinkDialog>
  );
}

/** A single-use link to send to a client, shown once. Used for onboarding and details-update links. */
export function ShareLinkDialog({
  url,
  fieldLabel,
  who,
  expiresAt,
  regenerated = false,
  children,
  onClose,
}: {
  url: string;
  fieldLabel: string;
  who: string;
  expiresAt: string;
  regenerated?: boolean;
  /** Shown above the link, e.g. that earlier links stopped working */
  children?: ReactNode;
  onClose: () => void;
}) {
  const fieldId = useId();
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2500);
    } catch {
      // Clipboard blocked: the field is selectable as a fallback
      document.getElementById(fieldId)?.focus();
    }
  };
  return (
    <Drawer
      open
      variant="modal"
      onClose={onClose}
      title={regenerated ? 'New link ready' : 'Link ready'}
      description={`Send this link to ${who}. It works once and expires on ${formatDateTime(expiresAt)}.`}
      footer={
        <Button variant="primary" onClick={onClose}>
          Done
        </Button>
      }
    >
      <div className="space-y-4">
        {regenerated && <Alert tone="info">The previous link for {who} no longer works.</Alert>}
        {children}
        <Field label={fieldLabel} id={fieldId}>
          <div className="flex gap-2">
            <Input readOnly value={url} onFocus={(e) => e.currentTarget.select()} className="font-mono text-[12px]" />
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
