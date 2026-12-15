'use client';

/** Combobox options built from API lists; shared by the ticket list and the new ticket form. */
import {
  availabilityText,
  PRIORITY_LABELS,
  SOURCE_LABELS,
  type Agent,
  type Category,
  type Company,
  type Group,
  type Tag,
  type TicketStatusDef,
} from '@helpdesk/api';
import { Avatar, cn, TONE_BADGE, type ComboOption } from '@helpdesk/ui';
import { Crown } from 'lucide-react';

export const toneDot = (tone: TicketStatusDef['tone']) => <span aria-hidden className={cn('size-2 shrink-0 rounded-full', TONE_BADGE[tone].dot)} />;

export const statusOptions = (statuses: TicketStatusDef[]): ComboOption[] =>
  statuses.map((s) => ({ value: s.id, label: s.name, leading: toneDot(s.tone), keywords: s.category }));

export const agentOptions = (agents: Agent[]): ComboOption[] =>
  agents
    .filter((a) => a.active)
    .map((a) => ({
      value: a.id,
      label: a.name,
      description: `${a.roleName} · ${availabilityText(a)}`,
      keywords: a.email,
      leading: <Avatar name={a.name} size={22} status={a.availability} />,
    }));

export const groupOptions = (groups: Group[]): ComboOption[] => groups.map((g) => ({ value: g.id, label: g.name, description: g.description ?? undefined }));

export const companyOptions = (companies: Company[]): ComboOption[] =>
  companies.map((c) => ({
    value: c.id,
    label: c.name,
    description: c.domains.join(', ') || undefined,
    leading: c.vip ? <Crown aria-label="VIP" className="size-3.5 text-warning" /> : undefined,
  }));

export const categoryOptions = (categories: Category[]): ComboOption[] => categories.map((c) => ({ value: c.id, label: c.name }));

/** Tags are stored on tickets by name. */
export const tagOptions = (tags: Tag[]): ComboOption[] => tags.map((t) => ({ value: t.name, label: t.name, leading: toneDot(t.tone) }));

export const PRIORITY_OPTIONS = (Object.keys(PRIORITY_LABELS) as (keyof typeof PRIORITY_LABELS)[]).map((p) => ({ value: p, label: PRIORITY_LABELS[p] }));
export const SOURCE_OPTIONS = (Object.keys(SOURCE_LABELS) as (keyof typeof SOURCE_LABELS)[]).map((s) => ({ value: s, label: SOURCE_LABELS[s] }));

/** Basic address check for creatable email chips; the API validates properly. */
export const normaliseEmail = (text: string) => {
  const value = text.trim().toLowerCase();
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value) ? value : null;
};

/** Tag names: trimmed, lower case, up to 40 characters. */
export const normaliseTag = (text: string) => {
  const value = text.trim().toLowerCase().slice(0, 40);
  return value || null;
};
