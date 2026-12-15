'use client';

import { queryKeys, savedViewSchema, type SavedView, type SavedViewInput, type SortField, type TicketFilters, type ViewVisibility } from '@helpdesk/api';
import { Alert, Button, Drawer, Field, Input, MultiCombobox } from '@helpdesk/ui';
import { Globe, Lock, Users } from 'lucide-react';
import { useState } from 'react';
import { api } from '@/lib/api';
import { useCan, useMe } from '@/lib/auth';
import { apiFieldErrors, check, errorMessage } from '@/lib/errors';
import { useApiMutation, useGroups } from '@/lib/queries';
import { groupOptions } from './options';
import { RadioCards } from '@/components/common/radio-cards';

export interface SaveViewTarget {
  /** Edit this view (name, sharing); otherwise create a new one */
  view: SavedView | null;
  filters: TicketFilters;
  sort: SortField;
  order: 'asc' | 'desc';
}

function SaveViewForm({ target, onClose, onSaved }: { target: SaveViewTarget; onClose: () => void; onSaved: (view: SavedView) => void }) {
  const me = useMe();
  const can = useCan();
  const groups = useGroups();
  const canShare = can('views.share');
  const [name, setName] = useState(target.view?.name ?? '');
  const [visibility, setVisibility] = useState<ViewVisibility>(target.view?.visibility ?? 'private');
  const [groupIds, setGroupIds] = useState<string[]>(target.view?.groupIds.length ? target.view.groupIds : me.groupIds);
  const [errors, setErrors] = useState<Record<string, string>>({});

  const save = useApiMutation((input: SavedViewInput) => (target.view ? api.views.update(target.view.id, input) : api.views.create(input)), {
    invalidate: [queryKeys.views],
    success: (v) => (target.view ? `View “${v.name}” updated` : `View “${v.name}” saved`),
    toastErrors: false,
    onSuccess: (v) => onSaved(v),
  });

  const submit = () => {
    const parsed = check(savedViewSchema, {
      name,
      filters: target.filters,
      sort: target.sort,
      order: target.order,
      visibility,
      groupIds: visibility === 'groups' ? groupIds : [],
    });
    if (!parsed.ok) return setErrors(parsed.errors);
    setErrors({});
    save.mutate(parsed.data, { onError: (e) => setErrors(apiFieldErrors(e)) });
  };

  const fieldErrors = { ...errors };
  return (
    <Drawer
      open
      onClose={onClose}
      variant="modal"
      busy={save.isPending}
      title={target.view ? 'Edit view' : 'Save as view'}
      description={target.view ? 'Rename the view or change who can use it.' : 'Keep the current filters and sort order as a view you can open in one click.'}
      onSubmit={submit}
      footer={
        <>
          <Button onClick={onClose} disabled={save.isPending}>
            Cancel
          </Button>
          <Button type="submit" variant="primary" loading={save.isPending}>
            {target.view ? 'Save changes' : 'Save view'}
          </Button>
        </>
      }
    >
      <div className="space-y-5">
        {save.isError && !Object.keys(apiFieldErrors(save.error)).length && <Alert tone="danger">{errorMessage(save.error)}</Alert>}
        <Field label="View name" required error={fieldErrors.name}>
          <Input value={name} onChange={(e) => setName(e.target.value)} maxLength={60} placeholder="e.g. Atlas – urgent" autoFocus />
        </Field>
        <RadioCards<ViewVisibility>
          legend="Who can use this view"
          value={visibility}
          onChange={setVisibility}
          error={fieldErrors.visibility}
          options={[
            { value: 'private', label: 'Only me', icon: <Lock />, description: 'Visible in your own views' },
            {
              value: 'groups',
              label: 'My groups',
              icon: <Users />,
              description: canShare ? 'Agents in the selected groups' : 'Needs the “Share views” privilege',
              disabled: !canShare,
            },
            {
              value: 'everyone',
              label: 'Everyone',
              icon: <Globe />,
              description: canShare ? 'All agents in GSIT Helpdesk' : 'Needs the “Share views” privilege',
              disabled: !canShare,
            },
          ]}
        />
        {visibility === 'groups' && (
          <Field label="Groups" required error={fieldErrors.groupIds}>
            <MultiCombobox options={groupOptions(groups.data ?? [])} values={groupIds} onChange={setGroupIds} placeholder="Choose groups" />
          </Field>
        )}
      </div>
    </Drawer>
  );
}

/** Create a saved view from the current filters, or edit an existing view's name and sharing. */
export function SaveViewDialog({ target, onClose, onSaved }: { target: SaveViewTarget | null; onClose: () => void; onSaved: (view: SavedView) => void }) {
  // Mounting per target resets the form each time it opens
  if (!target) return null;
  return <SaveViewForm key={target.view?.id ?? 'new'} target={target} onClose={onClose} onSaved={onSaved} />;
}
