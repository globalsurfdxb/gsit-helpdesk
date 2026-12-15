'use client';

import { queryKeys, STATUS_CATEGORY_LABELS, type Category, type Tag, type TicketStatusDef } from '@helpdesk/api';
import { Badge, Button, Card, ConfirmDialog, EmptyState, IconButton, PageHeader, Table, TableSkeleton, TabPanel, Tabs, TD, TH, THead, TR } from '@helpdesk/ui';
import { ListChecks, Pencil, Plus, Trash2 } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { CategoryDrawer, StatusDrawer, TagDrawer } from '@/components/admin/field-drawers';
import { LoadError, PermissionGate } from '@/components/common/bits';
import { StatusBadge } from '@/components/tickets/ticket-badges';
import { api } from '@/lib/api';
import { useApiMutation, useCategories, useStatuses, useTags } from '@/lib/queries';

type TabKey = 'statuses' | 'categories' | 'tags';
type Editing = { kind: 'status'; item: TicketStatusDef | null } | { kind: 'category'; item: Category | null } | { kind: 'tag'; item: Tag | null };
type Deleting = { kind: 'status' | 'category' | 'tag'; id: string; name: string; usage?: number };
const TAB_ID = 'fields';

function Actions({ name, onEdit, onDelete }: { name: string; onEdit: () => void; onDelete?: () => void }) {
  return (
    <div className="flex justify-end">
      <IconButton label={`Edit ${name}`} size="sm" onClick={onEdit}>
        <Pencil />
      </IconButton>
      {onDelete && (
        <IconButton label={`Delete ${name}`} size="sm" variant="danger" onClick={onDelete}>
          <Trash2 />
        </IconButton>
      )}
    </div>
  );
}

function Panel({
  query,
  empty,
  head,
  children,
}: {
  query: { isPending: boolean; isError: boolean; error: unknown; refetch: () => unknown };
  empty: boolean;
  head: ReactNode;
  children: ReactNode;
}) {
  if (query.isPending) return <TableSkeleton label="Loading fields" columns={3} rows={5} />;
  if (query.isError)
    return (
      <div className="p-5">
        <LoadError error={query.error} onRetry={() => query.refetch()} />
      </div>
    );
  if (empty) return <EmptyState icon={ListChecks} title="Nothing here yet" />;
  return (
    <Table>
      <THead>{head}</THead>
      <tbody>{children}</tbody>
    </Table>
  );
}

function FieldsAdmin() {
  const [tab, setTab] = useState<TabKey>('statuses');
  const [editing, setEditing] = useState<Editing | null>(null);
  const [deleting, setDeleting] = useState<Deleting | null>(null);
  const statuses = useStatuses();
  const categories = useCategories();
  const tags = useTags();
  const remove = useApiMutation(
    (d: Deleting) =>
      d.kind === 'status' ? api.fields.removeStatus(d.id) : d.kind === 'category' ? api.fields.removeCategory(d.id) : api.fields.removeTag(d.id),
    { invalidate: [queryKeys.fields.all, ['tickets']], success: 'Deleted', onSuccess: () => setDeleting(null) },
  );

  const addLabel = { statuses: 'New status', categories: 'New category', tags: 'New tag' }[tab];
  const add = () =>
    setEditing(tab === 'statuses' ? { kind: 'status', item: null } : tab === 'categories' ? { kind: 'category', item: null } : { kind: 'tag', item: null });

  return (
    <>
      <PageHeader
        title="Ticket fields"
        description="Customise the statuses, categories and tags agents choose from on every ticket."
        actions={
          <Button variant="primary" icon={<Plus />} onClick={add}>
            {addLabel}
          </Button>
        }
      />
      <Tabs
        label="Ticket fields"
        idBase={TAB_ID}
        className="mb-4"
        value={tab}
        onChange={setTab}
        items={[
          { key: 'statuses', label: 'Statuses', count: statuses.data?.length },
          { key: 'categories', label: 'Categories', count: categories.data?.length },
          { key: 'tags', label: 'Tags', count: tags.data?.length },
        ]}
      />
      <TabPanel idBase={TAB_ID} tabKey={tab}>
        <Card>
          {tab === 'statuses' && (
            <Panel
              query={statuses}
              empty={!statuses.data?.length}
              head={
                <tr>
                  <TH>Status</TH>
                  <TH>Behaves as</TH>
                  <TH className="hidden sm:table-cell">Type</TH>
                  <TH className="w-24">
                    <span className="sr-only">Actions</span>
                  </TH>
                </tr>
              }
            >
              {statuses.data?.map((s) => (
                <TR key={s.id}>
                  <TD>
                    <StatusBadge status={s} />
                  </TD>
                  <TD className="text-ink-2">{STATUS_CATEGORY_LABELS[s.category]}</TD>
                  <TD className="hidden sm:table-cell">
                    {s.system ? (
                      <Badge size="sm">Built in</Badge>
                    ) : (
                      <Badge size="sm" tone="teal">
                        Custom
                      </Badge>
                    )}
                  </TD>
                  <TD>
                    <Actions
                      name={s.name}
                      onEdit={() => setEditing({ kind: 'status', item: s })}
                      onDelete={s.system ? undefined : () => setDeleting({ kind: 'status', id: s.id, name: s.name })}
                    />
                  </TD>
                </TR>
              ))}
            </Panel>
          )}
          {tab === 'categories' && (
            <Panel
              query={categories}
              empty={!categories.data?.length}
              head={
                <tr>
                  <TH>Category</TH>
                  <TH>Description</TH>
                  <TH className="w-24">
                    <span className="sr-only">Actions</span>
                  </TH>
                </tr>
              }
            >
              {categories.data?.map((c) => (
                <TR key={c.id}>
                  <TD className="font-semibold text-heading">{c.name}</TD>
                  <TD className="text-muted">{c.description ?? '—'}</TD>
                  <TD>
                    <Actions
                      name={c.name}
                      onEdit={() => setEditing({ kind: 'category', item: c })}
                      onDelete={() => setDeleting({ kind: 'category', id: c.id, name: c.name })}
                    />
                  </TD>
                </TR>
              ))}
            </Panel>
          )}
          {tab === 'tags' && (
            <Panel
              query={tags}
              empty={!tags.data?.length}
              head={
                <tr>
                  <TH>Tag</TH>
                  <TH className="text-right">Used on</TH>
                  <TH className="w-24">
                    <span className="sr-only">Actions</span>
                  </TH>
                </tr>
              }
            >
              {tags.data?.map((t) => (
                <TR key={t.id}>
                  <TD>
                    <Badge tone={t.tone}>{t.name}</Badge>
                  </TD>
                  <TD className="text-right text-muted tabular-nums">
                    {t.usageCount} {t.usageCount === 1 ? 'ticket' : 'tickets'}
                  </TD>
                  <TD>
                    <Actions
                      name={t.name}
                      onEdit={() => setEditing({ kind: 'tag', item: t })}
                      onDelete={() => setDeleting({ kind: 'tag', id: t.id, name: t.name, usage: t.usageCount })}
                    />
                  </TD>
                </TR>
              ))}
            </Panel>
          )}
        </Card>
      </TabPanel>

      {editing?.kind === 'status' && <StatusDrawer status={editing.item} onClose={() => setEditing(null)} />}
      {editing?.kind === 'category' && <CategoryDrawer category={editing.item} onClose={() => setEditing(null)} />}
      {editing?.kind === 'tag' && <TagDrawer tag={editing.item} onClose={() => setEditing(null)} />}
      <ConfirmDialog
        open={deleting !== null}
        title={`Delete “${deleting?.name ?? ''}”?`}
        description={
          deleting?.kind === 'tag'
            ? `This removes the tag from ${deleting.usage ?? 0} ticket(s). This cannot be undone.`
            : deleting?.kind === 'category'
              ? 'Tickets in this category will have no category. This cannot be undone.'
              : 'Statuses in use by tickets can’t be deleted. This cannot be undone.'
        }
        confirmLabel="Delete"
        busy={remove.isPending}
        onConfirm={() => deleting && remove.mutate(deleting)}
        onCancel={() => setDeleting(null)}
      />
    </>
  );
}

export default function FieldsPage() {
  return (
    <PermissionGate permission="admin.fields" what="ticket fields">
      <FieldsAdmin />
    </PermissionGate>
  );
}
