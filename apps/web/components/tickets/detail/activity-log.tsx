'use client';

import { formatDateTime, formatRelative, SOURCE_LABELS, type ActivityAction, type ActivityEvent, type ID, type Source } from '@helpdesk/api';
import { Alert, Card, cn, EmptyState, ListSkeleton, type Tone, TONE_TILE } from '@helpdesk/ui';
import {
  AlarmClockOff,
  ShieldCheck,
  ArrowRightLeft,
  CheckCircle2,
  CirclePause,
  CirclePlay,
  Clock,
  GitMerge,
  History,
  Inbox,
  ListChecks,
  ListTree,
  type LucideIcon,
  Pause,
  Pencil,
  Play,
  PlusCircle,
  Send,
  StickyNote,
  Unlink,
  UserRoundCheck,
  Route,
  UserRoundX,
  WandSparkles,
} from 'lucide-react';
import { errorMessage } from '@/lib/errors';
import { useActivity } from '@/lib/queries';
import { useNow } from '@/lib/use-now';

const ACTIONS: Record<ActivityAction, { label: string; icon: LucideIcon; tone: Tone }> = {
  'ticket.created': { label: 'created the ticket', icon: PlusCircle, tone: 'green' },
  'ticket.updated': { label: 'updated the ticket', icon: Pencil, tone: 'blue' },
  'ticket.assigned': { label: 'changed the assignment', icon: UserRoundCheck, tone: 'purple' },
  'ticket.merged': { label: 'merged tickets', icon: GitMerge, tone: 'teal' },
  'ticket.child_added': { label: 'added child tickets', icon: ListTree, tone: 'blue' },
  'ticket.child_removed': { label: 'unlinked a child ticket', icon: Unlink, tone: 'gray' },
  'ticket.child_resolved': { label: 'finished a child ticket', icon: CheckCircle2, tone: 'green' },
  'ticket.children_resolved': { label: 'noted that every child ticket is done', icon: ListChecks, tone: 'green' },
  'conversation.incoming': { label: 'sent a message', icon: Inbox, tone: 'gray' },
  'conversation.reply': { label: 'replied', icon: Send, tone: 'blue' },
  'conversation.note': { label: 'added a note', icon: StickyNote, tone: 'amber' },
  'timer.started': { label: 'started the timer', icon: Play, tone: 'green' },
  'timer.paused': { label: 'paused the timer', icon: Pause, tone: 'gray' },
  'time.manual_added': { label: 'logged time', icon: Clock, tone: 'teal' },
  'sla.breached': { label: 'SLA target missed', icon: AlarmClockOff, tone: 'red' },
  'sla.recalculated': { label: 'changed the SLA targets', icon: ShieldCheck, tone: 'purple' },
  'sla.paused': { label: 'paused the SLA resolution clock', icon: CirclePause, tone: 'amber' },
  'sla.resumed': { label: 'resumed the SLA resolution clock', icon: CirclePlay, tone: 'blue' },
  'routing.no_agent': { label: 'could not find an agent for round-robin', icon: UserRoundX, tone: 'amber' },
  'routing.classified': { label: 'routed the ticket automatically', icon: Route, tone: 'blue' },
  'macro.applied': { label: 'applied a macro', icon: WandSparkles, tone: 'blue' },
};

const SOURCES: Record<string, string> = { web: 'Web', mobile: 'Mobile app', api: 'API', system: 'System' };
const sourceLabel = (s: ActivityEvent['source']) => SOURCES[s] ?? SOURCE_LABELS[s as Source] ?? s;

function Event({ event, now }: { event: ActivityEvent; now: number }) {
  const meta = ACTIONS[event.action] ?? { label: event.action, icon: History, tone: 'gray' as Tone };
  const Icon = meta.icon;
  return (
    <li className="group relative flex gap-3 pb-5 last:pb-0">
      <span aria-hidden className="absolute top-9 bottom-0 left-[17px] w-px bg-line group-last:hidden" />
      <span className={cn('relative grid size-9 shrink-0 place-items-center rounded-md', TONE_TILE[meta.tone])}>
        <Icon aria-hidden className="size-4" />
      </span>
      <div className="min-w-0 flex-1 pt-1">
        <p className="text-[13px] text-ink">
          <span className="font-bold text-heading">{event.actor.name}</span> {meta.label}
        </p>
        {event.changes.length > 0 && (
          <ul className="mt-1.5 space-y-1">
            {event.changes.map((c, i) => (
              <li key={`${c.field}-${i}`} className="flex flex-wrap items-center gap-1.5 text-[12.5px]">
                <span className="font-semibold text-ink-2">{c.field}:</span>
                <span className="text-muted line-through decoration-faint">{c.from ?? 'None'}</span>
                <ArrowRightLeft aria-label="changed to" className="size-3 text-faint" />
                <span className="font-semibold text-ink">{c.to ?? 'None'}</span>
              </li>
            ))}
          </ul>
        )}
        {event.detail && <p className="mt-1 text-[12.5px] break-words text-ink-2">{event.detail}</p>}
        <p className="mt-1 flex flex-wrap items-center gap-x-2 text-[11.5px] text-faint">
          <time dateTime={event.createdAt} title={formatDateTime(event.createdAt)}>
            {formatRelative(event.createdAt, now)} · {formatDateTime(event.createdAt)}
          </time>
          <span>· {sourceLabel(event.source)}</span>
          {event.ipAddress && <span>· IP {event.ipAddress}</span>}
        </p>
      </div>
    </li>
  );
}

/** Read-only, append-only audit trail of everything that happened on the ticket. */
export function ActivityLog({ ticketId }: { ticketId: ID }) {
  const activity = useActivity(ticketId);
  const now = useNow();
  if (activity.isPending)
    return (
      <Card>
        <ListSkeleton label="Loading activity" />
      </Card>
    );
  if (activity.isError) return <Alert tone="danger">{errorMessage(activity.error)}</Alert>;
  return (
    <Card className="px-5 py-5">
      {activity.data.length === 0 ? (
        <EmptyState icon={History} title="No activity yet" />
      ) : (
        <ol aria-label="Activity log, newest first">
          {activity.data.map((e) => (
            <Event key={e.id} event={e} now={now} />
          ))}
        </ol>
      )}
    </Card>
  );
}
