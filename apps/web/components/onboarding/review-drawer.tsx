'use client';

import {
  formatDateTime,
  formatRelative,
  onboardingApproveSchema,
  queryKeys,
  supportedUsersCheck,
  supportedUsersMessage,
  type OnboardingApproveInput,
  type OnboardingContactData,
  type OnboardingData,
  type OnboardingSubmission,
} from '@helpdesk/api';
import { Alert, Badge, Button, Checkbox, Combobox, ConfirmDialog, Drawer, Field, FormSkeleton, IconButton, Input, Textarea } from '@helpdesk/ui';
import { ArrowRight, Building2, CheckCircle2, Plus, Trash2, TriangleAlert, XCircle } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { CompanyFields, useCompanyForm, type CompanyFormModel } from '@/components/clients/company-drawer';
import { FormGrid, FormSection, LoadError, SaveError, SegmentedRadio } from '@/components/common/bits';
import { api } from '@/lib/api';
import { apiFieldErrors, check } from '@/lib/errors';
import { useApiMutation, useCompanies, useCompany, useOnboardingSubmission } from '@/lib/queries';
import { useNow } from '@/lib/use-now';
import { typedCount } from './public-form-parts';

type Target = 'new_company' | 'existing_company';
type ContactRow = { name: string; email: string; phone: string; whatsapp: string; jobTitle: string; vip: boolean };

const toRow = (c: OnboardingContactData): ContactRow => ({
  name: c.name,
  email: c.email ?? '',
  phone: c.phone ?? '',
  whatsapp: c.whatsapp ?? '',
  jobTitle: c.jobTitle ?? '',
  vip: false,
});

/** Errors keyed "company.x" (shared schema and API) as the company fields expect them ("x") */
const companyErrors = (errors: Record<string, string>) =>
  Object.fromEntries(
    Object.entries(errors)
      .filter(([k]) => k.startsWith('company.'))
      .map(([k, v]) => [k.slice('company.'.length).replace(/^domains\.\d+$/, 'domains'), v]),
  );

export const SUBMISSION_STATUS = {
  pending: { label: 'Pending review', tone: 'amber' },
  approved: { label: 'Approved', tone: 'green' },
  rejected: { label: 'Rejected', tone: 'gray' },
} as const;

/** Review a client's onboarding request. Pending ones can be edited, then approved or rejected; decided ones are read-only. */
export function ReviewDrawer({ submissionId, onClose }: { submissionId: string; onClose: () => void }) {
  const query = useOnboardingSubmission(submissionId);
  const sub = query.data;

  if (!sub) {
    return (
      <Drawer open onClose={onClose} size="lg" title="Onboarding request">
        {query.isError ? <LoadError error={query.error} onRetry={() => query.refetch()} /> : <FormSkeleton />}
      </Drawer>
    );
  }
  return sub.status === 'pending' ? <PendingReview key={sub.id} sub={sub} onClose={onClose} /> : <DecidedReview sub={sub} onClose={onClose} />;
}

function SubmittedLine({ sub }: { sub: OnboardingSubmission }) {
  const now = useNow(60_000);
  return (
    <>
      Sent {formatRelative(sub.submittedAt, now)} through a link {sub.link.createdBy.name} created
      {sub.link.company || sub.link.clientName ? ` for ${sub.link.company?.name ?? sub.link.clientName}` : ''}.
    </>
  );
}

function ClientNotes({ sub }: { sub: OnboardingSubmission }) {
  if (!sub.data.notes) return null;
  return (
    <div className="rounded-md border border-line-soft bg-subtle px-3.5 py-3">
      <p className="text-[11.5px] font-bold tracking-wide text-muted uppercase">Notes from the client</p>
      <p className="mt-1 text-[13px] whitespace-pre-line text-ink">{sub.data.notes}</p>
    </div>
  );
}

function Duplicates({ sub }: { sub: OnboardingSubmission }) {
  const { companies, contacts } = sub.duplicates;
  if (!companies.length && !contacts.length) return null;
  return (
    <Alert tone="warning" title="This may duplicate existing records">
      <ul className="mt-1 grid gap-1">
        {companies.map((c) => (
          <li key={c.id}>
            {c.matchedOn === 'domain' ? `Domain ${c.value} belongs to ` : 'A company with this name exists: '}
            <Link href={`/companies/${c.id}`} target="_blank" className="font-semibold underline">
              {c.name}
            </Link>
          </li>
        ))}
        {contacts.map((c) => (
          <li key={c.email}>
            {c.email} is already {c.name}
            {c.companyName ? ` at ${c.companyName}` : ''}
          </li>
        ))}
      </ul>
      {companies.length > 0 && <p className="mt-1.5">If this is the same client, add the contacts to the existing company instead.</p>}
    </Alert>
  );
}

function ContactsEditor({
  rows,
  onChange,
  errors,
  duplicateEmails,
}: {
  rows: ContactRow[];
  onChange: (rows: ContactRow[]) => void;
  errors: Record<string, string>;
  duplicateEmails: Set<string>;
}) {
  const update = (i: number, patch: Partial<ContactRow>) => onChange(rows.map((r, j) => (j === i ? { ...r, ...patch } : r)));
  return (
    <div className="grid gap-3">
      {rows.map((r, i) => {
        const err = (k: keyof ContactRow) => errors[`contacts.${i}.${k}`];
        const known = r.email && duplicateEmails.has(r.email.trim().toLowerCase());
        return (
          <fieldset key={i} className="grid gap-3 rounded-md border border-line p-3.5">
            {/* The legend must be the fieldset's first child to name the group */}
            <legend className="sr-only">{r.name.trim() || `Contact ${i + 1}`}</legend>
            <div className="flex items-center gap-2">
              <p aria-hidden className="text-[13px] font-bold text-heading">
                {r.name.trim() || `Contact ${i + 1}`}
              </p>
              {i === 0 && <Badge size="sm">Main contact</Badge>}
              {known && (
                <Badge size="sm" tone="amber" icon={<TriangleAlert />}>
                  Already a contact
                </Badge>
              )}
              <IconButton
                label={`Remove ${r.name || `contact ${i + 1}`}`}
                size="sm"
                className="ml-auto"
                disabled={rows.length <= 1}
                onClick={() => onChange(rows.filter((_, j) => j !== i))}
              >
                <Trash2 />
              </IconButton>
            </div>
            <FormGrid>
              <Field label="Name" required error={err('name')}>
                <Input value={r.name} onChange={(e) => update(i, { name: e.target.value })} />
              </Field>
              <Field label="Job title" error={err('jobTitle')}>
                <Input value={r.jobTitle} onChange={(e) => update(i, { jobTitle: e.target.value })} />
              </Field>
              <Field label="Email" error={err('email')}>
                <Input type="email" value={r.email} onChange={(e) => update(i, { email: e.target.value })} />
              </Field>
              <Field label="Phone" error={err('phone')}>
                <Input type="tel" value={r.phone} onChange={(e) => update(i, { phone: e.target.value })} />
              </Field>
              <Field label="WhatsApp" error={err('whatsapp')}>
                <Input type="tel" value={r.whatsapp} onChange={(e) => update(i, { whatsapp: e.target.value })} />
              </Field>
              <div className="flex items-end pb-2">
                <Checkbox checked={r.vip} onChange={(e) => update(i, { vip: e.target.checked })} label="VIP contact" />
              </div>
            </FormGrid>
          </fieldset>
        );
      })}
      {errors.contacts && <p className="text-[12px] font-medium text-danger">{errors.contacts}</p>}
      <div>
        <Button
          size="sm"
          icon={<Plus />}
          disabled={rows.length >= 6}
          onClick={() => onChange([...rows, { ...toRow({ name: '', email: null, phone: null, whatsapp: null, jobTitle: null }) }])}
        >
          Add contact
        </Button>
      </div>
    </div>
  );
}

function PendingReview({ sub, onClose }: { sub: OnboardingSubmission; onClose: () => void }) {
  const router = useRouter();
  const { company: c } = sub.data;
  const model: CompanyFormModel = useCompanyForm(null, {
    name: c.name,
    domains: c.domains,
    phone: c.phone ?? '',
    website: c.website ?? '',
    line1: c.address.line1,
    line2: c.address.line2,
    city: c.address.city,
    state: c.address.state,
    country: c.address.country,
    postalCode: c.address.postalCode,
    supportedUsers: c.supportedUsers ? String(c.supportedUsers) : '',
  });
  // Links are made for a company created first: the request goes into that company
  const linked = sub.link.company;
  const duplicateCompany = sub.duplicates.companies[0]?.id ?? null;
  // An older request without a company that matches one most likely belongs to it
  const [target, setTarget] = useState<Target>(linked || duplicateCompany ? 'existing_company' : 'new_company');
  const [existingId, setExistingId] = useState<string | null>(linked?.id ?? duplicateCompany);
  const [updateCompany, setUpdateCompany] = useState(Boolean(linked));
  const [rows, setRows] = useState<ContactRow[]>(() => [sub.data.primaryContact, ...sub.data.contacts].map(toRow));
  const [clientErrors, setClientErrors] = useState<Record<string, string>>({});
  const [rejecting, setRejecting] = useState(false);
  const [reason, setReason] = useState('');
  const [reasonError, setReasonError] = useState<string | null>(null);
  const companies = useCompanies();
  const duplicateEmails = new Set(sub.duplicates.contacts.map((d) => d.email));

  const invalidate = [queryKeys.onboarding.all, queryKeys.companies.all, queryKeys.contacts.all, queryKeys.notifications.all];
  const approve = useApiMutation((input: OnboardingApproveInput) => api.onboarding.approve(sub.id, input), {
    invalidate,
    toastErrors: false,
    success: (s, input) =>
      s.approvedAs === 'existing_company'
        ? `${sub.reference} approved · contacts added to ${s.company?.name}${input.target === 'existing_company' && input.updateCompany ? ' and details updated' : ''}`
        : `${sub.reference} approved · ${s.company?.name} created`,
    onSuccess: (s) => {
      onClose();
      if (s.company) router.push(`/companies/${s.company.id}`);
    },
  });
  const reject = useApiMutation((r: string) => api.onboarding.reject(sub.id, { reason: r }), {
    invalidate,
    toastErrors: false,
    success: `${sub.reference} rejected`,
    onSuccess: onClose,
  });

  // Supported users after approval: the company's number, or the client's when their details are applied
  const existingCompany = target === 'existing_company' ? companies.data?.find((x) => x.id === existingId) : undefined;
  const limitTerms = existingCompany
    ? {
        supportedUsers: updateCompany && c.supportedUsers ? c.supportedUsers : existingCompany.supportedUsers,
        enforceSupportedUsers: existingCompany.enforceSupportedUsers,
      }
    : target === 'new_company'
      ? { supportedUsers: typedCount(model.form.values.supportedUsers), enforceSupportedUsers: model.form.values.enforceSupportedUsers }
      : null;
  const limitBase = existingCompany?.contactCount ?? 0;
  const limitName = existingCompany?.name ?? (model.form.values.name || c.name);
  const limit = limitTerms ? supportedUsersCheck(limitTerms, limitBase + rows.length) : 'ok';

  const errors = { ...apiFieldErrors(approve.error), ...clientErrors };
  const companyErr = { ...companyErrors(errors), ...model.form.errors };
  const busy = approve.isPending || reject.isPending;

  const onApprove = () => {
    const contacts = rows.map((r) => ({ ...r }));
    const input: OnboardingApproveInput =
      target === 'new_company' ? { target, company: model.toInput(), contacts } : { target, companyId: existingId ?? '', contacts, updateCompany };
    const result = check(onboardingApproveSchema, input);
    if (!result.ok) {
      setClientErrors(target === 'existing_company' && !existingId ? { ...result.errors, companyId: 'Choose a company' } : result.errors);
      return;
    }
    setClientErrors({});
    approve.mutate(input);
  };

  return (
    <>
      <Drawer
        open
        onClose={onClose}
        busy={busy}
        size="lg"
        title={`Review ${sub.reference}: ${c.name}`}
        description={<SubmittedLine sub={sub} />}
        onSubmit={onApprove}
        footer={
          <>
            <Button
              variant="danger"
              icon={<XCircle />}
              className="mr-auto"
              disabled={busy}
              onClick={() => {
                reject.reset();
                setRejecting(true);
              }}
            >
              Reject
            </Button>
            <Button onClick={onClose} disabled={busy}>
              Close
            </Button>
            <Button type="submit" variant="primary" icon={<CheckCircle2 />} loading={approve.isPending} disabled={limit === 'blocked'}>
              {target === 'new_company' ? 'Approve and create' : 'Approve and add contacts'}
            </Button>
          </>
        }
      >
        {(approve.error || !linked || sub.data.notes || sub.duplicates.companies.length > 0 || sub.duplicates.contacts.length > 0) && (
          <div className="mb-6 space-y-4">
            <SaveError error={approve.error} />
            <Duplicates sub={sub} />
            <ClientNotes sub={sub} />
            {!linked && (
              <SegmentedRadio
                legend="On approval"
                name="target"
                value={target}
                onChange={(t) => {
                  setTarget(t);
                  approve.reset();
                }}
                options={[
                  { value: 'new_company', label: 'New company' },
                  { value: 'existing_company', label: 'Existing company' },
                ]}
              />
            )}
          </div>
        )}
        {target === 'new_company' ? (
          <CompanyFields
            model={model}
            errors={companyErr}
            termsNote="Users, plan, service level and priority are set by you. The client never sees them."
            notesHint="Visible to agents only. The client never sees this."
          />
        ) : (
          <FormSection title={linked ? 'Company' : 'Existing company'}>
            {linked ? (
              <p className="text-[13px]">
                The link was sent for{' '}
                <Link href={`/companies/${linked.id}`} target="_blank" className="font-semibold text-primary hover:underline">
                  {linked.name}
                </Link>
                . The contacts below are added to it.
              </p>
            ) : (
              <Field label="Company" required error={errors.companyId}>
                <Combobox
                  aria-label="Company"
                  options={(companies.data ?? []).map((x) => ({ value: x.id, label: x.name, description: x.domains.join(', ') || undefined }))}
                  value={existingId}
                  onChange={(id) => {
                    setExistingId(id);
                    setClientErrors((e) => {
                      const next = { ...e };
                      delete next.companyId;
                      return next;
                    });
                  }}
                  placeholder={companies.isPending ? 'Loading…' : 'Choose a company'}
                />
              </Field>
            )}
            {existingId && <CompanyDetailsUpdate companyId={existingId} sent={c} checked={updateCompany} onChange={setUpdateCompany} />}
          </FormSection>
        )}
        <FormSection title="Contacts" description="Edit or remove contacts before approving. Each one is added to the company.">
          {limitTerms && limit !== 'ok' && (
            <Alert tone={limit === 'blocked' ? 'danger' : 'warning'} title={limit === 'blocked' ? 'Too many contacts to approve' : 'Over the supported users'}>
              {supportedUsersMessage(limitName, limitTerms, limitBase, rows.length).replace('This makes', 'Approving makes')}
            </Alert>
          )}
          <ContactsEditor
            rows={rows}
            onChange={(r) => {
              setRows(r);
              setClientErrors((e) => Object.fromEntries(Object.entries(e).filter(([k]) => !k.startsWith('contacts'))));
            }}
            errors={errors}
            duplicateEmails={duplicateEmails}
          />
        </FormSection>
        <div className="mt-6">
          <SubmissionMeta sub={sub} />
        </div>
      </Drawer>
      <ConfirmDialog
        open={rejecting}
        tone="danger"
        title={`Reject ${sub.reference}?`}
        description="Nothing is created. The reason is for your team only; the client is not notified."
        confirmLabel="Reject request"
        busy={reject.isPending}
        onConfirm={() => {
          if (!reason.trim()) setReasonError('Enter a reason');
          else reject.mutate(reason);
        }}
        onCancel={() => setRejecting(false)}
      >
        <Field label="Reason" required error={reasonError ?? apiFieldErrors(reject.error).reason}>
          <Textarea
            rows={3}
            value={reason}
            onChange={(e) => {
              setReason(e.target.value);
              setReasonError(null);
            }}
            placeholder="e.g. Sales enquiry, not an AMC client"
            autoFocus
          />
        </Field>
        <SaveError error={reject.error} />
      </ConfirmDialog>
    </>
  );
}

const addressText = (a: OnboardingData['company']['address']) =>
  [a.line1, a.line2, a.city, a.state, a.postalCode, a.country]
    .map((x) => x?.trim())
    .filter(Boolean)
    .join(', ');

/** The company's details now against what the client sent, and whether to apply them. Plan, SLA, VIP and notes never change here. */
function CompanyDetailsUpdate({
  companyId,
  sent,
  checked,
  onChange,
}: {
  companyId: string;
  sent: OnboardingData['company'];
  checked: boolean;
  onChange: (v: boolean) => void;
}) {
  const company = useCompany(companyId);
  const now = company.data;
  if (!now) return null;
  const rows = [
    { label: 'Company name', current: now.name, proposed: sent.name },
    { label: 'Website', current: now.website ?? '', proposed: sent.website ?? '' },
    { label: 'Main phone', current: now.phone ?? '', proposed: sent.phone ?? '' },
    {
      label: 'Email domains',
      current: now.domains.join(', '),
      proposed: sent.domains.join(', '),
      same: [...now.domains].sort().join() === [...sent.domains].sort().join(),
    },
    { label: 'Address', current: addressText(now.address), proposed: addressText(sent.address) },
    {
      label: 'Supported users',
      current: now.supportedUsers ? String(now.supportedUsers) : '',
      proposed: sent.supportedUsers ? String(sent.supportedUsers) : '',
      // Older requests didn't ask, and their empty answer never clears the company's number
      same: !sent.supportedUsers || sent.supportedUsers === now.supportedUsers,
    },
  ].filter((r) => !(r.same ?? r.current.trim() === r.proposed.trim()));
  if (!rows.length) return <p className="text-[12.5px] text-muted">The company details the client sent match {now.name}. Plan and terms stay as they are.</p>;
  return (
    <div className="grid gap-3 rounded-md border border-line-soft px-3.5 py-3">
      <Checkbox
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        label={`Update ${now.name}’s details with what the client sent`}
        description="Plan, SLA, VIP, status and notes stay as they are."
      />
      <ul className="grid gap-2 pl-7">
        {rows.map((r) => (
          <li key={r.label} className="min-w-0">
            <p className="text-[12px] font-semibold text-muted">{r.label}</p>
            <p className="flex flex-wrap items-baseline gap-x-2 text-[13px] [overflow-wrap:anywhere]">
              <span className="text-muted line-through decoration-faint">{r.current || '—'}</span>
              <ArrowRight aria-label="changes to" className="size-3.5 shrink-0 self-center text-faint" />
              <span className={checked ? 'font-semibold text-heading' : 'text-muted'}>{r.proposed || '—'}</span>
            </p>
          </li>
        ))}
      </ul>
    </div>
  );
}

function SubmissionMeta({ sub }: { sub: OnboardingSubmission }) {
  return (
    <details className="rounded-md border border-line-soft px-3.5 py-2.5 text-[12px] text-muted">
      <summary className="cursor-pointer font-semibold text-ink-2">Submission details</summary>
      <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1">
        <dt>Submitted</dt>
        <dd>{formatDateTime(sub.submittedAt)}</dd>
        <dt>IP address</dt>
        <dd className="tabular-nums">{sub.ip ?? 'Unknown'}</dd>
        <dt>Browser</dt>
        <dd className="break-all">{sub.userAgent ?? 'Unknown'}</dd>
      </dl>
    </details>
  );
}

function DecidedReview({ sub, onClose }: { sub: OnboardingSubmission; onClose: () => void }) {
  const status = SUBMISSION_STATUS[sub.status];
  const d = sub.data;
  const contacts = [d.primaryContact, ...d.contacts];
  const address = [d.company.address.line1, d.company.address.line2, d.company.address.city, d.company.address.country].filter(Boolean).join(', ');
  return (
    <Drawer
      open
      onClose={onClose}
      size="lg"
      title={`${sub.reference}: ${d.company.name}`}
      description={<SubmittedLine sub={sub} />}
      footer={<Button onClick={onClose}>Close</Button>}
    >
      <div className="mb-6 space-y-4">
        <div className="flex flex-wrap items-center gap-2">
          <Badge tone={status.tone} dot>
            {status.label}
          </Badge>
          <span className="text-[12.5px] text-muted">
            by {sub.decidedBy?.name ?? 'an agent'}
            {sub.decidedAt ? ` on ${formatDateTime(sub.decidedAt)}` : ''}
          </span>
        </div>
        {sub.status === 'approved' && sub.company && (
          <Alert tone="success" title={sub.approvedAs === 'existing_company' ? 'Contacts added to an existing company' : 'Company created'}>
            <Link href={`/companies/${sub.company.id}`} className="inline-flex items-center gap-1 font-semibold underline">
              <Building2 aria-hidden className="size-3.5" />
              {sub.company.name}
            </Link>
          </Alert>
        )}
        {sub.status === 'rejected' && sub.rejectReason && (
          <Alert tone="info" title="Reason (internal)">
            {sub.rejectReason}
          </Alert>
        )}
        <p className="text-[12.5px] text-muted">This is what the client sent. It can no longer be changed here.</p>
      </div>
      <FormSection title="Company">
        <dl className="grid gap-x-4 gap-y-2 text-[13px] sm:grid-cols-[140px_1fr]">
          <dt className="text-muted">Name</dt>
          <dd className="font-semibold text-heading">{d.company.name}</dd>
          <dt className="text-muted">Email domains</dt>
          <dd>{d.company.domains.join(', ') || '—'}</dd>
          <dt className="text-muted">Phone</dt>
          <dd>{d.company.phone ?? '—'}</dd>
          <dt className="text-muted">Website</dt>
          <dd className="break-all">{d.company.website ?? '—'}</dd>
          <dt className="text-muted">Address</dt>
          <dd>{address || '—'}</dd>
        </dl>
      </FormSection>
      <FormSection title="Contacts">
        <ul className="grid gap-2">
          {contacts.map((c, i) => (
            <li key={i} className="rounded-md border border-line-soft px-3.5 py-2.5 text-[13px]">
              <span className="font-semibold text-heading">{c.name}</span>
              {c.jobTitle && <span className="text-muted"> · {c.jobTitle}</span>}
              <p className="text-[12px] text-muted">{[c.email, c.phone, c.whatsapp && `WhatsApp ${c.whatsapp}`].filter(Boolean).join(' · ')}</p>
            </li>
          ))}
        </ul>
      </FormSection>
      <div className="mt-6 space-y-4">
        <ClientNotes sub={sub} />
        <SubmissionMeta sub={sub} />
      </div>
    </Drawer>
  );
}
