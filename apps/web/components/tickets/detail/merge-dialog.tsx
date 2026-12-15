'use client';

import { formatRelative, mergeSchema, type Ticket } from '@helpdesk/api';
import { Alert, Button, Checkbox, ConfirmDialog, Drawer, EmptyState, SearchInput, Spinner } from '@helpdesk/ui';
import { GitMerge, SearchX } from 'lucide-react';
import { useDeferredValue, useState } from 'react';
import { api } from '@/lib/api';
import { check } from '@/lib/errors';
import { useTicketList } from '@/lib/queries';
import { StatusBadge } from '../ticket-badges';
import { useTicketMutation } from './use-ticket-mutation';

/** Merge other tickets into this one (the primary). Secondaries are closed; their messages become private notes here. */
export function MergeDialog({ ticket, onClose }: { ticket: Ticket; onClose: () => void }) {
  const [q, setQ] = useState(ticket.requester.name);
  const query = useDeferredValue(q.trim());
  const [selected, setSelected] = useState<Map<string, string>>(new Map());
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const list = useTicketList({ q: query || undefined, pageSize: 10, sort: 'lastActivityAt', order: 'desc' });
  // Parent and child tickets can't be merged, so they are left out (and this ticket can't merge if it is one)
  const candidates = (list.data?.items ?? []).filter((t) => t.id !== ticket.id && t.status.category !== 'closed' && !t.parent && !t.childStats);
  const linked = ticket.parent ? 'a child ticket' : ticket.childStats ? 'a parent ticket' : null;

  const merge = useTicketMutation(ticket.id, (secondaryIds: string[]) => api.tickets.merge({ primaryId: ticket.id, secondaryIds }), {
    success: (t) => `Merged into ${t.displayId}`,
    onSuccess: onClose,
  });

  const toggle = (id: string, displayId: string) =>
    setSelected((prev) => {
      const next = new Map(prev);
      if (next.has(id)) next.delete(id);
      else next.set(id, displayId);
      return next;
    });

  const review = () => {
    const parsed = check(mergeSchema, { primaryId: ticket.id, secondaryIds: [...selected.keys()] });
    if (!parsed.ok) return setError(parsed.errors.secondaryIds ?? 'Choose at least one ticket');
    setError(null);
    setConfirming(true);
  };

  const names = [...selected.values()].join(', ');
  return (
    <>
      <Drawer
        open
        onClose={onClose}
        variant="modal"
        size="lg"
        title={`Merge into ${ticket.displayId}`}
        description="Choose the duplicate tickets to merge into this one. This ticket stays open as the primary."
        footer={
          <>
            <span className="mr-auto text-[12.5px] text-muted">{selected.size} selected</span>
            <Button onClick={onClose}>Cancel</Button>
            <Button variant="primary" icon={<GitMerge />} onClick={review} disabled={!selected.size || !!linked}>
              Review merge
            </Button>
          </>
        }
      >
        {linked ? (
          <Alert tone="info" title={`${ticket.displayId} is ${linked}`}>
            Parent and child tickets can’t be merged, because merging would close one of them and break the link. Unlink it first, then merge.
          </Alert>
        ) : (
          <>
            <SearchInput label="Search tickets by subject, contact or ID" value={q} onValueChange={setQ} />
            <p className="mt-2 text-[12px] text-muted">Parent and child tickets are not listed; they can’t be merged.</p>
            {error && (
              <Alert tone="danger" className="mt-3">
                {error}
              </Alert>
            )}
            <div className="mt-4 min-h-40" aria-busy={list.isFetching}>
              {list.isPending ? (
                <div className="grid place-items-center py-10 text-primary">
                  <Spinner size={22} label="Searching" />
                </div>
              ) : candidates.length === 0 ? (
                <EmptyState icon={SearchX} title="No other open tickets match" description="Try the contact's name, the company or a ticket ID." />
              ) : (
                <ul className="divide-y divide-line-soft rounded-lg border border-line">
                  {candidates.map((t) => (
                    <li key={t.id} className="px-4 py-3 hover:bg-hover">
                      <Checkbox
                        checked={selected.has(t.id)}
                        onChange={() => toggle(t.id, t.displayId)}
                        label={
                          <span className="flex flex-wrap items-center gap-2">
                            <span className="font-bold text-primary">{t.displayId}</span>
                            <span className="min-w-0 truncate">{t.subject}</span>
                            <StatusBadge status={t.status} size="sm" />
                          </span>
                        }
                        description={`${t.requester.name}${t.company ? ` · ${t.company.name}` : ''} · updated ${formatRelative(t.lastActivityAt)}`}
                      />
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </>
        )}
      </Drawer>
      <ConfirmDialog
        open={confirming}
        tone="primary"
        title={`Merge ${selected.size} ticket${selected.size === 1 ? '' : 's'} into ${ticket.displayId}?`}
        description={`${names} will be closed and linked to ${ticket.displayId}. Their conversations are copied here as private notes and their Cc addresses are added. This cannot be undone.`}
        confirmLabel="Merge tickets"
        busy={merge.isPending}
        onCancel={() => setConfirming(false)}
        onConfirm={() => merge.mutate([...selected.keys()])}
      />
    </>
  );
}
