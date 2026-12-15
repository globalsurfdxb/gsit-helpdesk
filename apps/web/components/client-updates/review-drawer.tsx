'use client';

import {
  formatDateTime,
  formatRelative,
  queryKeys,
  supportedUsersCheck,
  supportedUsersMessage,
  type ClientUpdateChange,
  type ClientUpdateRequest,
  type ClientUpdateValueChange,
} from '@helpdesk/api';
import { Alert, Badge, Button, Checkbox, ConfirmDialog, Drawer, Field, FormSkeleton, Textarea } from '@helpdesk/ui';
import { ArrowRight, Building2, CheckCircle2, CircleSlash, TriangleAlert, XCircle } from 'lucide-react';
import Link from 'next/link';
import { useState, type ReactNode } from 'react';
import { FormSection, LoadError, SaveError } from '@/components/common/bits';
import { SUBMISSION_STATUS } from '@/components/onboarding/review-drawer';
import { api } from '@/lib/api';
import { apiFieldErrors } from '@/lib/errors';
import { useApiMutation, useClientUpdateRequest, useCompany } from '@/lib/queries';
import { useNow } from '@/lib/use-now';

type Mode = { kind: 'select'; selected: Set<string>; onToggle: (key: string) => void } | { kind: 'view'; applied: Set<string> | null };

const blank = (v: string) => (v ? v : '—');
const contactLine = (c: { email: string | null; phone: string | null; whatsapp: string | null; jobTitle: string | null }) =>
  [c.jobTitle, c.email, c.phone, c.whatsapp && `WhatsApp ${c.whatsapp}`].filter(Boolean).join(' · ') || 'No details';

/** e.g. "2 company fields · 1 new · 1 removed" */
export function changeSummary(changes: ClientUpdateChange[]) {
  if (!changes.length) return 'No changes';
  const n = (kind: ClientUpdateChange['kind']) => changes.filter((c) => c.kind === kind).length;
  const parts = [
    n('company') && `${n('company')} company ${n('company') === 1 ? 'field' : 'fields'}`,
    n('add') && `${n('add')} new`,
    n('update') && `${n('update')} changed`,
    n('remove') && `${n('remove')} removed`,
  ].filter(Boolean);
  return parts.join(' · ');
}

/** Review the changes an existing client sent. Pending ones can be applied in full or in part, or rejected. */
export function UpdateReviewDrawer({ requestId, onClose }: { requestId: string; onClose: () => void }) {
  const query = useClientUpdateRequest(requestId);
  const req = query.data;
  if (!req) {
    return (
      <Drawer open onClose={onClose} size="lg" title="Details update">
        {query.isError ? <LoadError error={query.error} onRetry={() => query.refetch()} /> : <FormSkeleton />}
      </Drawer>
    );
  }
  return req.status === 'pending' ? <PendingUpdate key={req.id} req={req} onClose={onClose} /> : <DecidedUpdate req={req} onClose={onClose} />;
}

function SentLine({ req }: { req: ClientUpdateRequest }) {
  const now = useNow(60_000);
  return (
    <>
      Sent {formatRelative(req.submittedAt, now)} through a link {req.link.createdBy.name} created
      {req.link.email ? ` for ${req.link.email}` : ''}.
    </>
  );
}

function ClientNotes({ req }: { req: ClientUpdateRequest }) {
  if (!req.notes) return null;
  return (
    <div className="rounded-md border border-line-soft bg-subtle px-3.5 py-3">
      <p className="text-[11.5px] font-bold tracking-wide text-muted uppercase">Notes from the client</p>
      <p className="mt-1 text-[13px] whitespace-pre-line text-ink">{req.notes}</p>
    </div>
  );
}

function RequestMeta({ req }: { req: ClientUpdateRequest }) {
  return (
    <details className="rounded-md border border-line-soft px-3.5 py-2.5 text-[12px] text-muted">
      <summary className="cursor-pointer font-semibold text-ink-2">Submission details</summary>
      <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1">
        <dt>Submitted</dt>
        <dd>{formatDateTime(req.submittedAt)}</dd>
        <dt>IP address</dt>
        <dd className="tabular-nums">{req.ip ?? 'Unknown'}</dd>
        <dt>Browser</dt>
        <dd className="break-all">{req.userAgent ?? 'Unknown'}</dd>
      </dl>
    </details>
  );
}

/** current → proposed, one value */
function ValueChange({ change, showLabel = true }: { change: ClientUpdateValueChange; showLabel?: boolean }) {
  return (
    <div className="min-w-0">
      {showLabel && <p className="text-[12px] font-semibold text-muted">{change.label}</p>}
      <p className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5 text-[13px] [overflow-wrap:anywhere]">
        <span className="text-muted line-through decoration-faint">{blank(change.current)}</span>
        <ArrowRight aria-label="changes to" className="size-3.5 shrink-0 self-center text-faint" />
        <span className="font-semibold text-heading">{blank(change.proposed)}</span>
      </p>
      {change.changedSince && (
        <p className="mt-1 inline-flex items-start gap-1 text-[12px] font-medium text-warning-700">
          <TriangleAlert aria-hidden className="mt-0.5 size-3.5 shrink-0" />
          Edited in the helpdesk after the client opened the form, so they didn’t see the current value.
        </p>
      )}
    </div>
  );
}

/** What applying the change does, as the checkbox's name */
function actionLabel(c: ClientUpdateChange) {
  if (c.kind === 'company') return `Change ${c.label.toLowerCase()}`;
  if (c.kind === 'add') return `Add ${c.contact.name}`;
  if (c.kind === 'update') return `Update ${c.name}`;
  return `Remove ${c.contact.name} from the company`;
}

/** One change with its checkbox (pending) or whether it was applied (decided) */
function ChangeRow({ change, mode, title, children }: { change: ClientUpdateChange; mode: Mode; title: ReactNode; children?: ReactNode }) {
  const problem = change.kind === 'add' || change.kind === 'update' ? change.problem : null;
  const body = (
    <div className="min-w-0 flex-1">
      <div className="text-[13px] font-semibold text-heading">{title}</div>
      {children && <div className="mt-1 grid gap-2">{children}</div>}
      {problem && (
        <p className="mt-1.5 inline-flex items-start gap-1 text-[12px] font-medium text-danger">
          <CircleSlash aria-hidden className="mt-0.5 size-3.5 shrink-0" />
          {problem}. This change can’t be applied as sent.
        </p>
      )}
    </div>
  );
  if (mode.kind === 'select') {
    const id = `change-${change.key.replace(/[^a-z0-9]/gi, '-')}`;
    return (
      <li className="flex gap-3 rounded-md border border-line-soft px-3.5 py-3">
        <Checkbox
          id={id}
          checked={mode.selected.has(change.key)}
          disabled={Boolean(problem)}
          onChange={() => mode.onToggle(change.key)}
          aria-label={actionLabel(change)}
        />
        {body}
      </li>
    );
  }
  const applied = mode.applied?.has(change.key);
  return (
    <li className="flex gap-3 rounded-md border border-line-soft px-3.5 py-3">
      {body}
      {mode.applied && (
        <Badge tone={applied ? 'green' : 'gray'} size="sm" className="shrink-0 self-start">
          {applied ? 'Applied' : 'Not applied'}
        </Badge>
      )}
    </li>
  );
}

function ChangeList({ changes, mode }: { changes: ClientUpdateChange[]; mode: Mode }) {
  const company = changes.filter((c) => c.kind === 'company');
  const adds = changes.filter((c) => c.kind === 'add');
  const updates = changes.filter((c) => c.kind === 'update');
  const removes = changes.filter((c) => c.kind === 'remove');
  return (
    <>
      {company.length > 0 && (
        <FormSection title="Company details">
          <ul className="grid gap-2">
            {company.map((c) => (
              <ChangeRow key={c.key} change={c} mode={mode} title={c.label}>
                <ValueChange change={c} showLabel={false} />
              </ChangeRow>
            ))}
          </ul>
        </FormSection>
      )}
      {adds.length > 0 && (
        <FormSection title={`New contacts (${adds.length})`} description="Added to the company.">
          <ul className="grid gap-2">
            {adds.map((c) => (
              <ChangeRow key={c.key} change={c} mode={mode} title={c.contact.name}>
                <p className="text-[12.5px] text-muted [overflow-wrap:anywhere]">{contactLine(c.contact)}</p>
              </ChangeRow>
            ))}
          </ul>
        </FormSection>
      )}
      {updates.length > 0 && (
        <FormSection title={`Changed contacts (${updates.length})`}>
          <ul className="grid gap-2">
            {updates.map((c) => (
              <ChangeRow key={c.key} change={c} mode={mode} title={c.name}>
                {c.fields.map((f) => (
                  <ValueChange key={f.field} change={f} />
                ))}
              </ChangeRow>
            ))}
          </ul>
        </FormSection>
      )}
      {removes.length > 0 && (
        <FormSection
          title={`Removed contacts (${removes.length})`}
          description="Unlinked from the company, not deleted. The contact and their tickets are kept."
        >
          <ul className="grid gap-2">
            {removes.map((c) => (
              <ChangeRow key={c.key} change={c} mode={mode} title={c.contact.name}>
                <p className="text-[12.5px] text-muted [overflow-wrap:anywhere]">
                  {contactLine(c.contact)}
                  {c.openTicketCount > 0 && (
                    <span className="block font-medium text-warning-700">
                      {c.openTicketCount} open {c.openTicketCount === 1 ? 'ticket' : 'tickets'} stay with this contact
                    </span>
                  )}
                </p>
              </ChangeRow>
            ))}
          </ul>
        </FormSection>
      )}
    </>
  );
}

function PendingUpdate({ req, onClose }: { req: ClientUpdateRequest; onClose: () => void }) {
  const applicable = req.changes.filter((c) => !((c.kind === 'add' || c.kind === 'update') && c.problem)).map((c) => c.key);
  const [selected, setSelected] = useState<Set<string>>(() => new Set(applicable));
  const [rejecting, setRejecting] = useState(false);
  const [reason, setReason] = useState('');
  const [reasonError, setReasonError] = useState<string | null>(null);
  const invalidate = [queryKeys.clientUpdates.all, queryKeys.companies.all, queryKeys.contacts.all, queryKeys.notifications.all];
  const approve = useApiMutation((apply: string[]) => api.clientUpdates.approve(req.id, { apply }), {
    invalidate,
    toastErrors: false,
    success: (r) =>
      r.applied.length
        ? `${req.reference} approved · ${r.applied.length} ${r.applied.length === 1 ? 'change' : 'changes'} applied to ${r.company?.name ?? req.companyName}`
        : `${req.reference} marked as checked`,
    onSuccess: onClose,
  });
  const reject = useApiMutation((r: string) => api.clientUpdates.reject(req.id, { reason: r }), {
    invalidate,
    toastErrors: false,
    success: `${req.reference} rejected`,
    onSuccess: onClose,
  });
  const busy = approve.isPending || reject.isPending;
  const none = req.changes.length === 0;
  const count = selected.size;
  // Supported users: contacts the selected changes add, less those they remove
  const company = useCompany(req.company?.id ?? null).data;
  const picked = req.changes.filter((c) => selected.has(c.key));
  const adding = picked.filter((c) => c.kind === 'add').length;
  const removing = picked.filter((c) => c.kind === 'remove').length;
  const base = (company?.contactCount ?? 0) - removing;
  const limit = company && adding > 0 ? supportedUsersCheck(company, base + adding) : 'ok';
  const toggle = (key: string) =>
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });

  return (
    <>
      <Drawer
        open
        onClose={onClose}
        busy={busy}
        size="lg"
        title={`Review ${req.reference}: ${req.company?.name ?? req.companyName}`}
        description={<SentLine req={req} />}
        onSubmit={() => approve.mutate([...selected])}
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
            <Button
              type="submit"
              variant="primary"
              icon={<CheckCircle2 />}
              loading={approve.isPending}
              disabled={!req.company || (!none && count === 0) || limit === 'blocked'}
            >
              {none ? 'Mark as checked' : count === req.changes.length ? 'Apply all changes' : `Apply ${count} of ${req.changes.length}`}
            </Button>
          </>
        }
      >
        <div className="mb-6 space-y-4">
          <SaveError error={approve.error} />
          {!req.company && (
            <Alert tone="danger" title="The company was deleted">
              These changes can’t be applied any more. Reject the request to close it.
            </Alert>
          )}
          <ClientNotes req={req} />
          {company && limit !== 'ok' && (
            <Alert tone={limit === 'blocked' ? 'danger' : 'warning'} title={limit === 'blocked' ? 'Too many contacts to apply' : 'Over the supported users'}>
              {supportedUsersMessage(company.name, company, base, adding).replace('This makes', 'Applying makes')}
              {limit === 'blocked' && ' Untick some new contacts, or tick removals.'}
            </Alert>
          )}
          {none ? (
            <Alert tone="success" title="No changes">
              The client confirmed their details are up to date. Mark the request as checked to close it.
            </Alert>
          ) : (
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <p className="text-[12.5px] text-muted">
                {req.changes.length} {req.changes.length === 1 ? 'change' : 'changes'} compared with the helpdesk now. Untick anything you don’t want to apply.
              </p>
              <span className="flex gap-1 sm:ml-auto">
                <Button size="sm" variant="ghost" onClick={() => setSelected(new Set(applicable))}>
                  Select all
                </Button>
                <Button size="sm" variant="ghost" onClick={() => setSelected(new Set())}>
                  Clear
                </Button>
              </span>
            </div>
          )}
        </div>
        <ChangeList changes={req.changes} mode={{ kind: 'select', selected, onToggle: toggle }} />
        <div className="mt-6 space-y-3">
          {req.company && (
            <Link
              href={`/companies/${req.company.id}`}
              target="_blank"
              className="inline-flex items-center gap-1.5 text-[12.5px] font-semibold text-primary hover:underline"
            >
              <Building2 aria-hidden className="size-3.5" />
              Open {req.company.name}
            </Link>
          )}
          <RequestMeta req={req} />
        </div>
      </Drawer>
      <ConfirmDialog
        open={rejecting}
        tone="danger"
        title={`Reject ${req.reference}?`}
        description="Nothing changes. The reason is for your team only; the client is not notified."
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
            placeholder="e.g. Confirmed by phone that the old number is still correct"
            autoFocus
          />
        </Field>
        <SaveError error={reject.error} />
      </ConfirmDialog>
    </>
  );
}

function DecidedUpdate({ req, onClose }: { req: ClientUpdateRequest; onClose: () => void }) {
  const status = SUBMISSION_STATUS[req.status];
  const approved = req.status === 'approved';
  return (
    <Drawer
      open
      onClose={onClose}
      size="lg"
      title={`${req.reference}: ${req.company?.name ?? req.companyName}`}
      description={<SentLine req={req} />}
      footer={<Button onClick={onClose}>Close</Button>}
    >
      <div className="mb-6 space-y-4">
        <div className="flex flex-wrap items-center gap-2">
          <Badge tone={status.tone} dot>
            {status.label}
          </Badge>
          <span className="text-[12.5px] text-muted">
            by {req.decidedBy?.name ?? 'an agent'}
            {req.decidedAt ? ` on ${formatDateTime(req.decidedAt)}` : ''}
          </span>
        </div>
        {approved && (
          <p className="text-[12.5px] text-muted">
            {req.changes.length === 0
              ? 'The client confirmed their details without changes.'
              : `${req.applied.length} of ${req.changes.length} ${req.changes.length === 1 ? 'change was' : 'changes were'} applied. Values show the helpdesk at the time of the decision.`}
          </p>
        )}
        {req.status === 'rejected' && req.rejectReason && (
          <Alert tone="info" title="Reason (internal)">
            {req.rejectReason}
          </Alert>
        )}
        <ClientNotes req={req} />
      </div>
      <ChangeList changes={req.changes} mode={{ kind: 'view', applied: approved ? new Set(req.applied) : null }} />
      <div className="mt-6">
        <RequestMeta req={req} />
      </div>
    </Drawer>
  );
}
