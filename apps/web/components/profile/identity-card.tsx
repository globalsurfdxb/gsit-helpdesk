'use client';

import { ALL_PERMISSIONS, availabilityText, PERMISSIONS, type Me } from '@helpdesk/api';
import { Avatar, Badge, Card, DescriptionItem } from '@helpdesk/ui';
import { ChevronRight, Mail, Phone, ShieldCheck } from 'lucide-react';
import { AVAILABILITY_DOT } from '@/components/common/availability';
import { useGroups } from '@/lib/queries';

/**
 * Who the agent is, at a glance: avatar, title, role, groups, contact details, availability and a
 * privileges summary. Sits beside the profile tabs on wide screens, above them on narrow ones.
 */
export function IdentityCard({ me, onShowPrivileges }: { me: Me; onShowPrivileges: () => void }) {
  const groups = useGroups();
  const groupNames = (groups.data ?? []).filter((g) => me.groupIds.includes(g.id)).map((g) => g.name);
  const { grant, deny } = me.permissionOverrides;

  return (
    <Card className="self-start xl:sticky xl:top-[84px]">
      <div className="flex items-center gap-4 border-b border-line-soft px-[22px] py-5 xl:flex-col xl:text-center">
        <Avatar name={me.name} size={64} status={me.availability} />
        <div className="min-w-0">
          <h2 className="truncate text-[17px] font-bold text-heading">{me.name}</h2>
          {me.jobTitle && <p className="text-[13px] text-muted">{me.jobTitle}</p>}
          <div className="mt-2 flex flex-wrap gap-1.5 xl:justify-center">
            <Badge tone="blue">{me.roleName}</Badge>
          </div>
        </div>
      </div>

      <dl className="grid gap-4 px-[22px] py-5 sm:grid-cols-2 xl:grid-cols-1">
        <DescriptionItem label="Work email">
          <span className="flex min-w-0 items-center gap-1.5">
            <Mail aria-hidden className="size-3.5 shrink-0 text-muted" />
            <span className="truncate">{me.email}</span>
          </span>
          <span className="mt-0.5 block text-[11.5px] text-muted">Managed by Microsoft 365</span>
        </DescriptionItem>
        <DescriptionItem label="Phone">
          {me.phone ? (
            <span className="flex items-center gap-1.5">
              <Phone aria-hidden className="size-3.5 shrink-0 text-muted" />
              {me.phone}
            </span>
          ) : (
            <span className="text-muted">Not set</span>
          )}
        </DescriptionItem>
        <DescriptionItem label="Availability">
          <span className="flex items-center gap-2">
            <span aria-hidden className={`size-2 rounded-full ${AVAILABILITY_DOT[me.availability]}`} />
            {availabilityText(me)}
          </span>
          <span className="mt-0.5 block text-[11.5px] text-muted">Change it from the account menu, top right.</span>
        </DescriptionItem>
        <DescriptionItem label="Groups">
          <span className="flex flex-wrap gap-1.5">
            {groupNames.length ? groupNames.map((g) => <Badge key={g}>{g}</Badge>) : <span className="text-muted">No groups</span>}
          </span>
        </DescriptionItem>
      </dl>

      <div className="border-t border-line-soft px-[22px] py-4">
        <button
          type="button"
          onClick={onShowPrivileges}
          className="group flex w-full items-center gap-3 rounded-md text-left focus-visible:shadow-ring focus-visible:outline-none"
        >
          <span className="grid size-9 shrink-0 place-items-center rounded-md bg-primary-50 text-primary">
            <ShieldCheck aria-hidden className="size-[18px]" />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-[13px] font-semibold text-heading group-hover:text-primary">
              {me.permissions.length} of {ALL_PERMISSIONS.length} privileges
            </span>
            <span className="block text-[12px] text-muted">
              From the {me.roleName} role
              {grant.length || deny.length ? ', plus personal changes' : ''}
            </span>
          </span>
          <ChevronRight aria-hidden className="size-4 shrink-0 text-muted group-hover:text-primary" />
        </button>
        {(grant.length > 0 || deny.length > 0) && (
          <ul className="mt-3 flex flex-wrap gap-1.5" aria-label="Personal changes">
            {grant.map((p) => (
              <li key={p}>
                <Badge tone="green" size="sm">
                  + {PERMISSIONS[p].label}
                </Badge>
              </li>
            ))}
            {deny.map((p) => (
              <li key={p}>
                <Badge tone="red" size="sm">
                  − {PERMISSIONS[p].label}
                </Badge>
              </li>
            ))}
          </ul>
        )}
      </div>
    </Card>
  );
}
