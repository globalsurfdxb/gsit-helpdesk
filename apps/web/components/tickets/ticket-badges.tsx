'use client';

import {
  formatRelative,
  PRIORITY_LABELS,
  SLA_LABELS,
  SOURCE_LABELS,
  type Priority,
  type SlaTimer,
  type Source,
  type TicketSla,
  type TicketStatusDef,
} from '@helpdesk/api';
import { Badge, cn, type Tone } from '@helpdesk/ui';
import { Building, Crown, Globe, Mail, MessageCircle, MessagesSquare, Phone, UserRound } from 'lucide-react';
import { useNow } from '@/lib/use-now';

export function StatusBadge({ status, size }: { status: Pick<TicketStatusDef, 'name' | 'tone'>; size?: 'sm' | 'md' }) {
  return (
    <Badge tone={status.tone} dot size={size}>
      {status.name}
    </Badge>
  );
}

const PRIORITY_TONE: Record<Priority, Tone> = { low: 'gray', medium: 'blue', high: 'orange', urgent: 'red' };
const PRIORITY_BARS: Record<Priority, number> = { low: 1, medium: 2, high: 3, urgent: 4 };

/** Priority with a 4-step bar so it reads without colour. */
export function PriorityBadge({ priority, size }: { priority: Priority; size?: 'sm' | 'md' }) {
  const bars = PRIORITY_BARS[priority];
  return (
    <Badge
      tone={PRIORITY_TONE[priority]}
      size={size}
      icon={
        <span aria-hidden className="inline-flex h-2.5 items-end gap-px">
          {[1, 2, 3, 4].map((b) => (
            <span key={b} className={cn('w-[3px] rounded-[1px] bg-current', b > bars && 'opacity-25')} style={{ height: `${b * 25}%` }} />
          ))}
        </span>
      }
    >
      {PRIORITY_LABELS[priority]}
    </Badge>
  );
}

export const SOURCE_ICONS: Record<Source, typeof Mail> = {
  email: Mail,
  whatsapp: MessageCircle,
  chat: MessagesSquare,
  phone: Phone,
  portal: Globe,
  walk_in: UserRound,
};

/** Channel the ticket came from (email, WhatsApp, website chat…). */
export function SourceLabel({ source, className }: { source: Source; className?: string }) {
  const Icon = SOURCE_ICONS[source];
  return (
    <span className={cn('inline-flex items-center gap-1.5 text-[12px] text-muted', className)}>
      <Icon aria-hidden className={cn('size-3.5', source === 'whatsapp' && 'text-[#1f9d63]')} />
      {SOURCE_LABELS[source]}
    </span>
  );
}

export function VipBadge({ size = 'sm', label = 'VIP' }: { size?: 'sm' | 'md'; label?: string }) {
  return (
    <Badge tone="amber" size={size} icon={<Crown aria-hidden />} title="VIP client">
      {label}
    </Badge>
  );
}

export function CompanyLabel({ name, vip }: { name: string; vip?: boolean }) {
  return (
    <span className="inline-flex min-w-0 items-center gap-1 text-[12px] text-muted">
      <Building aria-hidden className="size-3.5 shrink-0" />
      <span className="truncate">{name}</span>
      {vip && <Crown aria-label="VIP" className="size-3.5 shrink-0 text-warning" />}
    </span>
  );
}

const SLA_TONE: Record<SlaTimer['state'], Tone> = { on_track: 'green', at_risk: 'amber', breached: 'red', met: 'teal', paused: 'gray' };

/** The SLA timer that matters now: first response until answered, then resolution. */
export function currentSlaTimer(sla: TicketSla): { kind: 'First response' | 'Resolution'; timer: SlaTimer } {
  return sla.firstResponse.completedAt ? { kind: 'Resolution', timer: sla.resolution } : { kind: 'First response', timer: sla.firstResponse };
}

/** "Due in 25m" / "Overdue by 2h" / "Met" with tone; recomputes the relative time every 30s. */
export function SlaBadge({ timer, label, size = 'sm' }: { timer: SlaTimer; label?: string; size?: 'sm' | 'md' }) {
  const now = useNow();
  const text =
    timer.state === 'met' || timer.state === 'paused'
      ? SLA_LABELS[timer.state]
      : timer.state === 'breached'
        ? `Overdue ${formatRelative(timer.dueAt, now).replace(' ago', '')}`
        : `Due ${formatRelative(timer.dueAt, now)}`;
  return (
    <Badge tone={SLA_TONE[timer.state]} dot size={size} title={label ? `${label}: ${SLA_LABELS[timer.state]}` : SLA_LABELS[timer.state]}>
      {text}
    </Badge>
  );
}
