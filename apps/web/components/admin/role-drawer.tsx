'use client';

import { PERMISSION_GROUPS, PERMISSIONS, queryKeys, roleSchema, type Permission, type Role, type RoleInput } from '@helpdesk/api';
import { Alert, Button, Checkbox, Drawer, Field, Input, Textarea } from '@helpdesk/ui';
import { FormSection, SaveError } from '@/components/common/bits';
import { mergeErrors, useFormState } from '@/components/common/form-state';
import { api } from '@/lib/api';
import { useApiMutation } from '@/lib/queries';

const ENTRIES = Object.entries(PERMISSIONS) as [Permission, (typeof PERMISSIONS)[Permission]][];
export const SUPER_ADMIN_ROLE = 'role_super_admin';

export function RoleDrawer({ role, onClose }: { role: Role | null; onClose: () => void }) {
  const readOnly = role?.id === SUPER_ADMIN_ROLE;
  const form = useFormState<RoleInput>({ name: role?.name ?? '', description: role?.description ?? '', permissions: role?.permissions ?? [] });
  const { values: v, set } = form;
  const save = useApiMutation((input: RoleInput) => (role ? api.roles.update(role.id, input) : api.roles.create(input)), {
    invalidate: [queryKeys.roles, queryKeys.agents, queryKeys.me],
    success: (r) => (role ? `${r.name} updated` : `${r.name} created`),
    toastErrors: false,
    onSuccess: onClose,
  });
  const errors = mergeErrors(form.errors, save.error);

  const toggle = (p: Permission, on: boolean) => set('permissions', on ? [...v.permissions, p] : v.permissions.filter((x) => x !== p));
  const toggleGroup = (keys: Permission[], on: boolean) =>
    set('permissions', on ? [...new Set([...v.permissions, ...keys])] : v.permissions.filter((x) => !keys.includes(x)));

  return (
    <Drawer
      open
      onClose={onClose}
      busy={save.isPending}
      size="lg"
      title={role ? (readOnly ? role.name : `Edit ${role.name}`) : 'New role'}
      description="A role is a set of privileges. Individual agents can be granted or denied extra privileges on top."
      onSubmit={
        readOnly
          ? undefined
          : () => {
              const data = form.validate(roleSchema, v);
              if (data) save.mutate(data);
            }
      }
      footer={
        readOnly ? (
          <Button onClick={onClose}>Close</Button>
        ) : (
          <>
            <Button onClick={onClose} disabled={save.isPending}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" loading={save.isPending}>
              {role ? 'Save changes' : 'Create role'}
            </Button>
          </>
        )
      }
    >
      <SaveError error={save.error} />
      {readOnly && (
        <Alert tone="info" className="mb-5">
          The Super Admin role always has every privilege and can’t be changed.
        </Alert>
      )}
      <FormSection title="Role">
        <Field label="Name" required error={errors.name} hint={role?.system && !readOnly ? 'Built-in role names can’t be changed.' : undefined}>
          <Input value={v.name} onChange={(e) => set('name', e.target.value)} disabled={readOnly || role?.system} />
        </Field>
        <Field label="Description" error={errors.description}>
          <Textarea value={v.description} onChange={(e) => set('description', e.target.value)} rows={2} disabled={readOnly} />
        </Field>
      </FormSection>
      <FormSection title="Privileges" description={`${v.permissions.length} of ${ENTRIES.length} selected`}>
        {PERMISSION_GROUPS.map((group) => {
          const keys = ENTRIES.filter(([, p]) => p.group === group).map(([k]) => k);
          const selected = keys.filter((k) => v.permissions.includes(k)).length;
          return (
            <fieldset key={group} className="rounded-lg border border-line">
              <legend className="sr-only">{group}</legend>
              <div className="flex items-center justify-between border-b border-line-soft bg-subtle px-3.5 py-2.5">
                <Checkbox
                  label={<span className="font-bold">{group}</span>}
                  checked={selected === keys.length}
                  indeterminate={selected > 0 && selected < keys.length}
                  disabled={readOnly}
                  onChange={(e) => toggleGroup(keys, e.target.checked)}
                />
                <span className="text-[11.5px] text-muted">
                  {selected}/{keys.length}
                </span>
              </div>
              <div className="space-y-3 px-3.5 py-3">
                {keys.map((k) => (
                  <Checkbox
                    key={k}
                    label={PERMISSIONS[k].label}
                    description={PERMISSIONS[k].description}
                    checked={v.permissions.includes(k)}
                    disabled={readOnly}
                    onChange={(e) => toggle(k, e.target.checked)}
                  />
                ))}
              </div>
            </fieldset>
          );
        })}
      </FormSection>
    </Drawer>
  );
}
