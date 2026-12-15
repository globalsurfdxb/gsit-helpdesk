'use client';

import { PERMISSION_GROUPS, PERMISSIONS, type Permission } from '@helpdesk/api';
import { Badge } from '@helpdesk/ui';
import { SegmentedRadio } from '@/components/common/bits';

export interface Overrides {
  grant: Permission[];
  deny: Permission[];
}

type Choice = 'role' | 'grant' | 'deny';
const ENTRIES = Object.entries(PERMISSIONS) as [Permission, (typeof PERMISSIONS)[Permission]][];

/**
 * Per-agent privileges on top of the role: keep the role default, grant, or deny each one.
 * Shows the resulting effective state so the admin sees the outcome before saving.
 */
export function PrivilegeOverrides({
  rolePermissions,
  value,
  onChange,
}: {
  rolePermissions: Permission[];
  value: Overrides;
  onChange: (o: Overrides) => void;
}) {
  const choiceOf = (p: Permission): Choice => (value.grant.includes(p) ? 'grant' : value.deny.includes(p) ? 'deny' : 'role');

  const setChoice = (p: Permission, choice: Choice) => {
    const grant = value.grant.filter((x) => x !== p);
    const deny = value.deny.filter((x) => x !== p);
    if (choice === 'grant') grant.push(p);
    if (choice === 'deny') deny.push(p);
    onChange({ grant, deny });
  };

  return (
    <div className="space-y-5">
      {PERMISSION_GROUPS.map((group) => (
        <section key={group} aria-label={group}>
          <h4 className="mb-2 text-[11.5px] font-bold tracking-[0.06em] text-label uppercase">{group}</h4>
          <ul className="divide-y divide-line-soft rounded-lg border border-line">
            {ENTRIES.filter(([, p]) => p.group === group).map(([key, p]) => {
              const inRole = rolePermissions.includes(key);
              const choice = choiceOf(key);
              const effective = choice === 'grant' ? true : choice === 'deny' ? false : inRole;
              return (
                <li key={key} className="flex flex-wrap items-center gap-3 px-3.5 py-2.5">
                  <div className="min-w-[180px] flex-1">
                    <p className="flex flex-wrap items-center gap-1.5 text-[13px] font-semibold text-ink">
                      {p.label}
                      <Badge tone={effective ? 'green' : 'gray'} size="sm">
                        {effective ? 'Allowed' : 'Not allowed'}
                      </Badge>
                    </p>
                    <p className="text-[11.5px] text-muted">{p.description}</p>
                  </div>
                  <SegmentedRadio<Choice>
                    legend={p.label}
                    hideLegend
                    size="sm"
                    name={`perm-${key}`}
                    value={choice}
                    onChange={(c) => setChoice(key, c)}
                    options={[
                      { value: 'role', label: `Role: ${inRole ? 'Yes' : 'No'}` },
                      { value: 'grant', label: 'Grant' },
                      { value: 'deny', label: 'Deny' },
                    ]}
                  />
                </li>
              );
            })}
          </ul>
        </section>
      ))}
    </div>
  );
}
