'use client';

import { COMPANY_STATUS_LABELS, dateInZone, deleteCompanyPhrase, formatPlanDate, queryKeys, type Company, type CompanyStatus } from '@helpdesk/api';
import { Badge, ConfirmDialog, Field, Input, Menu, type MenuItem, type Tone } from '@helpdesk/ui';
import { CirclePause, CirclePlay, FilePen, MoreHorizontal, Pencil, Send, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { CreateUpdateLinkDrawer } from '@/components/client-updates/link-drawer';
import { CreateLinkDrawer } from '@/components/onboarding/link-drawer';
import { api } from '@/lib/api';
import { useCan, useMe } from '@/lib/auth';
import { useApiMutation } from '@/lib/queries';
import { useNow } from '@/lib/use-now';

const STATUS_TONE: Record<CompanyStatus, Tone> = { active: 'green', inactive: 'gray', expired: 'red' };

/** Active, Inactive or Plan expired */
export function CompanyStatusBadge({ status, size }: { status: CompanyStatus; size?: 'sm' | 'md' }) {
  return (
    <Badge tone={STATUS_TONE[status]} dot size={size}>
      {COMPANY_STATUS_LABELS[status]}
    </Badge>
  );
}

/** One line on why a company can't raise tickets, or null while it is active */
export function companyBlockedNote(c: Company): string | null {
  if (c.status === 'inactive') return 'Inactive: no new tickets for this company or its contacts until it is activated again.';
  if (c.status === 'expired')
    return `Plan expired on ${formatPlanDate(c.planExpiresOn!)}: no new tickets for this company or its contacts until the plan is renewed (edit the expiry date).`;
  return null;
}

/**
 * Edit, activate / deactivate and delete for one company: the menu items plus the dialogs they open.
 * Delete is for Super Admins only and needs the typed phrase "sudo delete <company name>".
 */
export function useCompanyActions({ onEdit, onDeleted }: { onEdit: (c: Company) => void; onDeleted?: (c: Company) => void }) {
  const can = useCan();
  const me = useMe();
  const superAdmin = me.roleId === 'role_super_admin';
  const now = useNow();
  const [toggling, setToggling] = useState<Company | null>(null);
  const [reason, setReason] = useState('');
  const [deleting, setDeleting] = useState<Company | null>(null);
  const [typed, setTyped] = useState('');
  const [requesting, setRequesting] = useState<Company | null>(null);
  const [onboarding, setOnboarding] = useState<Company | null>(null);

  const invalidate = [queryKeys.companies.all, queryKeys.contacts.all];
  const setActive = useApiMutation(
    (v: { c: Company; active: boolean }) => api.companies.setActive(v.c.id, { active: v.active, reason: reason.trim() || null }),
    {
      invalidate,
      success: (c) =>
        c.active ? `${c.name} activated${c.status === 'expired' ? '. Its plan has expired: renew it to allow new tickets.' : ''}` : `${c.name} deactivated`,
      onSuccess: () => {
        setToggling(null);
        setReason('');
      },
    },
  );
  const remove = useApiMutation((c: Company) => api.companies.remove(c.id, { confirm: typed }), {
    invalidate: [...invalidate, queryKeys.tickets.all, queryKeys.canned, queryKeys.views],
    success: (r) =>
      `Company deleted. ${r.contactsUnlinked} ${r.contactsUnlinked === 1 ? 'contact' : 'contacts'} and ${r.ticketsKept} ${r.ticketsKept === 1 ? 'ticket' : 'tickets'} kept without a company.`,
    onSuccess: (_r, c) => {
      setDeleting(null);
      setTyped('');
      onDeleted?.(c);
    },
  });

  const itemsFor = (c: Company): MenuItem[] => {
    if (!can('clients.manage')) return [];
    const items: MenuItem[] = [
      { key: 'edit', label: 'Edit', icon: <Pencil />, onSelect: () => onEdit(c) },
      {
        key: 'onboarding-link',
        label: 'Send onboarding link',
        description: 'The client completes details and adds contacts',
        icon: <Send />,
        onSelect: () => setOnboarding(c),
      },
      {
        key: 'request-update',
        label: 'Request details update',
        description: 'Send the client a link to check their details',
        icon: <FilePen />,
        onSelect: () => setRequesting(c),
      },
    ];
    items.push(
      c.active
        ? {
            key: 'deactivate',
            label: 'Deactivate',
            description: 'Stop new tickets from this company',
            icon: <CirclePause />,
            onSelect: () => setToggling(c),
          }
        : { key: 'activate', label: 'Activate', description: 'Allow new tickets again', icon: <CirclePlay />, onSelect: () => setToggling(c) },
    );
    if (superAdmin) items.push({ key: 'delete', label: 'Delete', icon: <Trash2 />, danger: true, onSelect: () => setDeleting(c) });
    return items;
  };

  const phrase = deleting ? deleteCompanyPhrase(deleting.name) : '';
  const dialogs = (
    <>
      {requesting && <CreateUpdateLinkDrawer company={requesting} onClose={() => setRequesting(null)} />}
      {onboarding && <CreateLinkDrawer company={onboarding} onClose={() => setOnboarding(null)} />}
      <ConfirmDialog
        open={toggling !== null}
        tone={toggling?.active ? 'danger' : 'primary'}
        title={toggling?.active ? `Deactivate ${toggling.name}?` : `Activate ${toggling?.name ?? ''}?`}
        description={
          toggling?.active
            ? `No new tickets can be raised for ${toggling.name} or its ${toggling.contactCount} ${toggling.contactCount === 1 ? 'contact' : 'contacts'}, from any channel. Its ${toggling.openTicketCount} open ${toggling.openTicketCount === 1 ? 'ticket stays' : 'tickets stay'} open and can still be worked on.`
            : toggling?.planExpiresOn && toggling.planExpiresOn < dateInZone(now, toggling.timeZone)
              ? `The plan expired on ${formatPlanDate(toggling.planExpiresOn)}, so tickets stay blocked until you renew it by editing the expiry date.`
              : 'The company and its contacts can raise new tickets again.'
        }
        confirmLabel={toggling?.active ? 'Deactivate' : 'Activate'}
        busy={setActive.isPending}
        onConfirm={() => toggling && setActive.mutate({ c: toggling, active: !toggling.active })}
        onCancel={() => {
          setToggling(null);
          setReason('');
        }}
      >
        {toggling?.active && (
          <Field label="Reason (optional)" hint="Shown on the company page." className="mt-4">
            <Input value={reason} maxLength={200} onChange={(e) => setReason(e.target.value)} placeholder="e.g. Contract not renewed" />
          </Field>
        )}
      </ConfirmDialog>
      <ConfirmDialog
        open={deleting !== null}
        title={`Delete ${deleting?.name ?? ''}?`}
        description={`This can’t be undone. Its ${deleting?.contactCount ?? 0} contacts are kept without a company, and its tickets keep their full history without a company. Canned responses written only for this company are deleted.`}
        confirmLabel="Delete company"
        busy={remove.isPending}
        onConfirm={() => deleting && typed === phrase && remove.mutate(deleting)}
        onCancel={() => {
          setDeleting(null);
          setTyped('');
        }}
        confirmDisabled={typed !== phrase}
      >
        <Field label={`Type “${phrase}” to confirm`} className="mt-4">
          <Input value={typed} onChange={(e) => setTyped(e.target.value)} autoFocus autoComplete="off" spellCheck={false} placeholder={phrase} />
        </Field>
      </ConfirmDialog>
    </>
  );

  return { itemsFor, dialogs };
}

/** The "…" button for a company row or page */
export function CompanyMenu({ company, items }: { company: Company; items: MenuItem[] }) {
  if (!items.length) return null;
  return (
    <Menu
      width={250}
      trigger={(props) => (
        <button
          type="button"
          {...props}
          aria-label={`Actions for ${company.name}`}
          className="grid size-8 shrink-0 place-items-center rounded-md text-muted hover:bg-primary-50 hover:text-primary"
        >
          <MoreHorizontal aria-hidden className="size-4" />
        </button>
      )}
      items={items}
    />
  );
}
