'use client';

import { agentSchema, queryKeys, type Agent, type AgentInput, type ID } from '@helpdesk/api';
import { Alert, Button, Drawer, Field, Input, MultiCombobox, Dropdown, Toggle } from '@helpdesk/ui';
import { FormGrid, FormSection, SaveError } from '@/components/common/bits';
import { mergeErrors, useFormState } from '@/components/common/form-state';
import { api } from '@/lib/api';
import { useMe } from '@/lib/auth';
import { useApiMutation, useGroups, useRoles } from '@/lib/queries';
import { PrivilegeOverrides, type Overrides } from './privilege-overrides';

interface AgentForm {
  name: string;
  email: string;
  phone: string;
  jobTitle: string;
  roleId: ID;
  groupIds: ID[];
  active: boolean;
  maxOpenTickets: string;
  overrides: Overrides;
}

export function AgentDrawer({ agent, onClose }: { agent: Agent | null; onClose: () => void }) {
  const me = useMe();
  const roles = useRoles();
  const groups = useGroups();
  const agentRole = roles.data?.find((r) => r.id === 'role_engineer')?.id ?? roles.data?.[0]?.id ?? '';
  const form = useFormState<AgentForm>({
    name: agent?.name ?? '',
    email: agent?.email ?? '',
    phone: agent?.phone ?? '',
    jobTitle: agent?.jobTitle ?? '',
    roleId: agent?.roleId ?? '',
    groupIds: agent?.groupIds ?? [],
    active: agent?.active ?? true,
    maxOpenTickets: String(agent?.maxOpenTickets ?? 8),
    overrides: agent?.permissionOverrides ?? { grant: [], deny: [] },
  });
  const { values: v, set } = form;
  const roleId = v.roleId || agentRole;
  const role = roles.data?.find((r) => r.id === roleId);
  const isSelf = agent?.id === me.id;

  const save = useApiMutation((input: AgentInput) => (agent ? api.agents.update(agent.id, input) : api.agents.create(input)), {
    invalidate: [queryKeys.agents, queryKeys.groups, queryKeys.roles, queryKeys.routing, queryKeys.me],
    success: (a) => (agent ? `${a.name} updated` : `${a.name} added`),
    toastErrors: false,
    onSuccess: onClose,
  });
  const errors = mergeErrors(form.errors, save.error);

  const onSubmit = () => {
    const data = form.validate(agentSchema, {
      name: v.name,
      email: v.email,
      phone: v.phone,
      jobTitle: v.jobTitle,
      roleId,
      groupIds: v.groupIds,
      active: v.active,
      maxOpenTickets: Number(v.maxOpenTickets),
      permissionOverrides: v.overrides,
    });
    if (data) save.mutate(data);
  };

  return (
    <Drawer
      open
      onClose={onClose}
      busy={save.isPending}
      size="lg"
      title={agent ? `Edit ${agent.name}` : 'Add agent'}
      description="Agents sign in with their Microsoft 365 work account."
      onSubmit={onSubmit}
      footer={
        <>
          <Button onClick={onClose} disabled={save.isPending}>
            Cancel
          </Button>
          <Button type="submit" variant="primary" loading={save.isPending}>
            {agent ? 'Save changes' : 'Add agent'}
          </Button>
        </>
      }
    >
      <SaveError error={save.error} />
      <FormSection title="Profile">
        <FormGrid>
          <Field label="Full name" required error={errors.name}>
            <Input value={v.name} onChange={(e) => set('name', e.target.value)} />
          </Field>
          <Field label="Work email" required error={errors.email}>
            <Input type="email" value={v.email} onChange={(e) => set('email', e.target.value)} placeholder="name@company.com" />
          </Field>
          <Field label="Phone" error={errors.phone}>
            <Input type="tel" value={v.phone} onChange={(e) => set('phone', e.target.value)} />
          </Field>
          <Field label="Job title" error={errors.jobTitle}>
            <Input value={v.jobTitle} onChange={(e) => set('jobTitle', e.target.value)} />
          </Field>
        </FormGrid>
      </FormSection>
      <FormSection title="Access and assignment">
        {isSelf && <Alert tone="info">You can’t change your own role or deactivate yourself.</Alert>}
        <FormGrid>
          <Field label="Role" required error={errors.roleId} hint={role?.description}>
            <Dropdown
              options={(roles.data ?? []).map((r) => ({ value: r.id, label: r.name }))}
              value={roleId || null}
              onChange={(v) => v && set('roleId', v)}
              disabled={isSelf}
              placeholder="Choose a role"
            />
          </Field>
          <Field label="Max open tickets" required hint="Round-robin skips the agent at this limit." error={errors.maxOpenTickets}>
            <Input type="number" min={1} max={200} value={v.maxOpenTickets} onChange={(e) => set('maxOpenTickets', e.target.value)} />
          </Field>
        </FormGrid>
        <Field label="Groups" hint="The agent receives tickets assigned to these groups." error={errors.groupIds}>
          <MultiCombobox
            values={v.groupIds}
            onChange={(ids) => set('groupIds', ids)}
            options={(groups.data ?? []).map((g) => ({ value: g.id, label: g.name, description: g.description ?? undefined }))}
            placeholder="Add groups"
          />
        </Field>
        <Toggle
          checked={v.active}
          onChange={(on) => set('active', on)}
          disabled={isSelf}
          label="Active"
          description="Inactive agents cannot sign in and receive no tickets."
        />
      </FormSection>
      <FormSection
        title="Individual privileges"
        description={`Start from the ${role?.name ?? 'role'} privileges, then grant or deny single privileges for this agent.`}
      >
        <PrivilegeOverrides rolePermissions={role?.permissions ?? []} value={v.overrides} onChange={(o) => set('overrides', o)} />
      </FormSection>
    </Drawer>
  );
}
