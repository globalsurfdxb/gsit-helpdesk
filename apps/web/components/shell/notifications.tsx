'use client';

import {
  formatDateTime,
  formatPlanDate,
  formatRelative,
  planExpiryPhrase,
  queryKeys,
  type AppNotification,
  type ClientUpdateNotification,
  type OnboardingNotification,
  type PlanExpiryNotification,
  type UnassignedTicketNotification,
} from '@helpdesk/api';
import { Button, cn, Picker, Skeleton, TONE_TILE, useDismiss } from '@helpdesk/ui';
import {
  Bell,
  BellOff,
  Building2,
  CalendarClock,
  CalendarX2,
  CheckCircle2,
  ChevronDown,
  FilePen,
  TriangleAlert,
  UserRoundPlus,
  UserRoundX,
  XCircle,
} from 'lucide-react';
import Link from 'next/link';
import { useCallback, useId, useRef, useState } from 'react';
import { PriorityBadge } from '@/components/tickets/ticket-badges';
import { useAgentOptions } from '@/components/tickets/list/assignee-cell';
import { api } from '@/lib/api';
import { useCan, useMe } from '@/lib/auth';
import { clientUpdateHref, onboardingRequestHref } from '@/lib/nav';
import { useApiMutation, useNotifications } from '@/lib/queries';
import { useNow } from '@/lib/use-now';

const needsAttention = (n: AppNotification) => !n.readAt && !n.resolvedAt;

function AssignAction({ n, onAssigned }: { n: UnassignedTicketNotification; onAssigned: () => void }) {
  const me = useMe();
  const options = useAgentOptions(n.group, me.id);
  const assign = useApiMutation((assigneeId: string) => api.tickets.update(n.ticket.id, { assigneeId }), {
    invalidate: [queryKeys.notifications.all, queryKeys.tickets.lists(), queryKeys.tickets.detail(n.ticket.id), queryKeys.agents],
    success: (t) => `${t.displayId} assigned to ${t.assignee?.name ?? 'agent'}`,
    onSuccess: onAssigned,
  });
  return (
    <Picker
      label={`Assign ${n.ticket.displayId}`}
      options={options}
      value={null}
      onChange={(id) => id && assign.mutate(id)}
      searchPlaceholder="Search agents"
      emptyText="No agents match"
      disabled={assign.isPending}
      trigger={(props, { open }) => (
        <button
          {...props}
          type="button"
          className={cn(
            'inline-flex h-7 items-center gap-1.5 rounded-md border px-2 text-[12px] font-semibold text-primary transition disabled:opacity-60',
            open ? 'border-primary bg-surface shadow-ring' : 'border-field bg-surface hover:border-primary/40 hover:bg-primary-50',
          )}
        >
          <UserRoundPlus aria-hidden className="size-3.5" />
          {assign.isPending ? 'Assigning…' : 'Assign'}
          <ChevronDown aria-hidden className="size-3 opacity-70" />
        </button>
      )}
    />
  );
}

interface RowProps<N> {
  n: N;
  now: number;
  onOpen: () => void;
  onRead: () => void;
}

function NotificationRow(props: RowProps<AppNotification>) {
  const { n } = props;
  if (n.kind === 'onboarding_submitted') return <OnboardingRow {...props} n={n} />;
  if (n.kind === 'client_update_submitted') return <ClientUpdateRow {...props} n={n} />;
  if (n.kind === 'plan_expiry') return <PlanExpiryRow {...props} n={n} />;
  return <UnassignedRow {...props} n={n} />;
}

const EXPIRY_OUTCOME: Record<NonNullable<PlanExpiryNotification['outcome']>, string> = {
  renewed: 'Plan renewed',
  changed: 'Expiry date changed',
  deactivated: 'Company deactivated',
  removed: 'No longer applies',
};

/** A company's plan is about to expire, or has: renew it from the company page */
function PlanExpiryRow({ n, now, onOpen }: RowProps<PlanExpiryNotification>) {
  const fresh = needsAttention(n);
  const href = `/companies/${n.company.id}`;
  const expired = n.stage === 'expired';
  const urgent = expired || n.stage === 'd1';
  const tile = n.outcome ? (n.outcome === 'renewed' ? TONE_TILE.green : TONE_TILE.gray) : urgent ? TONE_TILE.red : TONE_TILE.amber;
  return (
    <li
      className={cn(
        // A row with an open menu (e.g. Assign) sits above the rows below it, whose action bars are layered too
        'relative flex gap-3 border-b border-line-soft px-4 py-3 last:border-b-0 has-[[aria-expanded=true]]:z-20',
        fresh && 'bg-primary-50/45',
      )}
    >
      <span aria-hidden className={cn('mt-0.5 grid size-8 shrink-0 place-items-center rounded-md', tile)}>
        {n.outcome === 'renewed' ? <CheckCircle2 className="size-4" /> : expired ? <CalendarX2 className="size-4" /> : <CalendarClock className="size-4" />}
      </span>
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2">
          <span className="text-[11.5px] font-bold tracking-wide text-primary uppercase">Plan expiry</span>
          {n.company.planName && <span className="truncate text-[12px] font-bold text-ink-2">{n.company.planName}</span>}
          <time dateTime={n.createdAt} title={formatDateTime(n.createdAt)} className="ml-auto shrink-0 text-[11.5px] text-faint">
            {formatRelative(n.createdAt, now)}
          </time>
        </div>
        <Link
          href={href}
          onClick={onOpen}
          className="mt-1 block truncate text-[13px] font-semibold text-heading after:absolute after:inset-0 hover:text-primary"
        >
          {n.company.name}
        </Link>
        <p className="mt-0.5 text-[12px] text-muted">
          {expired
            ? `Expired on ${formatPlanDate(n.expiresOn)}. New tickets are blocked until it is renewed.`
            : `${planExpiryPhrase(n.daysLeft)} · ${formatPlanDate(n.expiresOn)}`}
        </p>
        <div className="relative z-10 mt-2 flex flex-wrap items-center gap-2">
          {n.outcome ? (
            <span className={cn('inline-flex items-center gap-1.5 text-[12px] font-semibold', n.outcome === 'renewed' ? 'text-success-700' : 'text-muted')}>
              {n.outcome === 'renewed' && <CheckCircle2 aria-hidden className="size-3.5" />}
              {EXPIRY_OUTCOME[n.outcome]}
            </span>
          ) : (
            <Link
              href={href}
              onClick={onOpen}
              className="inline-flex h-7 items-center rounded-md border border-field bg-surface px-2 text-[12px] font-semibold text-primary hover:border-primary/40 hover:bg-primary-50"
            >
              Renew plan
            </Link>
          )}
        </div>
      </div>
      {fresh && <span aria-label="Unread" className="absolute top-4 right-2 size-1.5 rounded-full bg-primary" />}
    </li>
  );
}

/** An existing client sent changes to their details: review them, or see who decided */
function ClientUpdateRow({ n, now, onOpen }: RowProps<ClientUpdateNotification>) {
  const fresh = needsAttention(n);
  const href = clientUpdateHref(n.request.id);
  const approved = n.outcome === 'approved';
  const count = n.request.changeCount;
  return (
    <li
      className={cn(
        // A row with an open menu (e.g. Assign) sits above the rows below it, whose action bars are layered too
        'relative flex gap-3 border-b border-line-soft px-4 py-3 last:border-b-0 has-[[aria-expanded=true]]:z-20',
        fresh && 'bg-primary-50/45',
      )}
    >
      <span
        aria-hidden
        className={cn('mt-0.5 grid size-8 shrink-0 place-items-center rounded-md', n.outcome ? (approved ? TONE_TILE.green : TONE_TILE.gray) : TONE_TILE.blue)}
      >
        {n.outcome ? approved ? <CheckCircle2 className="size-4" /> : <XCircle className="size-4" /> : <FilePen className="size-4" />}
      </span>
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2">
          <span className="text-[11.5px] font-bold tracking-wide text-primary uppercase">Client update</span>
          <span className="text-[12px] font-bold text-ink-2 tabular-nums">{n.request.reference}</span>
          <time dateTime={n.createdAt} title={formatDateTime(n.createdAt)} className="ml-auto shrink-0 text-[11.5px] text-faint">
            {formatRelative(n.createdAt, now)}
          </time>
        </div>
        <Link
          href={href}
          onClick={onOpen}
          className="mt-1 block truncate text-[13px] font-semibold text-heading after:absolute after:inset-0 hover:text-primary"
        >
          {n.request.companyName}
        </Link>
        <p className="mt-0.5 text-[12px] text-muted">
          {count === 0 ? 'Confirmed their details, no changes' : `Sent ${count} ${count === 1 ? 'change' : 'changes'} to their details`}
        </p>
        <div className="relative z-10 mt-2 flex flex-wrap items-center gap-2">
          {n.outcome ? (
            <span className={cn('inline-flex items-center gap-1.5 text-[12px] font-semibold', approved ? 'text-success-700' : 'text-muted')}>
              {approved ? <CheckCircle2 aria-hidden className="size-3.5" /> : <XCircle aria-hidden className="size-3.5" />}
              {approved ? 'Approved' : 'Rejected'} by {n.decidedBy?.name ?? 'an agent'}
            </span>
          ) : (
            <Link
              href={href}
              onClick={onOpen}
              className="inline-flex h-7 items-center rounded-md border border-field bg-surface px-2 text-[12px] font-semibold text-primary hover:border-primary/40 hover:bg-primary-50"
            >
              Review changes
            </Link>
          )}
        </div>
      </div>
      {fresh && <span aria-label="Unread" className="absolute top-4 right-2 size-1.5 rounded-full bg-primary" />}
    </li>
  );
}

/** A client sent the onboarding form: review it, or see who approved or rejected it */
function OnboardingRow({ n, now, onOpen }: RowProps<OnboardingNotification>) {
  const fresh = needsAttention(n);
  const href = onboardingRequestHref(n.submission.id);
  const approved = n.outcome === 'approved';
  return (
    <li
      className={cn(
        // A row with an open menu (e.g. Assign) sits above the rows below it, whose action bars are layered too
        'relative flex gap-3 border-b border-line-soft px-4 py-3 last:border-b-0 has-[[aria-expanded=true]]:z-20',
        fresh && 'bg-primary-50/45',
      )}
    >
      <span
        aria-hidden
        className={cn('mt-0.5 grid size-8 shrink-0 place-items-center rounded-md', n.outcome ? (approved ? TONE_TILE.green : TONE_TILE.gray) : TONE_TILE.blue)}
      >
        {n.outcome ? approved ? <CheckCircle2 className="size-4" /> : <XCircle className="size-4" /> : <Building2 className="size-4" />}
      </span>
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2">
          <span className="text-[11.5px] font-bold tracking-wide text-primary uppercase">Onboarding</span>
          <span className="text-[12px] font-bold text-ink-2 tabular-nums">{n.submission.reference}</span>
          <time dateTime={n.createdAt} title={formatDateTime(n.createdAt)} className="ml-auto shrink-0 text-[11.5px] text-faint">
            {formatRelative(n.createdAt, now)}
          </time>
        </div>
        <Link
          href={href}
          onClick={onOpen}
          className="mt-1 block truncate text-[13px] font-semibold text-heading after:absolute after:inset-0 hover:text-primary"
        >
          {n.submission.companyName}
        </Link>
        <p className="mt-0.5 text-[12px] text-muted">Sent their details{n.submission.contactName ? ` · ${n.submission.contactName}` : ''}</p>
        <div className="relative z-10 mt-2 flex flex-wrap items-center gap-2">
          {n.outcome ? (
            <span className={cn('inline-flex items-center gap-1.5 text-[12px] font-semibold', approved ? 'text-success-700' : 'text-muted')}>
              {approved ? <CheckCircle2 aria-hidden className="size-3.5" /> : <XCircle aria-hidden className="size-3.5" />}
              {approved ? 'Approved' : 'Rejected'} by {n.decidedBy?.name ?? 'an agent'}
            </span>
          ) : (
            <>
              {n.possibleDuplicate && (
                <span className="inline-flex items-center gap-1 text-[12px] font-semibold text-warning-700">
                  <TriangleAlert aria-hidden className="size-3.5" />
                  Possible duplicate
                </span>
              )}
              <Link
                href={href}
                onClick={onOpen}
                className="inline-flex h-7 items-center rounded-md border border-field bg-surface px-2 text-[12px] font-semibold text-primary hover:border-primary/40 hover:bg-primary-50"
              >
                Review request
              </Link>
            </>
          )}
        </div>
      </div>
      {fresh && <span aria-label="Unread" className="absolute top-4 right-2 size-1.5 rounded-full bg-primary" />}
    </li>
  );
}

function UnassignedRow({ n, now, onOpen, onRead }: RowProps<UnassignedTicketNotification>) {
  const can = useCan();
  const fresh = needsAttention(n);
  return (
    <li
      className={cn(
        // A row with an open menu (e.g. Assign) sits above the rows below it, whose action bars are layered too
        'relative flex gap-3 border-b border-line-soft px-4 py-3 last:border-b-0 has-[[aria-expanded=true]]:z-20',
        fresh && 'bg-primary-50/45',
      )}
    >
      <span aria-hidden className={cn('mt-0.5 grid size-8 shrink-0 place-items-center rounded-md', n.resolvedAt ? TONE_TILE.green : TONE_TILE.amber)}>
        {n.resolvedAt ? <CheckCircle2 className="size-4" /> : <UserRoundX className="size-4" />}
      </span>
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2">
          <PriorityBadge priority={n.ticket.priority} size="sm" />
          <span className="text-[12px] font-bold text-primary tabular-nums">{n.ticket.displayId}</span>
          <time dateTime={n.createdAt} title={formatDateTime(n.createdAt)} className="ml-auto shrink-0 text-[11.5px] text-faint">
            {formatRelative(n.createdAt, now)}
          </time>
        </div>
        <Link
          href={`/tickets/${n.ticket.id}`}
          onClick={onOpen}
          className="mt-1 block truncate text-[13px] font-semibold text-heading after:absolute after:inset-0 hover:text-primary"
        >
          {n.ticket.subject}
        </Link>
        <p className="mt-0.5 text-[12px] text-muted">
          Unassigned in {n.group.name} · {n.reason}
        </p>
        {/* Above the row-wide link so the buttons stay clickable */}
        <div className="relative z-10 mt-2 flex flex-wrap items-center gap-2">
          {n.resolvedAt ? (
            <span className="inline-flex items-center gap-1.5 text-[12px] font-semibold text-success-700">
              <CheckCircle2 aria-hidden className="size-3.5" />
              Assigned to {n.assignedTo?.name ?? 'an agent'}
            </span>
          ) : can('tickets.assign') ? (
            <AssignAction n={n} onAssigned={onRead} />
          ) : null}
          <Link
            href={`/tickets/${n.ticket.id}`}
            onClick={onOpen}
            className="rounded-md px-1.5 py-1 text-[12px] font-semibold text-ink-2 hover:bg-hover hover:text-primary"
          >
            Open ticket
          </Link>
        </div>
      </div>
      {fresh && <span aria-label="Unread" className="absolute top-4 right-2 size-1.5 rounded-full bg-primary" />}
    </li>
  );
}

/** Bell in the top bar with an unread count; opens alerts about tickets that need an agent and client onboarding requests. */
export function NotificationBell() {
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);
  const panelId = useId();
  const now = useNow(60_000);
  const list = useNotifications();
  const items = list.data?.items ?? [];
  const unread = list.data?.unreadCount ?? 0;

  const close = useCallback(() => setOpen(false), []);
  useDismiss(open, [wrapRef], close);

  const markRead = useApiMutation((id: string) => api.notifications.read(id), {
    invalidate: [queryKeys.notifications.all],
    toastErrors: false,
  });
  const markAll = useApiMutation(() => api.notifications.readAll(), {
    invalidate: [queryKeys.notifications.all],
  });
  const readIfNeeded = (n: AppNotification) => {
    if (!n.readAt) markRead.mutate(n.id);
  };

  return (
    <div ref={wrapRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        aria-label={unread ? `Notifications, ${unread} unread` : 'Notifications'}
        className="relative grid size-9 place-items-center rounded-md text-top-text transition hover:bg-white/9 hover:text-white aria-expanded:bg-white/10 aria-expanded:text-white"
      >
        <Bell className="size-[18px]" aria-hidden />
        {unread > 0 && (
          <span
            aria-hidden
            className="absolute top-1 right-1 grid h-4 min-w-4 place-items-center rounded-full bg-danger px-1 text-[10px] leading-none font-bold text-white ring-2 ring-[#16204a]"
          >
            {unread > 9 ? '9+' : unread}
          </span>
        )}
      </button>
      {open && (
        <div
          id={panelId}
          role="dialog"
          aria-label="Notifications"
          className="absolute top-full right-0 z-50 mt-2 w-[400px] animate-pop-in overflow-hidden rounded-lg border border-line bg-surface text-ink shadow-pop max-sm:fixed max-sm:inset-x-2 max-sm:top-[60px] max-sm:mt-0 max-sm:w-auto"
        >
          <header className="flex items-center gap-2 border-b border-line-soft px-4 py-3">
            <h2 className="text-[14.5px] font-bold text-heading">Notifications</h2>
            {unread > 0 && <span className="rounded-full bg-primary-50 px-2 py-0.5 text-[11.5px] font-bold text-primary tabular-nums">{unread} new</span>}
            <Button size="sm" variant="ghost" className="ml-auto" disabled={unread === 0 || markAll.isPending} onClick={() => markAll.mutate(undefined)}>
              Mark all as read
            </Button>
          </header>
          {list.isPending ? (
            <div aria-busy="true" aria-label="Loading notifications" className="grid gap-4 p-4">
              {[0, 1].map((i) => (
                <div key={i} className="flex gap-3">
                  <Skeleton className="size-8 shrink-0" />
                  <div className="grid flex-1 gap-2">
                    <Skeleton className="h-3 w-1/3" />
                    <Skeleton className="h-3 w-4/5" />
                    <Skeleton className="h-3 w-1/2" />
                  </div>
                </div>
              ))}
            </div>
          ) : items.length === 0 ? (
            <div className="flex flex-col items-center px-6 py-10 text-center">
              <span className={cn('grid size-11 place-items-center rounded-lg', TONE_TILE.gray)}>
                <BellOff aria-hidden className="size-5" />
              </span>
              <p className="mt-3 text-[13.5px] font-bold text-heading">You’re all caught up</p>
              <p className="mt-1 text-[12.5px] text-muted">
                Tickets that no agent could take, new client onboarding requests and changes clients send appear here.
              </p>
            </div>
          ) : (
            <ul aria-label="Notifications, newest first" className="max-h-[min(480px,70vh)] overflow-y-auto">
              {items.map((n) => (
                <NotificationRow
                  key={n.id}
                  n={n}
                  now={now}
                  onRead={() => readIfNeeded(n)}
                  onOpen={() => {
                    readIfNeeded(n);
                    close();
                  }}
                />
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
