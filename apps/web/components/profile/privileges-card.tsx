'use client';

import { PERMISSION_GROUPS, PERMISSIONS, type Me, type Permission } from '@helpdesk/api';
import { Badge, Card, CardBody, CardHeader, cn } from '@helpdesk/ui';
import { Check, X } from 'lucide-react';

const ENTRIES = Object.entries(PERMISSIONS) as [Permission, (typeof PERMISSIONS)[Permission]][];

/** Everything the agent can and cannot do, by group, with personal grants and denials marked. */
export function PrivilegesCard({ me }: { me: Me }) {
  const { grant, deny } = me.permissionOverrides;
  return (
    <Card>
      <CardHeader
        title="My privileges"
        description={`From the ${me.roleName} role${grant.length || deny.length ? ', plus personal changes' : ''}. Ask a Super Admin if you need more.`}
      />
      <CardBody className="columns-1 gap-10 md:columns-2">
        {PERMISSION_GROUPS.map((group) => {
          const entries = ENTRIES.filter(([, p]) => p.group === group);
          const allowed = entries.filter(([key]) => me.permissions.includes(key)).length;
          return (
            <section key={group} aria-labelledby={`perm-${group}`} className="mb-6 break-inside-avoid last:mb-0">
              <h3 id={`perm-${group}`} className="mb-2.5 flex items-center justify-between gap-2 border-b border-line-soft pb-2">
                <span className="text-[11.5px] font-bold tracking-[0.06em] text-label uppercase">{group}</span>
                <span className="text-[12px] font-semibold text-muted tabular-nums">
                  {allowed}/{entries.length}
                </span>
              </h3>
              <ul className="space-y-1.5">
                {entries.map(([key, p]) => {
                  const has = me.permissions.includes(key);
                  return (
                    <li key={key} className="flex items-start gap-2.5 text-[13px]">
                      <span
                        className={cn(
                          'mt-0.5 grid size-[18px] shrink-0 place-items-center rounded-md',
                          has ? 'bg-success-50 text-success-700' : 'bg-[#f1f3f5] text-faint',
                        )}
                      >
                        {has ? <Check className="size-3" aria-label="Allowed" /> : <X className="size-3" aria-label="Not allowed" />}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className={cn('block', has ? 'text-ink' : 'text-muted')}>{p.label}</span>
                        <span className="block text-[12px] text-muted">{p.description}</span>
                      </span>
                      {grant.includes(key) && (
                        <Badge tone="green" size="sm">
                          Granted to you
                        </Badge>
                      )}
                      {deny.includes(key) && (
                        <Badge tone="red" size="sm">
                          Removed for you
                        </Badge>
                      )}
                    </li>
                  );
                })}
              </ul>
            </section>
          );
        })}
      </CardBody>
    </Card>
  );
}
