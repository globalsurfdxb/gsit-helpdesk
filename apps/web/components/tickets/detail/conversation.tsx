'use client';

import {
  formatDateTime,
  formatRelative,
  SOURCE_LABELS,
  type Attachment,
  type ConversationItem,
  type EmailAddress,
  type MissingAttachment,
  type SignatureDoc,
  type Ticket,
} from '@helpdesk/api';
import { Alert, Avatar, Badge, cn, Skeleton, type Tone } from '@helpdesk/ui';
import type { UseQueryResult } from '@tanstack/react-query';
import { AlertCircle, Check, CheckCheck, ChevronDown, ExternalLink, FileWarning, Globe2, Lock, type LucideIcon } from 'lucide-react';
import { useState } from 'react';
import { AttachmentList } from '@/components/common/attachments';
import { SignatureView } from '@/components/common/signature-view';
import { errorMessage } from '@/lib/errors';
import { useNow } from '@/lib/use-now';
import { SOURCE_ICONS } from '../ticket-badges';

const KIND_STYLE: Record<ConversationItem['kind'], { card: string; label?: { text: string; icon: LucideIcon; tone: Tone } }> = {
  incoming: { card: 'border-line bg-surface' },
  reply: { card: 'border-primary-100 bg-[#f7f9ff]' },
  note_private: {
    card: 'border-[#f6dfa6] bg-[#fffaeb]',
    label: { text: 'Private note', icon: Lock, tone: 'amber' },
  },
  note_public: {
    card: 'border-[#bfe6ee] bg-[#f1fafc]',
    label: { text: 'Public note', icon: Globe2, tone: 'teal' },
  },
};

const DELIVERY: Record<NonNullable<ConversationItem['status']>, { label: string; icon: LucideIcon; className: string }> = {
  sent: { label: 'Sent', icon: Check, className: 'text-muted' },
  delivered: { label: 'Delivered', icon: CheckCheck, className: 'text-muted' },
  read: { label: 'Read', icon: CheckCheck, className: 'text-primary' },
  failed: { label: 'Not delivered', icon: AlertCircle, className: 'text-danger' },
};

const addresses = (list: EmailAddress[]) => list.map((a) => (a.name ? `${a.name} <${a.email}>` : a.email)).join(', ');
const names = (list: EmailAddress[]) => list.map((a) => a.name ?? a.email).join(', ');

const ROLE_LABEL: Partial<Record<'agent' | 'contact' | 'system', string>> = { contact: 'Client', system: 'System' };

/** One message: a two-line header (who and what, then how and to whom) above the body. */
/** Chat files that stayed in GS Chat (too large, refused type, over the per-ticket limit or not copied) */
function MissingAttachments({ items, chatUrl }: { items: MissingAttachment[]; chatUrl: string | null }) {
  if (!items.length) return null;
  return (
    <ul className="mt-3 flex flex-wrap gap-2" aria-label="Files not copied from the chat">
      {items.map((m, i) => (
        <li
          key={`${m.name}-${i}`}
          className="flex max-w-full min-w-0 items-center gap-2.5 rounded-md border border-dashed border-warning/40 bg-warning-50/60 py-2 pr-3 pl-2.5 text-[12.5px]"
        >
          <FileWarning aria-hidden className="size-4 shrink-0 text-warning-700" />
          <span className="min-w-0">
            <span className="block max-w-[260px] truncate font-semibold text-ink" title={m.name}>
              {m.name}
            </span>
            <span className="block text-[11.5px] text-muted">Not copied from GS Chat · {m.reason}</span>
          </span>
          {chatUrl && (
            <a
              href={chatUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="ml-1 inline-flex shrink-0 items-center gap-1 text-[12px] font-semibold text-primary hover:underline"
            >
              Open chat
              <ExternalLink aria-hidden className="size-3.5" />
            </a>
          )}
        </li>
      ))}
    </ul>
  );
}

function Message({ item, original, now, chatUrl = null }: { item: MessageView; original: boolean; now: number; chatUrl?: string | null }) {
  const [open, setOpen] = useState(false);
  const style = KIND_STYLE[item.kind];
  const KindIcon = style.label?.icon;
  const SourceIcon = SOURCE_ICONS[item.source];
  const delivery = item.status ? DELIVERY[item.status] : null;
  const DeliveryIcon = delivery?.icon;
  const role = ROLE_LABEL[item.authorType];
  const isNote = item.kind === 'note_private' || item.kind === 'note_public';

  const headerRows: [string, string][] = [];
  if (item.from) headerRows.push(['From', addresses([item.from])]);
  if (item.to.length) headerRows.push(['To', addresses(item.to)]);
  if (item.cc.length) headerRows.push(['Cc', addresses(item.cc)]);
  if (item.bcc.length) headerRows.push(['Bcc', addresses(item.bcc)]);
  if (item.subject) headerRows.push(['Subject', item.subject]);
  const detailsId = `msg-${item.id}-details`;

  return (
    <li className={cn('rounded-lg border px-4 py-3.5 shadow-card sm:px-5', style.card)}>
      <div className="flex items-start gap-3">
        <Avatar name={item.author} size={36} tone={item.authorType === 'system' ? 'gray' : undefined} />
        <div className="min-w-0 flex-1">
          {/* Row 1: who, and what kind of message */}
          <div className="flex items-center gap-2">
            <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-2 gap-y-1">
              <p className="truncate text-[14px] font-bold text-heading">{item.author}</p>
              {role && (
                <Badge size="sm" tone="gray">
                  {role}
                </Badge>
              )}
              {original && (
                <Badge size="sm" tone="blue">
                  Original request
                </Badge>
              )}
              {style.label && KindIcon && (
                <Badge size="sm" tone={style.label.tone} icon={<KindIcon />}>
                  {style.label.text}
                </Badge>
              )}
            </div>
            <time dateTime={item.createdAt} title={formatDateTime(item.createdAt)} className="shrink-0 text-[12px] text-muted tabular-nums">
              {formatRelative(item.createdAt, now)}
            </time>
          </div>

          {/* Row 2: channel, recipients and delivery */}
          <div className="mt-1 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[12px] text-muted">
            {isNote ? (
              <span>{item.kind === 'note_private' ? 'Only agents can see this' : 'Visible to everyone on the ticket'}</span>
            ) : (
              <span className="inline-flex items-center gap-1">
                <SourceIcon aria-hidden className="size-3.5" />
                via {SOURCE_LABELS[item.source]}
              </span>
            )}
            {item.to.length > 0 && (
              <>
                <span aria-hidden className="text-faint">
                  ·
                </span>
                <span className="min-w-0 truncate">
                  To {names(item.to)}
                  {item.cc.length > 0 && ` · Cc ${item.cc.length}`}
                </span>
              </>
            )}
            {delivery && DeliveryIcon && (
              <>
                <span aria-hidden className="text-faint">
                  ·
                </span>
                <span className={cn('inline-flex items-center gap-1 font-semibold', delivery.className)}>
                  <DeliveryIcon aria-hidden className="size-3.5" />
                  {delivery.label}
                </span>
              </>
            )}
            {headerRows.length > 0 && (
              <button
                type="button"
                aria-expanded={open}
                aria-controls={detailsId}
                onClick={() => setOpen((o) => !o)}
                className="ml-0.5 inline-flex items-center gap-0.5 rounded font-semibold text-primary hover:underline"
              >
                {open ? 'Hide details' : 'Details'}
                <ChevronDown aria-hidden className={cn('size-3.5 transition-transform', open && 'rotate-180')} />
              </button>
            )}
          </div>

          {open && (
            <dl
              id={detailsId}
              className="mt-2.5 grid grid-cols-[64px_1fr] gap-x-2 gap-y-1 rounded-md border border-line-soft bg-surface/70 px-3 py-2.5 text-[12px]"
            >
              {headerRows.map(([k, v]) => (
                <div key={k} className="contents">
                  <dt className="font-semibold text-label">{k}</dt>
                  <dd className="break-all text-ink-2">{v}</dd>
                </div>
              ))}
            </dl>
          )}
        </div>
      </div>
      {/* A message that only carried files (from a chat) starts with them */}
      <div className="mt-3 border-t border-line-soft pt-3 sm:pl-12 [&>*:first-child]:mt-0">
        {item.body && <div className="text-[13.5px] leading-relaxed break-words whitespace-pre-wrap text-ink">{item.body}</div>}
        {item.signature && <SignatureView doc={item.signature} className="mt-3" />}
        <AttachmentList items={item.attachments} />
        <MissingAttachments items={item.missingAttachments} chatUrl={chatUrl} />
      </div>
    </li>
  );
}

interface MessageView {
  id: string;
  author: string;
  authorType: 'agent' | 'contact' | 'system';
  createdAt: string;
  kind: ConversationItem['kind'];
  source: ConversationItem['source'];
  status?: ConversationItem['status'];
  from?: EmailAddress | null;
  to: EmailAddress[];
  cc: EmailAddress[];
  bcc: EmailAddress[];
  subject?: string | null;
  body: string;
  attachments: Attachment[];
  missingAttachments: MissingAttachment[];
  signature: SignatureDoc | null;
}

const toView = (item: ConversationItem): MessageView => ({
  id: item.id,
  author: item.author.name,
  authorType: item.author.type,
  createdAt: item.createdAt,
  kind: item.kind,
  source: item.source,
  status: item.status,
  from: item.from,
  to: item.to,
  cc: item.cc,
  bcc: item.bcc,
  subject: item.subject,
  body: item.body,
  attachments: item.attachments ?? [],
  missingAttachments: item.missingAttachments ?? [],
  signature: item.signature ?? null,
});

/** Ticket thread, oldest first. The first incoming message is the original request (the ticket description). */
export function Conversation({ ticket, query }: { ticket: Ticket; query: UseQueryResult<ConversationItem[]> }) {
  const now = useNow();
  return (
    <ol aria-label="Conversation" className="space-y-3">
      {query.isPending &&
        [0, 1].map((i) => (
          <li key={i}>
            <Skeleton className="h-28 w-full rounded-lg" />
          </li>
        ))}
      {query.isError && (
        <li>
          <Alert tone="danger" title="The conversation could not be loaded">
            {errorMessage(query.error)}
          </Alert>
        </li>
      )}
      {query.data?.length === 0 && (
        <Message
          original
          now={now}
          item={{
            id: 'description',
            author: ticket.requester.name,
            authorType: 'contact',
            createdAt: ticket.createdAt,
            kind: 'incoming',
            source: ticket.source,
            to: [],
            cc: [],
            bcc: [],
            body: ticket.description,
            attachments: [],
            missingAttachments: [],
            signature: null,
          }}
        />
      )}
      {query.data?.map((item, i) => (
        <Message
          key={item.id}
          item={toView(item)}
          original={i === 0 && item.kind === 'incoming'}
          now={now}
          chatUrl={ticket.externalRef?.source === 'chat' ? (ticket.externalRef.url ?? null) : null}
        />
      ))}
    </ol>
  );
}
