'use client';

import { PERMISSION_GROUPS, PERMISSIONS, queryKeys, type Permission, type Role } from '@helpdesk/api';
import { Badge, Button, Card, CardHeader, cn, ConfirmDialog, SearchInput, Toggle } from '@helpdesk/ui';
import { Check, Lock, Minus } from 'lucide-react';
import { useState } from 'react';
import { api } from '@/lib/api';
import { useApiMutation } from '@/lib/queries';
import { SUPER_ADMIN_ROLE } from './role-drawer';

const ENTRIES = Object.entries(PERMISSIONS) as [Permission, (typeof PERMISSIONS)[Permission]][];

type Draft = Record<string, Permission[]>;

interface Change {
  role: Role;
  added: Permission[];
  removed: Permission[];
}

function changesOf(roles: Role[], draft: Draft): Change[] {
  return roles
    .filter((r) => draft[r.id])
    .map((r) => {
      const next = draft[r.id]!;
      return { role: r, added: next.filter((p) => !r.permissions.includes(p)), removed: r.permissions.filter((p) => !next.includes(p)) };
    })
    .filter((c) => c.added.length || c.removed.length);
}

/**
 * Every privilege against every role. Agents who manage roles can switch cells on and off; changes
 * are collected and saved together after a summary. Super Admin's column is locked.
 */
export function RoleMatrix({ roles, editable }: { roles: Role[]; editable: boolean }) {
  const [draft, setDraft] = useState<Draft>({});
  const [search, setSearch] = useState('');
  const [diffOnly, setDiffOnly] = useState(false);
  const [confirming, setConfirming] = useState(false);

  const permsOf = (r: Role) => draft[r.id] ?? r.permissions;
  const changes = changesOf(roles, draft);
  const changedCells = new Set(changes.flatMap((c) => [...c.added, ...c.removed].map((p) => `${c.role.id}:${p}`)));

  const save = useApiMutation(
    async (list: Change[]) => {
      for (const c of list) await api.roles.update(c.role.id, { name: c.role.name, description: c.role.description, permissions: draft[c.role.id]! });
      return list;
    },
    {
      invalidate: [queryKeys.roles, queryKeys.agents, queryKeys.me],
      success: (list) => `${list.map((c) => c.role.name).join(', ')} updated`,
      onSuccess: () => {
        setDraft({});
        setConfirming(false);
      },
    },
  );

  const toggle = (r: Role, p: Permission) => {
    const current = permsOf(r);
    const next = current.includes(p) ? current.filter((x) => x !== p) : [...current, p];
    setDraft((d) => ({ ...d, [r.id]: next }));
  };

  const q = search.trim().toLowerCase();
  const rows = ENTRIES.filter(([key, p]) => {
    if (q && !`${p.label} ${p.description} ${p.group}`.toLowerCase().includes(q)) return false;
    if (diffOnly) {
      const values = roles.map((r) => permsOf(r).includes(key));
      return values.some((v) => v !== values[0]);
    }
    return true;
  });

  return (
    <Card>
      <CardHeader
        title="Compare privileges"
        description={editable ? 'Switch a privilege on or off for a role, then save. Super Admin always has everything.' : 'What each role can do.'}
        actions={
          <div className="flex flex-wrap items-center gap-4">
            <Toggle checked={diffOnly} onChange={setDiffOnly} label="Show differences only" />
            <SearchInput label="Search privileges" placeholder="Search privileges" value={search} onValueChange={setSearch} className="w-full sm:w-64" />
          </div>
        }
      />
      <div className="overflow-x-auto">
        <table className="w-full min-w-[640px] border-collapse text-left text-[13px]">
          <caption className="sr-only">Privileges of each role</caption>
          <thead>
            <tr className="border-b border-line-soft bg-subtle">
              <th scope="col" className="px-[22px] py-3 text-[11.5px] font-bold tracking-wide text-muted uppercase">
                Privilege
              </th>
              {roles.map((r) => (
                <th key={r.id} scope="col" className="w-36 border-l border-line-soft px-3 py-3 text-center">
                  <span className="flex items-center justify-center gap-1 text-[12.5px] font-bold text-heading">
                    {r.id === SUPER_ADMIN_ROLE && <Lock aria-label="Locked" className="size-3.5 text-muted" />}
                    {r.name}
                  </span>
                  <span className="block text-[11.5px] font-medium text-muted tabular-nums">{permsOf(r).length} on</span>
                </th>
              ))}
            </tr>
          </thead>
          {PERMISSION_GROUPS.map((group) => {
            const groupRows = rows.filter(([, p]) => p.group === group);
            if (!groupRows.length) return null;
            const total = ENTRIES.filter(([, p]) => p.group === group);
            return (
              <tbody key={group}>
                <tr className="border-b border-line-soft">
                  <th scope="colgroup" className="bg-canvas px-[22px] pt-4 pb-2 text-[11.5px] font-bold tracking-[0.06em] text-label uppercase">
                    {group}
                  </th>
                  {roles.map((r) => (
                    <td
                      key={r.id}
                      className="border-l border-line-soft bg-canvas px-3 pt-4 pb-2 text-center text-[11.5px] font-semibold text-muted tabular-nums"
                    >
                      {total.filter(([k]) => permsOf(r).includes(k)).length}/{total.length}
                    </td>
                  ))}
                </tr>
                {groupRows.map(([key, p]) => (
                  <tr key={key} className="border-b border-line-soft hover:bg-hover">
                    <th scope="row" className="px-[22px] py-2.5 font-normal">
                      <span className="block font-semibold text-ink">{p.label}</span>
                      <span className="block text-[12px] text-muted">{p.description}</span>
                    </th>
                    {roles.map((r) => {
                      const on = permsOf(r).includes(key);
                      const locked = !editable || r.id === SUPER_ADMIN_ROLE;
                      const changed = changedCells.has(`${r.id}:${key}`);
                      const mark = on ? <Check className="size-4" aria-hidden /> : <Minus className="size-4" aria-hidden />;
                      return (
                        <td key={r.id} className="border-l border-line-soft px-3 py-2 text-center">
                          {locked ? (
                            <span
                              className={
                                on ? 'inline-grid size-7 place-items-center rounded-md text-success-700' : 'inline-grid size-7 place-items-center text-faint'
                              }
                            >
                              {mark}
                              <span className="sr-only">{on ? 'Allowed' : 'Not allowed'}</span>
                            </span>
                          ) : (
                            <button
                              type="button"
                              role="switch"
                              aria-checked={on}
                              aria-label={`${p.label} for ${r.name}`}
                              onClick={() => toggle(r, key)}
                              className={cn(
                                'inline-grid size-7 place-items-center rounded-md border transition focus-visible:shadow-ring focus-visible:outline-none',
                                on
                                  ? 'border-success-50 bg-success-50 text-success-700 hover:border-success'
                                  : 'border-line text-faint hover:border-field-hover hover:text-muted',
                                changed && 'ring-2 ring-warning ring-offset-1',
                              )}
                            >
                              {mark}
                            </button>
                          )}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            );
          })}
        </table>
        {rows.length === 0 && (
          <p className="px-[22px] py-8 text-center text-[13px] text-muted">{diffOnly ? 'Every role has the same privileges here.' : 'No privileges match.'}</p>
        )}
      </div>

      {changes.length > 0 && (
        <div
          className="sticky bottom-0 flex flex-wrap items-center gap-3 rounded-b-lg border-t border-line bg-surface/95 px-[22px] py-3 backdrop-blur"
          aria-live="polite"
        >
          <Badge tone="amber">Unsaved changes</Badge>
          <span className="text-[12.5px] text-ink-2">
            {changes.reduce((n, c) => n + c.added.length + c.removed.length, 0)} privilege changes in {changes.map((c) => c.role.name).join(', ')}
          </span>
          <span className="ml-auto flex gap-2">
            <Button onClick={() => setDraft({})} disabled={save.isPending}>
              Discard
            </Button>
            <Button variant="primary" onClick={() => setConfirming(true)} loading={save.isPending}>
              Save changes
            </Button>
          </span>
        </div>
      )}

      <ConfirmDialog
        open={confirming}
        tone="primary"
        title="Save privilege changes?"
        confirmLabel="Save changes"
        busy={save.isPending}
        onConfirm={() => save.mutate(changes)}
        onCancel={() => setConfirming(false)}
        description="Agents on these roles get the new privileges straight away. Personal grants and denials still apply on top."
      >
        <ul className="mt-3 space-y-2 text-[12.5px]">
          {changes.map((c) => (
            <li key={c.role.id} className="rounded-md bg-subtle px-3 py-2">
              <p className="font-semibold text-heading">
                {c.role.name} <span className="font-normal text-muted">· {c.role.agentCount === 1 ? '1 agent' : `${c.role.agentCount} agents`}</span>
              </p>
              {c.added.length > 0 && <p className="text-success-700">Gains: {c.added.map((p) => PERMISSIONS[p].label).join(', ')}</p>}
              {c.removed.length > 0 && <p className="text-danger-700">Loses: {c.removed.map((p) => PERMISSIONS[p].label).join(', ')}</p>}
            </li>
          ))}
        </ul>
      </ConfirmDialog>
    </Card>
  );
}
