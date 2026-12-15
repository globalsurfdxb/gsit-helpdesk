'use client';

import { COMPANY_STATUS_LABELS, COMPANY_STATUSES, formatPlanDate, type Company, type CompanyStatus } from '@helpdesk/api';
import { Badge, Button, Card, Chip, Dropdown, EmptyState, PageHeader, SearchInput, Table, TableSkeleton, TD, TH, THead, TR } from '@helpdesk/ui';
import { Building2, Crown, Plus } from 'lucide-react';
import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useState } from 'react';
import { CompanyMenu, CompanyStatusBadge, useCompanyActions } from '@/components/clients/company-actions';
import { CompanyDrawer } from '@/components/clients/company-drawer';
import { LoadError } from '@/components/common/bits';
import { useDebounced } from '@/components/common/form-state';
import { VipBadge } from '@/components/tickets/ticket-badges';
import { useCan } from '@/lib/auth';
import { useCompanies, usePlans } from '@/lib/queries';

const NO_PLAN = 'none';

export default function CompaniesPage() {
  // The plan filter lives in the URL (?planId=), linked from Settings → Plans
  return (
    <Suspense>
      <Companies />
    </Suspense>
  );
}

function Companies() {
  const can = useCan();
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const planId = params.get('planId') || null;
  const [search, setSearch] = useState('');
  const [vipOnly, setVipOnly] = useState(false);
  const [status, setStatus] = useState<CompanyStatus | null>(null);
  // ?new=1 opens the New company form (e.g. from "Create onboarding link", which needs the company first)
  const [editing, setEditing] = useState<Company | 'new' | null>(() => (params.get('new') === '1' && can('clients.manage') ? 'new' : null));
  const q = useDebounced(search.trim());
  const plans = usePlans();
  const companies = useCompanies({
    q: q || undefined,
    vipOnly: vipOnly || undefined,
    planId: planId ?? undefined,
    status: status ?? undefined,
  });
  const list = companies.data ?? [];
  const filtered = Boolean(q || vipOnly || planId || status);
  const actions = useCompanyActions({ onEdit: setEditing });
  const setPlan = (id: string | null) => router.replace(id ? `${pathname}?planId=${encodeURIComponent(id)}` : pathname, { scroll: false });

  return (
    <>
      <PageHeader
        title="Companies"
        description="Client organisations with their plan, SLA policy, email domains and VIP status."
        actions={
          can('clients.manage') && (
            <Button variant="primary" icon={<Plus />} onClick={() => setEditing('new')}>
              New company
            </Button>
          )
        }
      />
      <Card>
        <div className="flex flex-wrap items-center gap-2.5 border-b border-line-soft px-[18px] py-3.5">
          <SearchInput label="Search companies" placeholder="Search by name or domain" value={search} onValueChange={setSearch} className="w-full sm:w-80" />
          <Dropdown
            aria-label="Filter by plan"
            size="sm"
            className="w-52"
            noneLabel="All plans"
            value={planId}
            onChange={setPlan}
            options={[
              ...(plans.data ?? []).map((p) => ({
                value: p.id,
                label: p.name,
                description: p.archived ? 'Archived' : undefined,
              })),
              { value: NO_PLAN, label: 'No plan' },
            ]}
          />
          <Dropdown
            aria-label="Filter by status"
            size="sm"
            className="w-44"
            noneLabel="All statuses"
            value={status}
            onChange={(v) => setStatus(v as CompanyStatus | null)}
            options={COMPANY_STATUSES.map((s) => ({ value: s, label: COMPANY_STATUS_LABELS[s] }))}
          />
          <Chip active={vipOnly} onClick={() => setVipOnly((x) => !x)} icon={<Crown />}>
            VIP only
          </Chip>
          <p className="ml-auto text-[12.5px] text-muted" aria-live="polite">
            {companies.data ? `${list.length} ${list.length === 1 ? 'company' : 'companies'}` : ''}
          </p>
        </div>
        {companies.isPending ? (
          <TableSkeleton label="Loading companies" columns={8} />
        ) : companies.isError ? (
          <div className="p-5">
            <LoadError error={companies.error} onRetry={() => companies.refetch()} />
          </div>
        ) : list.length === 0 ? (
          <EmptyState
            icon={Building2}
            title={filtered ? 'No companies match' : 'No companies yet'}
            description={filtered ? 'Try another search, or clear the plan, status and VIP filters.' : 'Add your first client company.'}
          />
        ) : (
          <Table>
            <THead>
              <tr>
                <TH>Company</TH>
                <TH className="hidden text-right sm:table-cell">Contacts</TH>
                <TH className="text-right">Open tickets</TH>
                <TH className="hidden md:table-cell">Plan</TH>
                <TH className="hidden xl:table-cell">SLA policy</TH>
                <TH>Status</TH>
                <TH className="hidden lg:table-cell">Phone</TH>
                <TH className="w-12">
                  <span className="sr-only">Actions</span>
                </TH>
              </tr>
            </THead>
            <tbody>
              {list.map((c) => (
                <TR key={c.id}>
                  <TD>
                    <div className="flex items-center gap-2">
                      <Link href={`/companies/${c.id}`} className="font-semibold text-heading hover:text-primary hover:underline">
                        {c.name}
                      </Link>
                      {c.vip && <VipBadge />}
                    </div>
                    {c.domains.length > 0 && <p className="text-[12px] text-muted">{c.domains.join(', ')}</p>}
                    <p className="text-[12px] text-muted md:hidden">
                      {c.supportedUsers ? `${c.contactCount} of ${c.supportedUsers} users` : `${c.contactCount} contacts`} · {c.planName ?? 'No plan'}
                    </p>
                  </TD>
                  <TD className="hidden text-right whitespace-nowrap tabular-nums sm:table-cell">
                    <span className={c.supportedUsers !== null && c.contactCount > c.supportedUsers ? 'font-semibold text-danger-700' : undefined}>
                      {c.contactCount}
                    </span>
                    {c.supportedUsers !== null && (
                      <span className="text-muted" title={`${c.supportedUsers} supported users`}>
                        {' '}
                        / {c.supportedUsers}
                      </span>
                    )}
                  </TD>
                  <TD className="text-right tabular-nums">
                    {c.openTicketCount > 0 ? (
                      <Link href={`/tickets?companyIds=${c.id}`} className="font-semibold text-primary hover:underline">
                        {c.openTicketCount}
                      </Link>
                    ) : (
                      <span className="text-faint">0</span>
                    )}
                  </TD>
                  <TD className="hidden md:table-cell">
                    {c.planName ? (
                      <span className="inline-flex items-center gap-1.5">
                        {c.planName}
                        {c.planArchived && <Badge size="sm">Archived</Badge>}
                      </span>
                    ) : (
                      <span className="text-faint">No plan</span>
                    )}
                    {c.planExpiresOn && (
                      <p className={c.status === 'expired' ? 'text-[12px] font-semibold text-danger' : 'text-[12px] text-muted'}>
                        {c.status === 'expired' ? 'Expired' : 'Until'} {formatPlanDate(c.planExpiresOn)}
                      </p>
                    )}
                  </TD>
                  <TD className="hidden xl:table-cell">
                    {c.slaPolicyName}
                    {c.slaSource === 'override' && <span className="ml-1.5 text-[12px] text-muted">(override)</span>}
                  </TD>
                  <TD>
                    <CompanyStatusBadge status={c.status} size="sm" />
                  </TD>
                  <TD className="hidden whitespace-nowrap text-muted lg:table-cell">{c.phone ?? '—'}</TD>
                  <TD className="text-right">
                    <CompanyMenu company={c} items={actions.itemsFor(c)} />
                  </TD>
                </TR>
              ))}
            </tbody>
          </Table>
        )}
      </Card>
      {actions.dialogs}
      {editing && (
        <CompanyDrawer
          company={editing === 'new' ? null : editing}
          onClose={() => {
            setEditing(null);
            // Drop ?new=1 so a reload doesn't open the form again
            if (params.get('new')) {
              const q = new URLSearchParams(params.toString());
              q.delete('new');
              router.replace(q.size ? `${pathname}?${q}` : pathname, { scroll: false });
            }
          }}
        />
      )}
    </>
  );
}
