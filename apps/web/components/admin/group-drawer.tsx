'use client';

import { groupSchema, queryKeys, type Group, type GroupInput, type ID } from '@helpdesk/api';
import { Avatar, Button, Drawer, Field, Input, MultiCombobox, Textarea } from '@helpdesk/ui';
import { FormSection, SaveError } from '@/components/common/bits';
import { mergeErrors, useFormState } from '@/components/common/form-state';
import { api } from '@/lib/api';
import { useAgents, useApiMutation } from '@/lib/queries';

interface GroupForm {
  name: string;
  description: string;
  agentIds: ID[];
}

export function GroupDrawer({ group, onClose }: { group: Group | null; onClose: () => void }) {
  const agents = useAgents();
  const form = useFormState<GroupForm>({ name: group?.name ?? '', description: group?.description ?? '', agentIds: group?.agentIds ?? [] });
  const { values: v, set } = form;
  const save = useApiMutation((input: GroupInput) => (group ? api.groups.update(group.id, input) : api.groups.create(input)), {
    invalidate: [queryKeys.groups, queryKeys.agents, queryKeys.routing, queryKeys.me],
    success: (g) => (group ? `${g.name} updated` : `${g.name} created`),
    toastErrors: false,
    onSuccess: onClose,
  });
  const errors = mergeErrors(form.errors, save.error);

  return (
    <Drawer
      open
      onClose={onClose}
      busy={save.isPending}
      title={group ? `Edit ${group.name}` : 'New group'}
      description="Tickets assigned to a group are shared out to its members by round-robin."
      onSubmit={() => {
        const data = form.validate(groupSchema, v);
        if (data) save.mutate(data);
      }}
      footer={
        <>
          <Button onClick={onClose} disabled={save.isPending}>
            Cancel
          </Button>
          <Button type="submit" variant="primary" loading={save.isPending}>
            {group ? 'Save changes' : 'Create group'}
          </Button>
        </>
      }
    >
      <SaveError error={save.error} />
      <FormSection title="Group">
        <Field label="Name" required error={errors.name}>
          <Input value={v.name} onChange={(e) => set('name', e.target.value)} placeholder="e.g. Network" />
        </Field>
        <Field label="Description" error={errors.description}>
          <Textarea value={v.description} onChange={(e) => set('description', e.target.value)} rows={2} placeholder="What this team handles" />
        </Field>
        <Field label="Members" hint="Agents can belong to several groups." error={errors.agentIds}>
          <MultiCombobox
            values={v.agentIds}
            onChange={(ids) => set('agentIds', ids)}
            placeholder="Add agents"
            options={(agents.data ?? [])
              .filter((a) => a.active || v.agentIds.includes(a.id))
              .map((a) => ({ value: a.id, label: a.name, description: `${a.roleName} · ${a.email}`, leading: <Avatar name={a.name} size={26} /> }))}
          />
        </Field>
      </FormSection>
    </Drawer>
  );
}
