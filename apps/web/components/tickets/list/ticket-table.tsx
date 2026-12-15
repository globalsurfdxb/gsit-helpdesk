'use client';

import { formatDateTime, formatRelative, SOURCE_LABELS, type TicketSummary } from '@helpdesk/api';
import { Checkbox, cn, Skeleton, Table, TD, TH, THead, TR } from '@helpdesk/ui';
import { CornerDownRight, Crown, ListTree } from 'lucide-react';
import Link from 'next/link';
import { currentSlaTimer, PriorityBadge, SlaBadge, SOURCE_ICONS, StatusBadge } from '@/components/tickets/ticket-badges';
import { AssigneeCell } from './assignee-cell';
import { useNow } from '@/lib/use-now';

interface TicketTableProps {
  tickets: TicketSummary[];
  loading: boolean;
  selected: Set<string>;
  onToggle: (id: string) => void;
  onToggleAll: (checked: boolean) => void;
  /** Hide the selection column when the agent has no bulk actions */
  selectable: boolean;
}

const Dot = () => (
  <span aria-hidden className="text-faint">
    ·
  </span>
);

function SkeletonRows({ columns }: { columns: number }) {
  return (
    <>
      {Array.from({ length: 6 }, (_, i) => (
        <TR key={i}>
          {Array.from({ length: columns }, (__, j) => (
            <TD key={j} data-select={columns > 8 && j === 0 ? true : undefined}>
              <Skeleton className={j === (columns > 7 ? 1 : 0) ? 'h-9 w-full max-w-md' : 'h-5 w-20'} />
            </TD>
          ))}
        </TR>
      ))}
    </>
  );
}

/** Ticket rows; columns appear as the screen widens (category and created date on large monitors). */
export function TicketTable({ tickets, loading, selected, onToggle, onToggleAll, selectable }: TicketTableProps) {
  const now = useNow();
  const allChecked = tickets.length > 0 && tickets.every((t) => selected.has(t.id));
  const someChecked = !allChecked && tickets.some((t) => selected.has(t.id));
  const columns = selectable ? 9 : 8;

  return (
    <Table aria-busy={loading || undefined}>
      <caption className="sr-only">Tickets</caption>
      <THead>
        <tr>
          {selectable && (
            <TH data-select className="w-10 pr-0 sm:pr-0">
              <Checkbox
                aria-label="Select all tickets on this page"
                checked={allChecked}
                indeterminate={someChecked}
                disabled={!tickets.length}
                onChange={(e) => onToggleAll(e.target.checked)}
              />
            </TH>
          )}
          <TH>Ticket</TH>
          <TH className="hidden sm:table-cell">Status</TH>
          <TH className="hidden md:table-cell">Priority</TH>
          <TH className="hidden lg:table-cell">Agent</TH>
          <TH className="hidden xl:table-cell">Group</TH>
          <TH className="hidden min-[1800px]:table-cell">Category</TH>
          <TH className="hidden md:table-cell">SLA</TH>
          <TH className="hidden xl:table-cell">Last activity</TH>
        </tr>
      </THead>
      <tbody>
        {loading && !tickets.length ? (
          <SkeletonRows columns={columns} />
        ) : (
          tickets.map((t) => {
            const { kind, timer } = currentSlaTimer(t.sla);
            const SourceIcon = SOURCE_ICONS[t.source];
            const vip = t.requester.vip || !!t.company?.vip;
            const checked = selected.has(t.id);
            return (
              <TR key={t.id} className={checked ? 'bg-primary-50/50 hover:bg-primary-50/70' : undefined}>
                {selectable && (
                  <TD data-select className="w-10 pr-0 sm:pr-0">
                    <Checkbox aria-label={`Select ${t.displayId}`} checked={checked} onChange={() => onToggle(t.id)} />
                  </TD>
                )}
                <TD className="w-full max-w-0 sm:min-w-[320px]">
                  {/* Line 1: subject (preview of the last message on hover) */}
                  <div className="flex min-w-0 items-center gap-1.5">
                    <Link
                      href={`/tickets/${t.id}`}
                      title={t.lastActivityPreview ? `${t.subject}\n\n${t.lastActivityPreview}` : t.subject}
                      className="truncate text-[13.5px] font-semibold text-heading hover:text-primary hover:underline"
                    >
                      {t.subject}
                    </Link>
                    {vip && <Crown aria-label={t.requester.vip ? 'VIP contact' : 'VIP company'} className="size-3.5 shrink-0 text-warning" />}
                    {t.childStats && (
                      <span
                        title={`Parent ticket: ${t.childStats.resolved} of ${t.childStats.total} child tickets done`}
                        aria-label={`Parent ticket, ${t.childStats.resolved} of ${t.childStats.total} child tickets done`}
                        className={cn(
                          'inline-flex shrink-0 items-center gap-0.5 rounded px-1 text-[11px] leading-[18px] font-bold tabular-nums',
                          t.childStats.open === 0 ? 'bg-success-50 text-success-700' : 'bg-primary-50 text-primary',
                        )}
                      >
                        <ListTree aria-hidden className="size-3" />
                        {t.childStats.resolved}/{t.childStats.total}
                      </span>
                    )}
                  </div>
                  {/* Line 2: ID · contact · company · channel */}
                  <div className="mt-0.5 flex min-w-0 items-center gap-1.5 text-[12px] whitespace-nowrap text-muted">
                    <span className="font-semibold text-label tabular-nums">{t.displayId}</span>
                    {t.parent && (
                      <Link
                        href={`/tickets/${t.parent.id}`}
                        title={`Child of ${t.parent.displayId}: ${t.parent.subject}`}
                        className="inline-flex shrink-0 items-center gap-0.5 font-semibold text-primary tabular-nums hover:underline"
                      >
                        <CornerDownRight aria-label="Child of" className="size-3" />
                        {t.parent.displayId}
                      </Link>
                    )}
                    <Dot />
                    <span className="truncate text-ink-2">{t.requester.name}</span>
                    {t.company && (
                      <>
                        <Dot />
                        <span className="truncate">{t.company.name}</span>
                      </>
                    )}
                    <Dot />
                    <SourceIcon aria-label={`via ${SOURCE_LABELS[t.source]}`} className="size-3.5 shrink-0" />
                  </div>
                  {/* Phones: the status, priority and SLA columns are hidden, so show them in the row */}
                  <div className="mt-1.5 flex flex-wrap items-center gap-1.5 sm:hidden">
                    <StatusBadge status={t.status} size="sm" />
                    <PriorityBadge priority={t.priority} size="sm" />
                    <SlaBadge timer={timer} label={kind} />
                  </div>
                </TD>
                <TD className="hidden sm:table-cell">
                  <StatusBadge status={t.status} size="sm" />
                </TD>
                <TD className="hidden md:table-cell">
                  <PriorityBadge priority={t.priority} size="sm" />
                </TD>
                <TD className="hidden lg:table-cell">
                  <AssigneeCell ticket={t} />
                </TD>
                <TD className="hidden text-[12.5px] whitespace-nowrap text-ink-2 xl:table-cell">{t.group?.name ?? <span className="text-faint">—</span>}</TD>
                <TD className="hidden text-[12.5px] whitespace-nowrap text-ink-2 min-[1800px]:table-cell">
                  {t.category?.name ?? <span className="text-faint">—</span>}
                </TD>
                <TD className="hidden md:table-cell">
                  <SlaBadge timer={timer} label={kind} />
                </TD>
                <TD className="hidden text-[12.5px] whitespace-nowrap text-muted xl:table-cell">
                  <time dateTime={t.lastActivityAt} title={`Last activity ${formatDateTime(t.lastActivityAt)}\nCreated ${formatDateTime(t.createdAt)}`}>
                    {formatRelative(t.lastActivityAt, now)}
                  </time>
                </TD>
              </TR>
            );
          })
        )}
      </tbody>
    </Table>
  );
}
