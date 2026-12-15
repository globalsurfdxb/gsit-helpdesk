'use client';

import type { Contact } from '@helpdesk/api';
import { Alert, Avatar, Badge, Combobox, Field, Input, Toggle, type ComboOption } from '@helpdesk/ui';
import { Building2, Crown, Mail, Phone, ShieldCheck } from 'lucide-react';
import { useMemo, useState } from 'react';
import { companyBlockedNote } from '@/components/clients/company-actions';
import { useCompany, useContacts } from '@/lib/queries';

export interface NewContact {
  name: string;
  email: string;
  phone: string;
}

interface ContactSectionProps {
  isNew: boolean;
  onIsNewChange: (isNew: boolean) => void;
  contact: Contact | null;
  onContactChange: (contact: Contact | null) => void;
  newContact: NewContact;
  onNewContactChange: (contact: NewContact) => void;
  errors: Record<string, string>;
}

function ContactSummary({ contact }: { contact: Contact }) {
  const company = useCompany(contact.companyId);
  // The server refuses the ticket too; this says so before the agent fills in the rest
  const blocked = company.data ? companyBlockedNote(company.data) : null;
  return (
    <div className="space-y-2">
      {blocked && (
        <Alert tone="danger" title={`${company.data!.name} can’t raise new tickets`}>
          {blocked}
        </Alert>
      )}
      <div className="flex items-start gap-3 rounded-lg border border-line bg-subtle px-4 py-3">
        <Avatar name={contact.name} size={36} />
        <div className="min-w-0 flex-1 space-y-1 text-[12.5px] text-muted">
          <p className="flex flex-wrap items-center gap-2 text-[13.5px] font-bold text-heading">
            {contact.name}
            {contact.effectiveVip && (
              <Badge tone="amber" size="sm" icon={<Crown aria-hidden />}>
                VIP
              </Badge>
            )}
          </p>
          {contact.email && (
            <p className="flex items-center gap-1.5">
              <Mail aria-hidden className="size-3.5" />
              {contact.email}
            </p>
          )}
          {(contact.phone || contact.whatsapp) && (
            <p className="flex items-center gap-1.5">
              <Phone aria-hidden className="size-3.5" />
              {contact.phone ?? contact.whatsapp}
            </p>
          )}
          {contact.companyName && (
            <p className="flex items-center gap-1.5">
              <Building2 aria-hidden className="size-3.5" />
              {contact.companyName}
              {company.data?.vip && <Crown aria-label="VIP company" className="size-3.5 text-warning" />}
            </p>
          )}
          {company.data && (
            <p className="flex items-center gap-1.5">
              <ShieldCheck aria-hidden className="size-3.5" />
              {company.data.planName ? `${company.data.planName} · ` : ''}SLA: {company.data.slaPolicyName}
            </p>
          )}
          <p>
            {contact.openTicketCount} open ticket{contact.openTicketCount === 1 ? '' : 's'}
          </p>
        </div>
      </div>
    </div>
  );
}

/** Pick an existing contact (server search) or enter a new one. */
export function ContactSection({ isNew, onIsNewChange, contact, onContactChange, newContact, onNewContactChange, errors }: ContactSectionProps) {
  const [q, setQ] = useState('');
  const contacts = useContacts({ q: q.trim() || undefined }, !isNew);

  const list = useMemo(() => {
    const found = contacts.data ?? [];
    // Keep the chosen contact selectable while searching for others
    return contact && !found.some((c) => c.id === contact.id) ? [contact, ...found] : found;
  }, [contacts.data, contact]);

  const options = useMemo<ComboOption[]>(
    () =>
      list.map((c) => ({
        value: c.id,
        label: c.name,
        description: [c.email ?? c.phone ?? c.whatsapp, c.companyName].filter(Boolean).join(' · '),
        keywords: `${c.email ?? ''} ${c.phone ?? ''} ${c.whatsapp ?? ''}`,
        leading: c.effectiveVip ? <Crown aria-label="VIP" className="size-3.5 text-warning" /> : <Avatar name={c.name} size={22} />,
      })),
    [list],
  );

  return (
    <div className="space-y-4">
      <Toggle
        label="New contact"
        description="The contact is created with the ticket and linked to a company by email domain."
        checked={isNew}
        onChange={onIsNewChange}
      />
      {isNew ? (
        <div className="grid gap-4 sm:grid-cols-3">
          <Field label="Name" required error={errors['requester.name']}>
            <Input value={newContact.name} onChange={(e) => onNewContactChange({ ...newContact, name: e.target.value })} autoComplete="off" />
          </Field>
          <Field label="Email" error={errors['requester.email']}>
            <Input type="email" value={newContact.email} onChange={(e) => onNewContactChange({ ...newContact, email: e.target.value })} autoComplete="off" />
          </Field>
          <Field label="Phone or WhatsApp" error={errors['requester.phone']}>
            <Input
              type="tel"
              value={newContact.phone}
              onChange={(e) => onNewContactChange({ ...newContact, phone: e.target.value })}
              placeholder="+971 50 123 4567"
            />
          </Field>
        </div>
      ) : (
        <>
          <Field label="Contact" required error={errors.requesterId} hint="Search by name, email, phone or company">
            <Combobox
              options={options}
              value={contact?.id ?? null}
              onChange={(id) => onContactChange(list.find((c) => c.id === id) ?? null)}
              onSearch={setQ}
              placeholder="Search contacts…"
              emptyText={contacts.isFetching ? 'Searching…' : 'No contacts found. Switch on “New contact” to add one.'}
            />
          </Field>
          {contact && <ContactSummary contact={contact} />}
        </>
      )}
    </div>
  );
}
