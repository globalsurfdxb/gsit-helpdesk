'use client';

import {
  formatDate,
  formatDateTime,
  formatRelative,
  queryKeys,
  type OnboardingLink,
  type OnboardingLinkCreated,
  type OnboardingSubmissionStatus,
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
import { Ban, ClipboardCheck, FileText, Link2, MoreHorizontal, Plus, RefreshCw, TriangleAlert } from 'lucide-react';
import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useState } from 'react';
import { LoadError, PermissionGate, SegmentedRadio } from '@/components/common/bits';
import { CreateLinkDrawer, LinkReadyDialog } from '@/components/onboarding/link-drawer';
import { ReviewDrawer, SUBMISSION_STATUS } from '@/components/onboarding/review-drawer';
import { api } from '@/lib/api';
import { useApiMutation, useOnboardingLinks, useOnboardingSubmissions } from '@/lib/queries';
import { useNow } from '@/lib/use-now';

type Tab = 'requests' | 'links';
type Filter = OnboardingSubmissionStatus | 'all';
const TAB_ID = 'onboarding';

const LINK_STATUS = {
  active: { label: 'Active', tone: 'blue' },
  submitted: { label: 'Submitted', tone: 'green' },
  expired: { label: 'Expired', tone: 'gray' },
  revoked: { label: 'Revoked', tone: 'red' },
} as const;

function Onboarding() {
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
  const pending = useOnboardingSubmissions({ status: 'pending' });
  const links = useOnboardingLinks();
  const activeLinks = links.data?.filter((l) => l.status === 'active').length;

  return (
    <>
      <PageHeader
        title="Client onboarding"
        description="Create the company first, then send the client a secure form to complete its details and add their contacts. Nothing is added until you review and approve it."
        actions={
          <Button variant="primary" icon={<Plus />} onClick={() => setCreating(true)}>
            Create onboarding link
          </Button>
        }
      />
      <Tabs
        label="Client onboarding"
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
      {creating && <CreateLinkDrawer onClose={() => setCreating(false)} />}
      {openId && <ReviewDrawer submissionId={openId} onClose={() => setParams({ request: null })} />}
    </>
  );
}

function Requests({ filter, onFilter, onOpen }: { filter: Filter; onFilter: (f: Filter) => void; onOpen: (id: string) => void }) {
  const now = useNow(60_000);
  const list = useOnboardingSubmissions(filter === 'all' ? {} : { status: filter });
  const items = list.data?.items ?? [];

  return (
    <Card>
      <div className="flex flex-wrap items-center gap-3 border-b border-line-soft px-[18px] py-3">
        <SegmentedRadio
          legend="Show"
          hideLegend
          name="request-filter"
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
          title={filter === 'pending' ? 'No requests waiting' : 'No requests here'}
          description={filter === 'pending' ? 'When a client submits the onboarding form, their request appears here for review.' : 'Try another filter.'}
        />
      ) : (
        <Table>
          <THead>
            <tr>
              <TH>Request</TH>
              <TH className="hidden md:table-cell">Main contact</TH>
              <TH className="hidden sm:table-cell">Submitted</TH>
              <TH>Status</TH>
              <TH className="hidden lg:table-cell">Decided by</TH>
            </tr>
          </THead>
          <tbody>
            {items.map((s) => {
              const status = SUBMISSION_STATUS[s.status];
              const duplicate = s.duplicates.companies.length > 0 || s.duplicates.contacts.length > 0;
              return (
                <TR key={s.id} className="relative cursor-pointer">
                  <TD>
                    <button
                      type="button"
                      onClick={() => onOpen(s.id)}
                      className="text-left font-semibold text-heading after:absolute after:inset-0 hover:text-primary hover:underline"
                    >
                      {s.data.company.name}
                    </button>
                    <p className="text-[12px] text-muted tabular-nums">
                      {s.reference}
                      <span className="md:hidden"> · {s.data.primaryContact.name}</span>
                    </p>
                  </TD>
                  <TD className="hidden md:table-cell">
                    <p className="text-ink">{s.data.primaryContact.name}</p>
                    <p className="text-[12px] text-muted">{s.data.primaryContact.email}</p>
                  </TD>
                  <TD className="hidden whitespace-nowrap text-muted sm:table-cell" title={formatDateTime(s.submittedAt)}>
                    {formatRelative(s.submittedAt, now)}
                  </TD>
                  <TD>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <Badge tone={status.tone} dot size="sm">
                        {status.label}
                      </Badge>
                      {duplicate && (
                        <Badge tone="amber" size="sm" icon={<TriangleAlert />}>
                          Possible duplicate
                        </Badge>
                      )}
                    </div>
                  </TD>
                  <TD className="hidden text-muted lg:table-cell">
                    {s.decidedBy ? (
                      <>
                        {s.decidedBy.name}
                        {s.decidedAt && <p className="text-[12px]">{formatDate(s.decidedAt)}</p>}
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
  const links = useOnboardingLinks();
  const [revoking, setRevoking] = useState<OnboardingLink | null>(null);
  const [ready, setReady] = useState<OnboardingLinkCreated | null>(null);
  const regenerate = useApiMutation((l: OnboardingLink) => api.onboarding.regenerateLink(l.id), {
    invalidate: [queryKeys.onboarding.links],
    onSuccess: setReady,
  });
  const revoke = useApiMutation((l: OnboardingLink) => api.onboarding.revokeLink(l.id), {
    invalidate: [queryKeys.onboarding.links],
    success: (l) => `Link for ${l.company?.name ?? l.clientName ?? 'the client'} revoked`,
    onSuccess: () => setRevoking(null),
  });
  const items = links.data ?? [];

  const actions = (l: OnboardingLink): MenuItem[] => {
    if (l.status === 'submitted' && l.submission) {
      return [{ key: 'view', label: `Open ${l.submission.reference}`, icon: <FileText />, onSelect: () => onOpenRequest(l.submission!.id) }];
    }
    if (l.status === 'revoked') return [];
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
          title="No onboarding links yet"
          description="Create a link and send it to a new client."
          action={
            <Button variant="primary" icon={<Plus />} onClick={onCreate}>
              Create onboarding link
            </Button>
          }
        />
      ) : (
        <Table>
          <THead>
            <tr>
              <TH>Client</TH>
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
              const items = actions(l);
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
                      <p className="max-w-[44vw] truncate font-semibold text-heading sm:max-w-none">{l.clientName ?? 'Unnamed client'}</p>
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
                  </TD>
                  <TD>
                    <Badge tone={status.tone} dot size="sm">
                      {status.label}
                    </Badge>
                    {l.submission && (
                      <button
                        type="button"
                        onClick={() => onOpenRequest(l.submission!.id)}
                        className="ml-1.5 text-[12px] font-semibold text-primary hover:underline"
                      >
                        {l.submission.reference}
                      </button>
                    )}
                  </TD>
                  <TD className="text-right">
                    {items.length > 0 && (
                      <Menu
                        align="end"
                        width={260}
                        items={items}
                        trigger={(props) => (
                          <IconButton {...props} label={`Actions for the ${l.company?.name ?? l.clientName ?? 'unnamed'} link`} size="sm">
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
      {ready && <LinkReadyDialog created={ready} regenerated onClose={() => setReady(null)} />}
      <ConfirmDialog
        open={revoking !== null}
        tone="danger"
        title={`Revoke the link for ${revoking?.company?.name ?? revoking?.clientName ?? 'this client'}?`}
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
    <PermissionGate permission="clients.manage" what="client onboarding">
      <Suspense>
        <Onboarding />
      </Suspense>
    </PermissionGate>
  );
}
