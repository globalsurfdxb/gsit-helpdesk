'use client';

import { PERMISSIONS, type Agent } from '@helpdesk/api';
import { Avatar, Badge, Card, CardHeader, EmptyState, IconButton, ListSkeleton } from '@helpdesk/ui';
import { Pencil, UserCheck } from 'lucide-react';
import { useState } from 'react';
import { LoadError } from '@/components/common/bits';
import { useCan } from '@/lib/auth';
import { useAgents } from '@/lib/queries';
import { AgentDrawer } from './agent-drawer';

/** Agents whose privileges differ from their role: individual grants and denials. */
export function PersonalChanges() {
  const can = useCan();
  const agents = useAgents();
  const [editing, setEditing] = useState<Agent | null>(null);
  const list = (agents.data ?? []).filter((a) => a.permissionOverrides.grant.length || a.permissionOverrides.deny.length);

  return (
    <Card>
      <CardHeader title="Personal changes" description="Agents with privileges granted or removed on top of their role." />
      {agents.isPending ? (
        <ListSkeleton label="Loading agents" rows={2} />
      ) : agents.isError ? (
        <div className="p-5">
          <LoadError error={agents.error} onRetry={() => agents.refetch()} />
        </div>
      ) : list.length === 0 ? (
        <EmptyState icon={UserCheck} title="Everyone follows their role" description="Give or remove a single privilege from an agent's settings." />
      ) : (
        <ul className="divide-y divide-line-soft">
          {list.map((a) => (
            <li key={a.id} className="flex items-start gap-3 px-[22px] py-3.5">
              <Avatar name={a.name} size={32} />
              <div className="min-w-0 flex-1">
                <p className="text-[13.5px] font-semibold text-heading">
                  {a.name} <span className="font-normal text-muted">· {a.roleName}</span>
                </p>
                <ul className="mt-1.5 flex flex-wrap gap-1.5">
                  {a.permissionOverrides.grant.map((p) => (
                    <li key={p}>
                      <Badge tone="green" size="sm">
                        + {PERMISSIONS[p].label}
                      </Badge>
                    </li>
                  ))}
                  {a.permissionOverrides.deny.map((p) => (
                    <li key={p}>
                      <Badge tone="red" size="sm">
                        − {PERMISSIONS[p].label}
                      </Badge>
                    </li>
                  ))}
                </ul>
              </div>
              {can('admin.agents') && (
                <IconButton label={`Edit ${a.name}`} size="sm" onClick={() => setEditing(a)}>
                  <Pencil />
                </IconButton>
              )}
            </li>
          ))}
        </ul>
      )}
      {editing && <AgentDrawer agent={editing} onClose={() => setEditing(null)} />}
    </Card>
  );
}
