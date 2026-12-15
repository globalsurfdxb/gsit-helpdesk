'use client';

import { queryKeys, type BulkUpdateInput, type Priority } from '@helpdesk/api';
import { Alert, Button, Drawer, Dropdown, Field, MultiCombobox } from '@helpdesk/ui';
import { useState } from 'react';
import { api } from '@/lib/api';
import { errorMessage } from '@/lib/errors';
import { useAgents, useApiMutation, useGroups, useStatuses, useTags } from '@/lib/queries';
import { agentOptions, groupOptions, normaliseTag, PRIORITY_OPTIONS, statusOptions, tagOptions } from './options';

const NO_CHANGE = '';
const UNSET = '__unset__';

function BulkForm({ ids, onClose, onDone }: { ids: string[]; onClose: () => void; onDone: () => void }) {
  const statuses = useStatuses().data ?? [];
  const agents = (useAgents().data ?? []).filter((a) => a.active);
  const groups = useGroups().data ?? [];
  const tags = useTags().data ?? [];
  const [statusId, setStatusId] = useState(NO_CHANGE);
  const [priority, setPriority] = useState(NO_CHANGE);
  const [groupId, setGroupId] = useState(NO_CHANGE);
  const [assigneeId, setAssigneeId] = useState(NO_CHANGE);
  const [addTags, setAddTags] = useState<string[]>([]);

  const update = useApiMutation((input: BulkUpdateInput) => api.tickets.bulkUpdate(input), {
    invalidate: [queryKeys.tickets.all],
    success: (r) => `${r.updated} ticket${r.updated === 1 ? '' : 's'} updated`,
    toastErrors: false,
    onSuccess: onDone,
  });

  const pick = (v: string) => (v === NO_CHANGE ? undefined : v === UNSET ? null : v);
  const changes: BulkUpdateInput['changes'] = {
    statusId: statusId || undefined,
    priority: (priority || undefined) as Priority | undefined,
    groupId: pick(groupId),
    assigneeId: pick(assigneeId),
    addTags: addTags.length ? addTags : undefined,
  };
  const hasChanges = Object.values(changes).some((v) => v !== undefined);

  return (
    <Drawer
      open
      onClose={onClose}
      variant="modal"
      busy={update.isPending}
      title={`Update ${ids.length} ticket${ids.length === 1 ? '' : 's'}`}
      description="Only the fields you change are applied. Every change is recorded in each ticket's activity log."
      onSubmit={() => hasChanges && update.mutate({ ids, changes })}
      footer={
        <>
          <Button onClick={onClose} disabled={update.isPending}>
            Cancel
          </Button>
          <Button type="submit" variant="primary" loading={update.isPending} disabled={!hasChanges}>
            Apply changes
          </Button>
        </>
      }
    >
      <div className="grid gap-4 sm:grid-cols-2">
        {update.isError && (
          <Alert tone="danger" className="sm:col-span-2">
            {errorMessage(update.error)}
          </Alert>
        )}
        <Field label="Status">
          <Dropdown options={statusOptions(statuses)} value={statusId || null} onChange={(v) => setStatusId(v ?? NO_CHANGE)} noneLabel="No change" />
        </Field>
        <Field label="Priority">
          <Dropdown<string> options={PRIORITY_OPTIONS} value={priority || null} onChange={(v) => setPriority(v ?? NO_CHANGE)} noneLabel="No change" />
        </Field>
        <Field label="Group">
          <Dropdown
            options={[{ value: UNSET, label: 'No group' }, ...groupOptions(groups)]}
            value={groupId || null}
            onChange={(v) => setGroupId(v ?? NO_CHANGE)}
            noneLabel="No change"
          />
        </Field>
        <Field label="Agent">
          <Dropdown
            options={[{ value: UNSET, label: 'Unassigned' }, ...agentOptions(agents)]}
            value={assigneeId || null}
            onChange={(v) => setAssigneeId(v ?? NO_CHANGE)}
            noneLabel="No change"
          />
        </Field>
        <Field label="Add tags" className="sm:col-span-2" hint="Added to each ticket; existing tags are kept.">
          <MultiCombobox options={tagOptions(tags)} values={addTags} onChange={setAddTags} creatable normaliseCreated={normaliseTag} placeholder="Add tags" />
        </Field>
      </div>
    </Drawer>
  );
}

/** Bulk update of status, priority, group, agent and tags (needs the “Bulk update” privilege). */
export function BulkUpdateDialog({ ids, onClose, onDone }: { ids: string[] | null; onClose: () => void; onDone: () => void }) {
  if (!ids) return null;
  return <BulkForm ids={ids} onClose={onClose} onDone={onDone} />;
}
