'use client';

import type { Contact } from '@helpdesk/api';
import { Avatar, Button, Card, Chip, Combobox, EmptyState, IconButton, PageHeader, SearchInput, Table, TableSkeleton, TD, TH, THead, TR } from '@helpdesk/ui';
import { Crown, MessageCircle, Pencil, Phone, Plus, Users } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { ContactDrawer } from '@/components/clients/contact-drawer';
import { LoadError } from '@/components/common/bits';
import { useDebounced } from '@/components/common/form-state';
import { VipBadge } from '@/components/tickets/ticket-badges';
import { useCan } from '@/lib/auth';
import { useCompanies, useContacts } from '@/lib/queries';

export default function ContactsPage() {
  const can = useCan();
  const manage = can('clients.manage');
  const [search, setSearch] = useState('');
  const [vipOnly, setVipOnly] = useState(false);
  const [companyId, setCompanyId] = useState<string | null>(null);
  const [editing, setEditing] = useState<Contact | 'new' | null>(null);
  const q = useDebounced(search.trim());
  const companies = useCompanies();
  const contacts = useContacts({ q: q || undefined, vipOnly: vipOnly || undefined, companyId: companyId ?? undefined });
  const list = contacts.data ?? [];
  const filtered = Boolean(q || vipOnly || companyId);

  return (
    <>
      <PageHeader
        title="Contacts"
        description="People at client companies. Incoming emails and WhatsApp messages are matched to them automatically."
        actions={
          manage && (
            <Button variant="primary" icon={<Plus />} onClick={() => setEditing('new')}>
              New contact
            </Button>
          )
        }
      />
      <Card>
        <div className="flex flex-wrap items-center gap-2.5 border-b border-line-soft px-[18px] py-3.5">
          <SearchInput label="Search contacts" placeholder="Search name, email or phone" value={search} onValueChange={setSearch} className="w-full sm:w-80" />
          <Combobox
            aria-label="Filter by company"
            className="w-full sm:w-60"
            value={companyId}
            onChange={setCompanyId}
            clearable
            noneLabel="All companies"
            options={(companies.data ?? []).map((c) => ({ value: c.id, label: c.name }))}
          />
          <Chip active={vipOnly} onClick={() => setVipOnly((x) => !x)} icon={<Crown />}>
            VIP only
          </Chip>
          <p className="ml-auto text-[12.5px] text-muted" aria-live="polite">
            {contacts.data ? `${list.length} ${list.length === 1 ? 'contact' : 'contacts'}` : ''}
          </p>
        </div>
        {contacts.isPending ? (
          <TableSkeleton label="Loading contacts" columns={5} avatar />
        ) : contacts.isError ? (
          <div className="p-5">
            <LoadError error={contacts.error} onRetry={() => contacts.refetch()} />
          </div>
        ) : list.length === 0 ? (
          <EmptyState
            icon={Users}
            title={filtered ? 'No contacts match' : 'No contacts yet'}
            description={filtered ? 'Try another search or clear the filters.' : 'Contacts are created from incoming emails, or add them here.'}
          />
        ) : (
          <Table>
            <THead>
              <tr>
                <TH>Name</TH>
                <TH className="hidden md:table-cell">Email</TH>
                <TH className="hidden xl:table-cell">Phone / WhatsApp</TH>
                <TH className="hidden lg:table-cell">Company</TH>
                <TH className="text-right">Open</TH>
                {manage && (
                  <TH className="w-12">
                    <span className="sr-only">Actions</span>
                  </TH>
                )}
              </tr>
            </THead>
            <tbody>
              {list.map((p) => (
                <TR key={p.id}>
                  <TD className="max-md:w-full max-md:max-w-0">
                    <div className="flex items-center gap-2.5">
                      <Avatar name={p.name} size={32} />
                      <div className="min-w-0">
                        <p className="flex flex-wrap items-center gap-1.5 font-semibold text-heading">
                          {p.name}
                          {p.effectiveVip && <VipBadge />}
                          {p.effectiveVip && !p.vip && <span className="text-[11px] font-normal text-muted">via company</span>}
                        </p>
                        {p.jobTitle && <p className="text-[12px] text-muted">{p.jobTitle}</p>}
                        {/* Smaller screens: email and company columns are hidden */}
                        {p.email && <p className="truncate text-[12px] text-ink-2 md:hidden">{p.email}</p>}
                        {p.companyName && <p className="text-[12px] text-muted lg:hidden">{p.companyName}</p>}
                      </div>
                    </div>
                  </TD>
                  <TD className="hidden text-ink-2 md:table-cell">
                    {p.email ?? '—'}
                    {p.otherEmails.length > 0 && <p className="text-[11.5px] text-muted">+{p.otherEmails.length} more</p>}
                  </TD>
                  <TD className="hidden whitespace-nowrap text-ink-2 xl:table-cell">
                    {p.phone && (
                      <span className="flex items-center gap-1.5">
                        <Phone className="size-3.5 text-faint" aria-label="Phone" />
                        {p.phone}
                      </span>
                    )}
                    {p.whatsapp && (
                      <span className="flex items-center gap-1.5">
                        <MessageCircle className="size-3.5 text-[#1f9d63]" aria-label="WhatsApp" />
                        {p.whatsapp}
                      </span>
                    )}
                    {!p.phone && !p.whatsapp && '—'}
                  </TD>
                  <TD className="hidden lg:table-cell">
                    {p.companyId && p.companyName ? (
                      <Link href={`/companies/${p.companyId}`} className="text-primary hover:underline">
                        {p.companyName}
                      </Link>
                    ) : (
                      <span className="text-faint">—</span>
                    )}
                  </TD>
                  <TD className="text-right tabular-nums">{p.openTicketCount}</TD>
                  {manage && (
                    <TD>
                      <IconButton label={`Edit ${p.name}`} size="sm" onClick={() => setEditing(p)}>
                        <Pencil />
                      </IconButton>
                    </TD>
                  )}
                </TR>
              ))}
            </tbody>
          </Table>
        )}
      </Card>
      {editing && <ContactDrawer contact={editing === 'new' ? null : editing} onClose={() => setEditing(null)} />}
    </>
  );
}
