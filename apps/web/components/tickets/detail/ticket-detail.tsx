'use client';

import { ApiError, queryKeys, type ID } from '@helpdesk/api';
import { Button, FieldsSkeleton, Skeleton, SkeletonRegion, TabPanel, Tabs } from '@helpdesk/ui';
import { Globe2, Lock, Reply } from 'lucide-react';
import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { ErrorPage, NoAccessPage, NotFoundPage } from '@/components/common/states';
import { api } from '@/lib/api';
import { useCan } from '@/lib/auth';
import { useConversation, useTicket } from '@/lib/queries';
import { useTicketPresence } from '@/lib/realtime';
import { ActivityLog } from './activity-log';
import { ChildTicketDrawer, type ChildMode } from './child-ticket-drawer';
import { ChildTickets } from './child-tickets';
import { Composer } from './composer';
import { Conversation } from './conversation';
import { TicketHeader, type ComposeMode } from './ticket-header';
import { TicketAside } from './ticket-aside';
import { TimeLog } from './time-log';
import { useDocumentTitle } from '@/lib/use-document-title';

type TabKey = 'conversation' | 'activity' | 'time';

/** Mirrors the real page: header, tabs, conversation and the details column. */
function DetailSkeleton() {
  return (
    <SkeletonRegion label="Loading ticket">
      <Skeleton className="h-3 w-16" />
      <Skeleton className="mt-4 h-3 w-20" />
      <Skeleton className="mt-2.5 h-7 w-[min(560px,80%)]" />
      <div className="mt-3.5 flex gap-2">
        <Skeleton className="h-6 w-16 rounded-md" />
        <Skeleton className="h-6 w-20 rounded-md" />
        <Skeleton className="h-6 w-24 rounded-md" />
      </div>
      <div className="mt-6 grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_380px]">
        <div className="space-y-4">
          <Skeleton className="h-10 w-72 rounded-lg" />
          {[0, 1].map((i) => (
            <div key={i} className="rounded-lg border border-line bg-surface p-5 shadow-card">
              <div className="flex gap-3">
                <Skeleton className="size-9 shrink-0 rounded-md" />
                <div className="flex-1 space-y-2.5">
                  <Skeleton className="h-3 w-40" />
                  <Skeleton className="h-2.5 w-28" />
                  <Skeleton className="mt-4 h-2.5 w-full" />
                  <Skeleton className="h-2.5 w-11/12" />
                  <Skeleton className="h-2.5 w-3/5" />
                </div>
              </div>
            </div>
          ))}
        </div>
        <div className="rounded-lg border border-line bg-surface shadow-card">
          <div className="border-b border-line-soft px-5 py-4">
            <Skeleton className="h-3.5 w-24" />
          </div>
          <div className="p-5">
            <FieldsSkeleton fields={6} />
          </div>
        </div>
      </div>
    </SkeletonRegion>
  );
}

function DetailError({ error, onRetry }: { error: unknown; onRetry: () => void }) {
  const status = error instanceof ApiError ? error.status : 0;
  if (status === 404)
    return (
      <NotFoundPage
        title="Ticket not found"
        description="It may have been deleted or merged, or the link is wrong. Search the ticket list for its ID."
        hrefLabel="Back to tickets"
      />
    );
  if (status === 403) return <NoAccessPage what="tickets outside your groups" />;
  return <ErrorPage title="The ticket could not be loaded" onRetry={onRetry} />;
}

/** Shown under the conversation while the composer is closed. */
function ComposeBar({ onCompose }: { onCompose: (mode: ComposeMode) => void }) {
  return (
    <div className="flex flex-wrap items-center gap-2 rounded-lg border border-line bg-surface px-4 py-3 shadow-card">
      <Button variant="primary" icon={<Reply />} onClick={() => onCompose('reply')}>
        Reply
      </Button>
      <Button icon={<Lock />} onClick={() => onCompose('note_private')}>
        Private note
      </Button>
      <Button icon={<Globe2 />} onClick={() => onCompose('note_public')}>
        Public note
      </Button>
    </div>
  );
}

/** Ticket page: header, conversation/activity/time tabs and the Freshservice-style properties sidebar. */
export function TicketDetail({ id }: { id: ID }) {
  const ticketQuery = useTicket(id);
  const conversation = useConversation(id);
  const queryClient = useQueryClient();
  const [tab, setTab] = useState<TabKey>('conversation');
  const [composeMode, setComposeMode] = useState<ComposeMode>('reply');
  const [composeOpen, setComposeOpen] = useState(false);
  const [childMode, setChildMode] = useState<ChildMode | null>(null);
  const can = useCan();
  const opened = useRef(false);
  // Joined once here so switching tabs never drops the agent from the viewers list
  const presence = useTicketPresence(id);
  useDocumentTitle(ticketQuery.data ? `${ticketQuery.data.displayId} ${ticketQuery.data.subject}` : null);

  // Tell the API the agent opened the ticket once; it may auto-start their timer
  useEffect(() => {
    if (opened.current || !ticketQuery.data) return;
    opened.current = true;
    api.tickets
      .opened(id)
      .then((state) => queryClient.setQueryData(queryKeys.timer, state))
      .catch(() => undefined);
  }, [id, ticketQuery.data, queryClient]);

  if (ticketQuery.isPending) return <DetailSkeleton />;
  if (ticketQuery.isError) return <DetailError error={ticketQuery.error} onRetry={() => ticketQuery.refetch()} />;
  const ticket = ticketQuery.data;
  const idBase = `ticket-${id}`;
  const canWrite = can('tickets.reply') && !ticket.mergedInto;

  // Reply and notes open on demand (from the header or the bar under the conversation)
  function compose(mode: ComposeMode) {
    setTab('conversation');
    setComposeMode(mode);
    setComposeOpen(true);
    requestAnimationFrame(() => document.getElementById(`${idBase}-composer`)?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }));
  }

  return (
    <div>
      <TicketHeader ticket={ticket} viewers={presence.others} onCompose={compose} onAddChildren={setChildMode} />
      <TicketAside ticket={ticket}>
        <ChildTickets ticket={ticket} onAdd={setChildMode} />
        <Tabs<TabKey>
          label="Ticket sections"
          idBase={idBase}
          value={tab}
          onChange={setTab}
          items={[
            { key: 'conversation', label: 'Conversation', count: conversation.data?.length },
            { key: 'activity', label: 'Activity' },
            { key: 'time', label: 'Time log' },
          ]}
        />
        <div className="mt-4">
          {tab === 'conversation' && (
            <TabPanel idBase={idBase} tabKey="conversation" className="space-y-4">
              <Conversation ticket={ticket} query={conversation} />
              {canWrite && !composeOpen && <ComposeBar onCompose={compose} />}
              {!ticket.mergedInto && (
                <div id={`${idBase}-composer`} className="scroll-mt-24">
                  <Composer
                    ticket={ticket}
                    mode={composeMode}
                    open={composeOpen || !canWrite}
                    onModeChange={setComposeMode}
                    onClose={() => setComposeOpen(false)}
                    onTyping={presence.reportTyping}
                    onStopTyping={presence.stopTyping}
                  />
                </div>
              )}
            </TabPanel>
          )}
          {tab === 'activity' && (
            <TabPanel idBase={idBase} tabKey="activity">
              <ActivityLog ticketId={id} />
            </TabPanel>
          )}
          {tab === 'time' && (
            <TabPanel idBase={idBase} tabKey="time">
              <TimeLog ticketId={id} />
            </TabPanel>
          )}
        </div>
      </TicketAside>
      {childMode && <ChildTicketDrawer ticket={ticket} mode={childMode} onModeChange={setChildMode} onClose={() => setChildMode(null)} />}
    </div>
  );
}
