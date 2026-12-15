'use client';

import { ApiError, formatDate, formatDateTime, formatPlanDate, formatRelative, timeZoneLabel, type Address, type Contact } from '@helpdesk/api';
import {
  Alert,
  Avatar,
  Button,
  buttonClass,
  Card,
  CardBody,
  CardHeader,
  DescriptionItem,
  EmptyState,
  IconButton,
  FieldsSkeleton,
  PageHeader,
  Skeleton,
  SkeletonRegion,
  Table,
  TableSkeleton,
  TD,
  TH,
  THead,
  TR,
} from '@helpdesk/ui';
import { ArrowLeft, Inbox, Pencil, Plus, Users } from 'lucide-react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { useState } from 'react';
import { CompanyMenu, CompanyStatusBadge, companyBlockedNote, useCompanyActions } from '@/components/clients/company-actions';
import { CompanyDrawer } from '@/components/clients/company-drawer';
import { ContactDrawer } from '@/components/clients/contact-drawer';
import { LoadError } from '@/components/common/bits';
import { CompanyPlanCard } from '@/components/plans/company-plan';
import { ErrorPage, NotFoundPage } from '@/components/common/states';
import { PriorityBadge, StatusBadge, VipBadge } from '@/components/tickets/ticket-badges';
import { useCan } from '@/lib/auth';
import { ClientUpdateNotice } from '@/components/client-updates/company-notice';
import { onboardingRequestHref } from '@/lib/nav';
import { useCompany, useContacts, useTicketList } from '@/lib/queries';
import { useNow } from '@/lib/use-now';

function formatAddress(a: Address) {
  return [a.line1, a.line2, [a.city, a.state].filter(Boolean).join(', '), [a.country, a.postalCode].filter(Boolean).join(' ')].filter(Boolean);
}

export default function CompanyPage() {
  const { id } = useParams<{ id: string }>();
  const can = useCan();
  const now = useNow();
  const company = useCompany(id);
  const contacts = useContacts({ companyId: id });
  const tickets = useTicketList({
    companyIds: [id],
    pageSize: 10,
    sort: 'lastActivityAt',
    order: 'desc',
  });
  const [editCompany, setEditCompany] = useState(false);
  const [editContact, setEditContact] = useState<Contact | 'new' | null>(null);
  const manage = can('clients.manage');
  const router = useRouter();
  const actions = useCompanyActions({ onEdit: () => setEditCompany(true), onDeleted: () => router.replace('/companies') });

  if (company.isPending) return <CompanySkeleton />;
  if (company.isError)
    return company.error instanceof ApiError && company.error.status === 404 ? (
      <NotFoundPage title="Company not found" description="It may have been removed, or the link is wrong." href="/companies" hrefLabel="Back to companies" />
    ) : (
      <ErrorPage title="The company could not be loaded" onRetry={() => company.refetch()} />
    );
  const c = company.data;
  const address = formatAddress(c.address);

  return (
    <>
      <Link href="/companies" className="mb-3 inline-flex items-center gap-1.5 text-[12.5px] font-semibold text-muted hover:text-primary">
        <ArrowLeft className="size-4" aria-hidden />
        Companies
      </Link>
      <PageHeader
        title={
          <span className="inline-flex flex-wrap items-center gap-2.5">
            {c.name}
            {c.vip && <VipBadge size="md" label="VIP company" />}
            <CompanyStatusBadge status={c.status} />
          </span>
        }
        description={`${c.planName ?? 'No plan'} · ${c.slaPolicyName} SLA · ${c.supportedUsers ? `${c.contactCount} of ${c.supportedUsers} supported users` : `${c.contactCount} contacts`} · ${c.openTicketCount} open tickets`}
        actions={
          manage && (
            <div className="flex items-center gap-1.5">
              <Button icon={<Pencil />} onClick={() => setEditCompany(true)}>
                Edit company
              </Button>
              <CompanyMenu company={c} items={actions.itemsFor(c).filter((i) => i.key !== 'edit')} />
            </div>
          )
        }
      />
      {companyBlockedNote(c) && (
        <Alert tone={c.status === 'expired' ? 'danger' : 'warning'} className="mb-5">
          {companyBlockedNote(c)}
          {c.status === 'inactive' && c.statusChange && !c.statusChange.active && (
            <span className="block text-[12px] opacity-90">
              Deactivated by {c.statusChange.byName} on {formatDateTime(c.statusChange.at)}
              {c.statusChange.reason ? `: ${c.statusChange.reason}` : ''}
            </span>
          )}
        </Alert>
      )}
      {manage && <ClientUpdateNotice companyId={c.id} />}
      {actions.dialogs}

      <div className="grid gap-5 xl:grid-cols-[360px_1fr] 2xl:grid-cols-[420px_1fr]">
        <Card className="self-start">
          <CardHeader title="Details" />
          <CardBody>
            <dl className="space-y-4">
              <DescriptionItem label="Email domains">{c.domains.length ? c.domains.join(', ') : '—'}</DescriptionItem>
              <DescriptionItem label="Phone">{c.phone ?? '—'}</DescriptionItem>
              <DescriptionItem label="Website">
                {c.website ? (
                  <a href={c.website} target="_blank" rel="noreferrer" className="text-primary hover:underline">
                    {c.website.replace(/^https?:\/\//, '')}
                  </a>
                ) : (
                  '—'
                )}
              </DescriptionItem>
              <DescriptionItem label="Address">
                {address.length ? (
                  <address className="not-italic">
                    {address.map((line) => (
                      <span key={line} className="block">
                        {line}
                      </span>
                    ))}
                  </address>
                ) : (
                  '—'
                )}
              </DescriptionItem>
              <DescriptionItem label="Plan">{c.planName ?? 'No plan'}</DescriptionItem>
              {c.planId && (
                <DescriptionItem label="Plan term">
                  {c.planStartsOn ? formatPlanDate(c.planStartsOn) : 'No start date'} – {c.planExpiresOn ? formatPlanDate(c.planExpiresOn) : 'no end date'}
                </DescriptionItem>
              )}
              <DescriptionItem label="SLA policy">{c.slaPolicyName}</DescriptionItem>
              <DescriptionItem label="Time zone">{timeZoneLabel(c.timeZone)}</DescriptionItem>
              <DescriptionItem label="Notes">
                <span className="whitespace-pre-line">{c.notes ?? '—'}</span>
              </DescriptionItem>
              {c.onboarding && (
                <DescriptionItem label="Source">
                  Created from onboarding request{' '}
                  {manage ? (
                    <Link href={onboardingRequestHref(c.onboarding.submissionId)} className="font-semibold text-primary hover:underline">
                      {c.onboarding.reference}
                    </Link>
                  ) : (
                    <span className="font-semibold">{c.onboarding.reference}</span>
                  )}
                  , approved by {c.onboarding.approvedBy} on{' '}
                  <time dateTime={c.onboarding.approvedAt} title={formatDateTime(c.onboarding.approvedAt)}>
                    {formatDate(c.onboarding.approvedAt)}
                  </time>
                  .
                </DescriptionItem>
              )}
            </dl>
          </CardBody>
        </Card>

        <div className="min-w-0 space-y-5">
          <CompanyPlanCard company={c} onChange={manage ? () => setEditCompany(true) : undefined} />
          <Card>
            <CardHeader
              title="Contacts"
              description="Members of this company who can raise tickets."
              actions={
                manage && (
                  <Button size="sm" icon={<Plus />} onClick={() => setEditContact('new')}>
                    Add contact
                  </Button>
                )
              }
            />
            {contacts.isPending ? (
              <TableSkeleton label="Loading contacts" columns={4} rows={3} avatar />
            ) : contacts.isError ? (
              <div className="p-5">
                <LoadError error={contacts.error} onRetry={() => contacts.refetch()} />
              </div>
            ) : contacts.data.length === 0 ? (
              <EmptyState icon={Users} title="No contacts yet" description="Add the people who contact support for this company." />
            ) : (
              <Table>
                <THead>
                  <tr>
                    <TH>Name</TH>
                    <TH className="hidden md:table-cell">Email</TH>
                    <TH className="hidden xl:table-cell">Phone / WhatsApp</TH>
                    <TH className="text-right">Open</TH>
                    {manage && (
                      <TH className="w-12">
                        <span className="sr-only">Actions</span>
                      </TH>
                    )}
                  </tr>
                </THead>
                <tbody>
                  {contacts.data.map((p) => (
                    <TR key={p.id}>
                      <TD className="max-md:w-full max-md:max-w-0">
                        <div className="flex items-center gap-2.5">
                          <Avatar name={p.name} size={30} />
                          <div className="min-w-0">
                            <p className="flex items-center gap-1.5 font-semibold text-heading">
                              {p.name}
                              {p.vip && <VipBadge />}
                            </p>
                            {p.jobTitle && <p className="text-[12px] text-muted">{p.jobTitle}</p>}
                            {p.email && <p className="truncate text-[12px] text-ink-2 md:hidden">{p.email}</p>}
                          </div>
                        </div>
                      </TD>
                      <TD className="hidden text-ink-2 md:table-cell">{p.email ?? '—'}</TD>
                      <TD className="hidden whitespace-nowrap text-ink-2 xl:table-cell">{p.phone ?? p.whatsapp ?? '—'}</TD>
                      <TD className="text-right tabular-nums">{p.openTicketCount}</TD>
                      {manage && (
                        <TD>
                          <IconButton label={`Edit ${p.name}`} size="sm" onClick={() => setEditContact(p)}>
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

          <Card>
            <CardHeader
              title="Recent tickets"
              actions={
                <Link href={`/tickets?companyIds=${c.id}`} className={buttonClass({ size: 'sm' })}>
                  View all
                </Link>
              }
            />
            {tickets.isPending ? (
              <TableSkeleton label="Loading tickets" columns={5} rows={4} />
            ) : tickets.isError ? (
              <div className="p-5">
                <LoadError error={tickets.error} onRetry={() => tickets.refetch()} />
              </div>
            ) : tickets.data.items.length === 0 ? (
              <EmptyState icon={Inbox} title="No tickets yet" description="Tickets from this company will appear here." />
            ) : (
              <Table>
                <THead>
                  <tr>
                    <TH>Ticket</TH>
                    <TH>Status</TH>
                    <TH className="hidden sm:table-cell">Priority</TH>
                    <TH className="hidden lg:table-cell">Agent</TH>
                    <TH className="hidden md:table-cell">Last activity</TH>
                  </tr>
                </THead>
                <tbody>
                  {tickets.data.items.map((t) => (
                    <TR key={t.id}>
                      <TD className="w-full max-w-0">
                        <Link href={`/tickets/${t.id}`} className="group block min-w-0">
                          <span className="text-[12px] font-semibold text-muted">{t.displayId}</span>
                          <span className="block truncate font-semibold text-heading group-hover:text-primary group-hover:underline">{t.subject}</span>
                        </Link>
                      </TD>
                      <TD>
                        <StatusBadge status={t.status} size="sm" />
                      </TD>
                      <TD className="hidden sm:table-cell">
                        <PriorityBadge priority={t.priority} size="sm" />
                      </TD>
                      <TD className="hidden whitespace-nowrap text-ink-2 lg:table-cell">
                        {t.assignee?.name ?? <span className="text-faint">Unassigned</span>}
                      </TD>
                      <TD className="hidden whitespace-nowrap text-muted md:table-cell">{formatRelative(t.lastActivityAt, now)}</TD>
                    </TR>
                  ))}
                </tbody>
              </Table>
            )}
          </Card>
        </div>
      </div>

      {editCompany && <CompanyDrawer company={c} onClose={() => setEditCompany(false)} />}
      {editContact && <ContactDrawer contact={editContact === 'new' ? null : editContact} companyId={c.id} onClose={() => setEditContact(null)} />}
    </>
  );
}

function CompanySkeleton() {
  return (
    <SkeletonRegion label="Loading company">
      <Skeleton className="h-3 w-24" />
      <Skeleton className="mt-4 h-7 w-64" />
      <Skeleton className="mt-2.5 mb-6 h-3 w-48" />
      <div className="grid gap-5 xl:grid-cols-[360px_1fr] 2xl:grid-cols-[420px_1fr]">
        <div className="self-start rounded-lg border border-line bg-surface p-5 shadow-card">
          <FieldsSkeleton fields={4} />
        </div>
        <div className="space-y-5">
          {[0, 1].map((i) => (
            <div key={i} className="rounded-lg border border-line bg-surface p-5 shadow-card">
              <Skeleton className="h-3.5 w-32" />
              <div className="mt-5 space-y-3">
                <Skeleton className="h-3 w-full" />
                <Skeleton className="h-3 w-5/6" />
                <Skeleton className="h-3 w-2/3" />
              </div>
            </div>
          ))}
        </div>
      </div>
    </SkeletonRegion>
  );
}
