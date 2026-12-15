'use client';

import { formatRelative, queryKeys, type CannedResponse, type CannedScope } from '@helpdesk/api';
import {
  Badge,
  Button,
  Card,
  CardGridSkeleton,
  ConfirmDialog,
  Dropdown,
  EmptyState,
  IconButton,
  PageHeader,
  SearchInput,
  TabPanel,
  Tabs,
  type Tone,
} from '@helpdesk/ui';
import { MessageSquareText, Pencil, Plus, Trash2 } from 'lucide-react';
import { useMemo, useState } from 'react';
import { CannedDrawer, SCOPE_LABELS } from '@/components/canned/canned-drawer';
import { MacroActionChips, MacroBadge } from '@/components/canned/macro-actions';
import { LoadError } from '@/components/common/bits';
import { api } from '@/lib/api';
import { useApiMutation, useCanned } from '@/lib/queries';
import { useNow } from '@/lib/use-now';

type TabKey = 'all' | CannedScope;
type Kind = 'responses' | 'macros';
const SCOPE_TONE: Record<CannedScope, Tone> = {
  personal: 'purple',
  group: 'teal',
  company: 'amber',
  global: 'blue',
};
const TAB_ID = 'canned';

function CannedCard({ item, onEdit, onDelete }: { item: CannedResponse; onEdit: () => void; onDelete: () => void }) {
  const now = useNow(60_000);
  return (
    <Card className="flex flex-col p-5 transition hover:shadow-hover">
      <div className="flex items-start gap-3">
        <div className="min-w-0 flex-1">
          <h3 className="truncate text-[14.5px] font-bold text-heading">{item.title}</h3>
          <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
            <span className="rounded-md bg-[#eef2fb] px-1.5 py-0.5 font-mono text-[12px] font-semibold text-primary">/{item.shortcut}</span>
            <Badge tone={SCOPE_TONE[item.scope]} size="sm">
              {SCOPE_LABELS[item.scope]}
              {item.scopeLabel ? ` · ${item.scopeLabel}` : ''}
            </Badge>
            {item.actions.length > 0 && <MacroBadge count={item.actions.length} />}
          </div>
        </div>
        {item.editable && (
          <div className="-mt-1 -mr-1 flex">
            <IconButton label={`Edit ${item.title}`} size="sm" onClick={onEdit}>
              <Pencil />
            </IconButton>
            <IconButton label={`Delete ${item.title}`} size="sm" variant="danger" onClick={onDelete}>
              <Trash2 />
            </IconButton>
          </div>
        )}
      </div>
      <div className="flex-1">
        {item.body ? (
          <p className="mt-3 line-clamp-2 text-[13px] whitespace-pre-line text-ink-2">{item.body}</p>
        ) : (
          <p className="mt-3 text-[12.5px] text-muted italic">No reply text: runs actions only.</p>
        )}
        {item.actions.length > 0 && <MacroActionChips actions={item.actions} className="mt-2.5" />}
      </div>
      <p className="mt-3 text-[11.5px] text-faint">
        {item.owner ? `By ${item.owner.name} · ` : ''}Updated {formatRelative(item.updatedAt, now)}
      </p>
    </Card>
  );
}

export default function CannedResponsesPage() {
  const canned = useCanned();
  const [tab, setTab] = useState<TabKey>('all');
  const [search, setSearch] = useState('');
  const [kind, setKind] = useState<Kind | null>(null);
  const [editing, setEditing] = useState<CannedResponse | 'new' | null>(null);
  const [deleting, setDeleting] = useState<CannedResponse | null>(null);
  const remove = useApiMutation((id: string) => api.canned.remove(id), {
    invalidate: [queryKeys.canned],
    success: 'Canned response deleted',
    onSuccess: () => setDeleting(null),
  });

  const all = useMemo(() => canned.data ?? [], [canned.data]);
  const counts = useMemo(() => {
    const c: Record<TabKey, number> = {
      all: all.length,
      personal: 0,
      group: 0,
      company: 0,
      global: 0,
    };
    all.forEach((r) => c[r.scope]++);
    return c;
  }, [all]);
  const q = search.trim().toLowerCase();
  const list = all.filter(
    (r) =>
      (tab === 'all' || r.scope === tab) &&
      (!kind || (kind === 'macros') === r.actions.length > 0) &&
      (!q || `${r.title} ${r.shortcut} ${r.body} ${r.scopeLabel ?? ''}`.toLowerCase().includes(q)),
  );

  const tabs = (['all', 'personal', 'group', 'company', 'global'] as TabKey[]).map((key) => ({
    key,
    label: key === 'all' ? 'All' : SCOPE_LABELS[key],
    count: counts[key],
  }));

  return (
    <>
      <PageHeader
        title="Canned responses"
        description="Saved replies for common requests. In the reply editor, type “/” followed by the shortcut (for example /vpn-reset) to insert one. Macros also change the ticket, such as its status, tags or agent."
        actions={
          <Button variant="primary" icon={<Plus />} onClick={() => setEditing('new')}>
            New response
          </Button>
        }
      />
      <div className="mb-5 flex flex-wrap items-center gap-3">
        <Tabs label="Filter by visibility" items={tabs} value={tab} onChange={setTab} idBase={TAB_ID} />
        <div className="ml-auto flex w-full flex-wrap gap-2 sm:w-auto">
          <Dropdown<Kind>
            aria-label="Filter by type"
            size="sm"
            className="w-40"
            noneLabel="All types"
            value={kind}
            onChange={setKind}
            options={[
              {
                value: 'responses',
                label: 'Responses',
                description: 'Reply text only',
              },
              {
                value: 'macros',
                label: 'Macros',
                description: 'Also change the ticket',
              },
            ]}
          />
          <SearchInput
            label="Search canned responses"
            placeholder="Search title, shortcut or text"
            value={search}
            onValueChange={setSearch}
            className="min-w-0 flex-1 sm:w-72 sm:flex-none"
          />
        </div>
      </div>
      <TabPanel idBase={TAB_ID} tabKey={tab}>
        {canned.isPending ? (
          <CardGridSkeleton label="Loading canned responses" />
        ) : canned.isError ? (
          <LoadError error={canned.error} onRetry={() => canned.refetch()} />
        ) : list.length === 0 ? (
          <Card>
            <EmptyState
              icon={MessageSquareText}
              title={q || kind ? 'No responses match' : 'No canned responses here yet'}
              description={q || kind ? 'Try another search or type.' : 'Create one to answer common requests in seconds.'}
            />
          </Card>
        ) : (
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3 min-[1800px]:grid-cols-4">
            {list.map((item) => (
              <CannedCard key={item.id} item={item} onEdit={() => setEditing(item)} onDelete={() => setDeleting(item)} />
            ))}
          </div>
        )}
      </TabPanel>
      {editing && <CannedDrawer item={editing === 'new' ? null : editing} onClose={() => setEditing(null)} />}
      <ConfirmDialog
        open={deleting !== null}
        title={`Delete “${deleting?.title ?? ''}”?`}
        description={`/${deleting?.shortcut ?? ''} will no longer be suggested in the reply editor. This cannot be undone.`}
        confirmLabel="Delete"
        busy={remove.isPending}
        onConfirm={() => deleting && remove.mutate(deleting.id)}
        onCancel={() => setDeleting(null)}
      />
    </>
  );
}
