'use client';

import { queryKeys, type TicketSummary } from '@helpdesk/api';
import { Alert, Button, Drawer } from '@helpdesk/ui';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { StatusBadge } from '@/components/tickets/ticket-badges';
import { api } from '@/lib/api';
import { errorMessage } from '@/lib/errors';
import { useApiMutation } from '@/lib/queries';
import { RadioCards } from '@/components/common/radio-cards';

function MergeForm({ tickets, onClose, onMerged }: { tickets: TicketSummary[]; onClose: () => void; onMerged: () => void }) {
  const router = useRouter();
  // Default primary: the oldest ticket, which usually holds the original request
  const [primaryId, setPrimaryId] = useState(() => [...tickets].sort((a, b) => a.number - b.number)[0]?.id ?? '');
  const primary = tickets.find((t) => t.id === primaryId);
  const secondaries = tickets.filter((t) => t.id !== primaryId);
  // Parent and child tickets can't be merged (the API refuses too); say so before the agent tries
  const linked = tickets.filter((t) => t.parent || t.childStats);

  const merge = useApiMutation(() => api.tickets.merge({ primaryId, secondaryIds: secondaries.map((t) => t.id) }), {
    invalidate: [queryKeys.tickets.all],
    success: (t) => `Merged into ${t.displayId}`,
    toastErrors: false,
    onSuccess: (t) => {
      onMerged();
      router.push(`/tickets/${t.id}`);
    },
  });

  return (
    <Drawer
      open
      onClose={onClose}
      variant="modal"
      size="lg"
      busy={merge.isPending}
      title={`Merge ${tickets.length} tickets`}
      description="Choose the primary ticket. The others are merged into it."
      footer={
        <>
          <Button onClick={onClose} disabled={merge.isPending}>
            Cancel
          </Button>
          <Button variant="primary" loading={merge.isPending} disabled={!primary || linked.length > 0} onClick={() => merge.mutate(undefined)}>
            Merge into {primary?.displayId}
          </Button>
        </>
      }
    >
      <div className="space-y-5">
        {merge.isError && <Alert tone="danger">{errorMessage(merge.error)}</Alert>}
        {linked.length > 0 && (
          <Alert tone="info" title="Parent and child tickets can’t be merged">
            {linked.map((t) => `${t.displayId} is ${t.parent ? `a child of ${t.parent.displayId}` : 'a parent ticket'}`).join('; ')}. Merging would close one of
            them and break the link. Unlink them first, or leave them out of the selection.
          </Alert>
        )}
        <RadioCards
          legend="Primary ticket"
          value={primaryId}
          onChange={setPrimaryId}
          options={tickets.map((t) => ({
            value: t.id,
            label: (
              <span className="flex flex-wrap items-center gap-2">
                <span className="text-label tabular-nums">{t.displayId}</span>
                <span className="max-w-full min-w-0 truncate">{t.subject}</span>
              </span>
            ),
            description: (
              <span className="mt-1 flex flex-wrap items-center gap-2">
                <StatusBadge status={t.status} size="sm" />
                {t.requester.name}
                {t.company ? ` · ${t.company.name}` : ''}
              </span>
            ),
          }))}
        />
        <Alert tone="warning" title="This cannot be undone">
          {secondaries.map((t) => t.displayId).join(', ')} will be closed and linked to {primary?.displayId}. Their conversations are copied to{' '}
          {primary?.displayId} as a private note, and their Cc addresses are added to it.
        </Alert>
      </div>
    </Drawer>
  );
}

/** Merges two or more selected tickets (needs the “Merge tickets” privilege; the API enforces it). */
export function MergeDialog({ tickets, onClose, onMerged }: { tickets: TicketSummary[] | null; onClose: () => void; onMerged: () => void }) {
  if (!tickets) return null;
  return <MergeForm tickets={tickets} onClose={onClose} onMerged={onMerged} />;
}
