'use client';

import {
  formatDate,
  formatDateTime,
  formatRelative,
  queryKeys,
  type ClientUpdateLink,
  type ClientUpdateLinkCreated,
  type ClientUpdateRequestStatus,
} from '@helpdesk/api';
import {
  Badge,
  Button,
  Card,
  ConfirmDialog,
  EmptyState,
  IconButton,
  Menu,
  PageHeader,
  Table,
  TableSkeleton,
  TabPanel,
  Tabs,
  TD,
  TH,
  THead,
  TR,
  type MenuItem,
} from '@helpdesk/ui';
import { Ban, ClipboardCheck, FilePen, FileText, Link2, MoreHorizontal, RefreshCw } from 'lucide-react';
import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useState } from 'react';
import { CreateUpdateLinkDrawer, UpdateLinkReadyDialog } from '@/components/client-updates/link-drawer';
import { changeSummary, UpdateReviewDrawer } from '@/components/client-updates/review-drawer';
import { LoadError, PermissionGate, SegmentedRadio } from '@/components/common/bits';
import { SUBMISSION_STATUS } from '@/components/onboarding/review-drawer';
import { api } from '@/lib/api';
import { useApiMutation, useClientUpdateLinks, useClientUpdateRequests } from '@/lib/queries';
import { useNow } from '@/lib/use-now';

type Tab = 'requests' | 'links';
type Filter = ClientUpdateRequestStatus | 'all';
const TAB_ID = 'client-updates';

const LINK_STATUS = {
  active: { label: 'Active', tone: 'blue' },
  submitted: { label: 'Submitted', tone: 'green' },
  expired: { label: 'Expired', tone: 'gray' },
  revoked: { label: 'Revoked', tone: 'red' },
} as const;

function ClientUpdates() {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  // ?request=<id> opens a request (links from notifications); ?tab=links shows the links
  const openId = params.get('request');
  const tab: Tab = params.get('tab') === 'links' ? 'links' : 'requests';
  const setParams = (next: { tab?: Tab; request?: string | null }) => {
    const q = new URLSearchParams(params.toString());
    if (next.tab !== undefined) {
      if (next.tab === 'links') q.set('tab', 'links');
      else q.delete('tab');
    }
    if (next.request !== undefined) {
      if (next.request) q.set('request', next.request);
      else q.delete('request');
    }
    const s = q.toString();
    router.replace(s ? `${pathname}?${s}` : pathname, { scroll: false });
  };

  const [filter, setFilter] = useState<Filter>('pending');
  const [creating, setCreating] = useState(false);
  const pending = useClientUpdateRequests({ status: 'pending' });
  const links = useClientUpdateLinks();
  const activeLinks = links.data?.filter((l) => l.status === 'active').length;

  return (
    <>
      <PageHeader
        title="Client updates"
        description="Send an existing client their current company details and contacts to check. Their changes wait here; nothing changes until you approve them."
        actions={
          <Button variant="primary" icon={<FilePen />} onClick={() => setCreating(true)}>
            Request details update
          </Button>
        }
      />
      <Tabs
        label="Client updates"
        idBase={TAB_ID}
        className="mb-4"
        value={tab}
        onChange={(t) => setParams({ tab: t })}
        items={[
          { key: 'requests', label: 'Requests', count: pending.data?.pendingCount || undefined },
          { key: 'links', label: 'Links', count: activeLinks || undefined },
        ]}
      />
      <TabPanel idBase={TAB_ID} tabKey={tab}>
        {tab === 'requests' ? (
          <Requests filter={filter} onFilter={setFilter} onOpen={(id) => setParams({ request: id })} />
        ) : (
          <Links onOpenRequest={(id) => setParams({ request: id })} onCreate={() => setCreating(true)} />
        )}
      </TabPanel>
      {creating && <CreateUpdateLinkDrawer onClose={() => setCreating(false)} />}
      {openId && <UpdateReviewDrawer requestId={openId} onClose={() => setParams({ request: null })} />}
    </>
  );
}

function Requests({ filter, onFilter, onOpen }: { filter: Filter; onFilter: (f: Filter) => void; onOpen: (id: string) => void }) {
  const now = useNow(60_000);
  const list = useClientUpdateRequests(filter === 'all' ? {} : { status: filter });
  const items = list.data?.items ?? [];

  return (
    <Card>
      <div className="flex flex-wrap items-center gap-3 border-b border-line-soft px-[18px] py-3">
        <SegmentedRadio
          legend="Show"
          hideLegend
          name="update-filter"
          size="sm"
          value={filter}
          onChange={onFilter}
          options={[
            { value: 'pending', label: 'Pending' },
            { value: 'approved', label: 'Approved' },
            { value: 'rejected', label: 'Rejected' },
            { value: 'all', label: 'All' },
          ]}
        />
        <p className="ml-auto text-[12.5px] text-muted" aria-live="polite">
          {list.data ? `${items.length} ${items.length === 1 ? 'request' : 'requests'}` : ''}
        </p>
      </div>
      {list.isPending ? (
        <TableSkeleton label="Loading requests" columns={5} />
      ) : list.isError ? (
        <div className="p-5">
          <LoadError error={list.error} onRetry={() => list.refetch()} />
        </div>
      ) : items.length === 0 ? (
        <EmptyState
          icon={ClipboardCheck}
          title={filter === 'pending' ? 'No changes waiting' : 'No requests here'}
          description={filter === 'pending' ? 'When a client sends back their checked details, the changes appear here for review.' : 'Try another filter.'}
        />
      ) : (
        <Table>
          <THead>
            <tr>
              <TH>Company</TH>
              <TH className="hidden md:table-cell">Changes</TH>
              <TH className="hidden sm:table-cell">Submitted</TH>
              <TH>Status</TH>
              <TH className="hidden lg:table-cell">Decided by</TH>
            </tr>
          </THead>
          <tbody>
            {items.map((r) => {
              const status = SUBMISSION_STATUS[r.status];
              return (
                <TR key={r.id} className="relative cursor-pointer">
                  <TD>
                    <button
                      type="button"
                      onClick={() => onOpen(r.id)}
                      className="text-left font-semibold text-heading after:absolute after:inset-0 hover:text-primary hover:underline"
                    >
                      {r.company?.name ?? r.companyName}
                    </button>
                    <p className="text-[12px] text-muted tabular-nums">
                      {r.reference}
                      <span className="md:hidden"> · {changeSummary(r.changes)}</span>
                    </p>
                  </TD>
                  <TD className="hidden text-muted md:table-cell">{changeSummary(r.changes)}</TD>
                  <TD className="hidden whitespace-nowrap text-muted sm:table-cell" title={formatDateTime(r.submittedAt)}>
                    {formatRelative(r.submittedAt, now)}
                  </TD>
                  <TD>
                    <Badge tone={status.tone} dot size="sm">
                      {status.label}
                    </Badge>
                  </TD>
                  <TD className="hidden text-muted lg:table-cell">
                    {r.decidedBy ? (
                      <>
                        {r.decidedBy.name}
                        {r.decidedAt && <p className="text-[12px]">{formatDate(r.decidedAt)}</p>}
                      </>
                    ) : (
                      '—'
                    )}
                  </TD>
                </TR>
              );
            })}
          </tbody>
        </Table>
      )}
    </Card>
  );
}

function Links({ onOpenRequest, onCreate }: { onOpenRequest: (id: string) => void; onCreate: () => void }) {
  const now = useNow(60_000);
  const links = useClientUpdateLinks();
  const [revoking, setRevoking] = useState<ClientUpdateLink | null>(null);
  const [ready, setReady] = useState<ClientUpdateLinkCreated | null>(null);
  const regenerate = useApiMutation((l: ClientUpdateLink) => api.clientUpdates.regenerateLink(l.id), {
    invalidate: [queryKeys.clientUpdates.all],
    onSuccess: setReady,
  });
  const revoke = useApiMutation((l: ClientUpdateLink) => api.clientUpdates.revokeLink(l.id), {
    invalidate: [queryKeys.clientUpdates.all],
    success: (l) => `Link for ${l.company?.name ?? 'the company'} revoked`,
    onSuccess: () => setRevoking(null),
  });
  const items = links.data ?? [];

  const actions = (l: ClientUpdateLink): MenuItem[] => {
    if (l.status === 'submitted' && l.request) {
      return [{ key: 'view', label: `Open ${l.request.reference}`, icon: <FileText />, onSelect: () => onOpenRequest(l.request!.id) }];
    }
    if (l.status === 'revoked' || !l.company) return [];
    return [
      {
        key: 'regenerate',
        label: 'Regenerate link',
        description: l.status === 'expired' ? 'New link, expiry starts again' : 'New link; the old one stops working',
        icon: <RefreshCw />,
        onSelect: () => regenerate.mutate(l),
      },
      { key: 'revoke', label: 'Revoke', description: 'The link stops working', icon: <Ban />, danger: true, onSelect: () => setRevoking(l) },
    ];
  };

  return (
    <Card>
      {links.isPending ? (
        <TableSkeleton label="Loading links" columns={5} />
      ) : links.isError ? (
        <div className="p-5">
          <LoadError error={links.error} onRetry={() => links.refetch()} />
        </div>
      ) : items.length === 0 ? (
        <EmptyState
          icon={Link2}
          title="No update links yet"
          description="Create a link and send it to a client to check their details."
          action={
            <Button variant="primary" icon={<FilePen />} onClick={onCreate}>
              Request details update
            </Button>
          }
        />
      ) : (
        <Table>
          <THead>
            <tr>
              <TH>Company</TH>
              <TH className="hidden md:table-cell">Created</TH>
              <TH className="hidden sm:table-cell">Expires</TH>
              <TH>Status</TH>
              <TH className="w-14">
                <span className="sr-only">Actions</span>
              </TH>
            </tr>
          </THead>
          <tbody>
            {items.map((l) => {
              const status = LINK_STATUS[l.status];
              const menu = actions(l);
              return (
                <TR key={l.id}>
                  <TD>
                    {l.company ? (
                      <Link
                        href={`/companies/${l.company.id}`}
                        className="block max-w-[44vw] truncate font-semibold text-heading hover:text-primary hover:underline sm:max-w-none"
                      >
                        {l.company.name}
                      </Link>
                    ) : (
                      <p className="font-semibold text-muted">Deleted company</p>
                    )}
                    {l.email && <p className="max-w-[44vw] truncate text-[12px] text-muted sm:max-w-none">{l.email}</p>}
                    {l.note && <p className="mt-0.5 max-w-[44vw] truncate text-[12px] text-faint sm:max-w-none">{l.note}</p>}
                  </TD>
                  <TD className="hidden md:table-cell">
                    <p className="text-ink">{l.createdBy.name}</p>
                    <p className="text-[12px] text-muted" title={formatDateTime(l.createdAt)}>
                      {formatRelative(l.createdAt, now)}
                    </p>
                  </TD>
                  <TD className="hidden whitespace-nowrap text-muted sm:table-cell" title={formatDateTime(l.expiresAt)}>
                    {l.status === 'active' ? formatDate(l.expiresAt) : l.status === 'expired' ? `Expired ${formatDate(l.expiresAt)}` : '—'}
                    {l.status === 'active' && l.openedAt && <p className="text-[12px]">Opened {formatRelative(l.openedAt, now)}</p>}
                  </TD>
                  <TD>
                    <Badge tone={status.tone} dot size="sm">
                      {status.label}
                    </Badge>
                    {l.request && (
                      <button
                        type="button"
                        onClick={() => onOpenRequest(l.request!.id)}
                        className="ml-1.5 text-[12px] font-semibold text-primary hover:underline"
                      >
                        {l.request.reference}
                      </button>
                    )}
                  </TD>
                  <TD className="text-right">
                    {menu.length > 0 && (
                      <Menu
                        align="end"
                        width={260}
                        items={menu}
                        trigger={(props) => (
                          <IconButton {...props} label={`Actions for the ${l.company?.name ?? 'deleted company'} link`} size="sm">
                            <MoreHorizontal />
                          </IconButton>
                        )}
                      />
                    )}
                  </TD>
                </TR>
              );
            })}
          </tbody>
        </Table>
      )}
      {ready && <UpdateLinkReadyDialog created={ready} regenerated onClose={() => setReady(null)} />}
      <ConfirmDialog
        open={revoking !== null}
        tone="danger"
        title={`Revoke the link for ${revoking?.company?.name ?? 'this company'}?`}
        description="The link stops working straight away. The client sees that it isn’t valid any more. You can create a new link later."
        confirmLabel="Revoke link"
        busy={revoke.isPending}
        onConfirm={() => revoking && revoke.mutate(revoking)}
        onCancel={() => setRevoking(null)}
      />
    </Card>
  );
}

export default function Page() {
  // useSearchParams (?request=, ?tab=) needs a Suspense boundary
  return (
    <PermissionGate permission="clients.manage" what="client updates">
      <Suspense>
        <ClientUpdates />
      </Suspense>
    </PermissionGate>
  );
}
