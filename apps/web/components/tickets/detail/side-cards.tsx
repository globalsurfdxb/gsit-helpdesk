'use client';

import { formatDateTime, type SlaTimer, type Ticket } from '@helpdesk/api';
import { Avatar, Card, CardBody, CardHeader, DescriptionItem } from '@helpdesk/ui';
import { Building2, Mail, MessageCircle, Phone } from 'lucide-react';
import Link from 'next/link';
import { SlaBadge, VipBadge } from '../ticket-badges';

function oneLine(parts: (string | null | undefined)[]) {
  return parts
    .map((p) => p?.trim())
    .filter(Boolean)
    .join(', ');
}

/** Requester and their company, with VIP flags and contact links. */
export function ContactCard({ ticket }: { ticket: Ticket }) {
  const c = ticket.requesterDetail;
  const company = ticket.companyDetail;
  const address = company ? oneLine([company.address.line1, company.address.line2, company.address.city, company.address.country]) : '';
  const link = 'inline-flex min-w-0 items-center gap-2 text-[13px] text-ink-2 hover:text-primary';
  return (
    <Card>
      <CardHeader title="Contact" />
      <CardBody className="space-y-4">
        <div className="flex items-center gap-3">
          <Avatar name={c.name} size={42} />
          <div className="min-w-0">
            <p className="flex flex-wrap items-center gap-1.5 text-[14px] font-bold text-heading">
              {c.name}
              {c.vip && <VipBadge />}
            </p>
            {c.jobTitle && <p className="truncate text-[12.5px] text-muted">{c.jobTitle}</p>}
            <p className="text-[12px] text-muted">
              {c.openTicketCount} open ticket{c.openTicketCount === 1 ? '' : 's'}
            </p>
          </div>
        </div>
        <ul className="space-y-1.5">
          {c.email && (
            <li>
              <a href={`mailto:${c.email}`} className={link}>
                <Mail aria-hidden className="size-4 shrink-0 text-faint" />
                <span className="truncate">{c.email}</span>
              </a>
            </li>
          )}
          {c.phone && (
            <li>
              <a href={`tel:${c.phone.replace(/\s/g, '')}`} className={link}>
                <Phone aria-hidden className="size-4 shrink-0 text-faint" />
                {c.phone}
              </a>
            </li>
          )}
          {c.whatsapp && (
            <li>
              <span className={link}>
                <MessageCircle aria-hidden className="size-4 shrink-0 text-[#1f9d63]" />
                {c.whatsapp} <span className="text-muted">(WhatsApp)</span>
              </span>
            </li>
          )}
        </ul>
        {company && (
          <div className="rounded-lg border border-line-soft bg-subtle px-3.5 py-3">
            <Link href={`/companies/${company.id}`} className="flex items-center gap-2 text-[13.5px] font-bold text-heading hover:text-primary">
              <Building2 aria-hidden className="size-4 text-muted" />
              <span className="min-w-0 truncate">{company.name}</span>
              {company.vip && <VipBadge />}
            </Link>
            <dl className="mt-2.5 grid grid-cols-2 gap-3">
              <DescriptionItem label="Plan">{company.planName ?? 'No plan'}</DescriptionItem>
              <DescriptionItem label="SLA policy">{company.slaPolicyName}</DescriptionItem>
              {address && (
                <DescriptionItem label="Address" className="col-span-2">
                  {address}
                </DescriptionItem>
              )}
            </dl>
          </div>
        )}
      </CardBody>
    </Card>
  );
}

function SlaRow({ label, timer }: { label: string; timer: SlaTimer }) {
  return (
    <div className="flex items-start justify-between gap-3">
      <div className="min-w-0">
        <p className="text-[13px] font-semibold text-ink">{label}</p>
        <p className="text-[12px] text-muted">
          {timer.completedAt
            ? `Done ${formatDateTime(timer.completedAt)}`
            : timer.state === 'paused' && timer.pausedAt
              ? `Paused since ${formatDateTime(timer.pausedAt)}`
              : `Due ${formatDateTime(timer.dueAt)}`}
        </p>
      </div>
      <SlaBadge timer={timer} label={label} />
    </div>
  );
}

export function SlaCard({ ticket }: { ticket: Ticket }) {
  return (
    <Card>
      <CardHeader title="SLA" description={ticket.sla.policyName} />
      <CardBody className="space-y-3.5">
        <SlaRow label="First response" timer={ticket.sla.firstResponse} />
        <SlaRow label="Resolution" timer={ticket.sla.resolution} />
        <p className="border-t border-line-soft pt-3 text-[11.5px] text-muted">
          Counts {ticket.sla.hoursLabel === '24/7' ? 'around the clock (24/7)' : ticket.sla.hoursLabel}.
          {ticket.sla.resolution.state === 'paused' && ' The resolution clock is paused while the ticket waits on the client.'}
        </p>
      </CardBody>
    </Card>
  );
}
