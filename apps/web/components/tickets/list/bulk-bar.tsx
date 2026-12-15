'use client';

import { queryKeys } from '@helpdesk/api';
import { Button } from '@helpdesk/ui';
import { Download, Merge, SlidersHorizontal, UserRoundCheck, X } from 'lucide-react';
import { api } from '@/lib/api';
import { useCan, useMe } from '@/lib/auth';
import { useApiMutation } from '@/lib/queries';

interface BulkBarProps {
  ids: string[];
  onClear: () => void;
  onBulkUpdate: () => void;
  onMerge: () => void;
  onExport: () => void;
}

/** Actions for the ticked tickets. Each action is shown only with its privilege; the API enforces them. */
export function BulkBar({ ids, onClear, onBulkUpdate, onMerge, onExport }: BulkBarProps) {
  const can = useCan();
  const me = useMe();
  const assignToMe = useApiMutation(() => api.tickets.bulkUpdate({ ids, changes: { assigneeId: me.id } }), {
    invalidate: [queryKeys.tickets.all],
    success: (r) => `${r.updated} ticket${r.updated === 1 ? '' : 's'} assigned to you`,
    onSuccess: onClear,
  });

  return (
    <div
      role="region"
      aria-label="Bulk actions"
      className="sticky top-[64px] z-20 flex flex-wrap items-center gap-2 border-b border-primary-100 bg-primary-50/95 px-[18px] py-2.5 backdrop-blur"
    >
      <p className="mr-1 text-[13px] font-bold text-primary" aria-live="polite">
        {ids.length} selected
      </p>
      {can('tickets.bulk_update') && (
        <>
          <Button size="sm" icon={<UserRoundCheck />} loading={assignToMe.isPending} onClick={() => assignToMe.mutate(undefined)}>
            Assign to me
          </Button>
          <Button size="sm" icon={<SlidersHorizontal />} onClick={onBulkUpdate}>
            Bulk update
          </Button>
        </>
      )}
      {can('tickets.merge') && (
        <Button size="sm" icon={<Merge />} onClick={onMerge} disabled={ids.length < 2} title={ids.length < 2 ? 'Select at least two tickets' : undefined}>
          Merge
        </Button>
      )}
      {can('tickets.export') && (
        <Button size="sm" icon={<Download />} onClick={onExport}>
          Export
        </Button>
      )}
      <Button size="sm" variant="ghost" icon={<X />} onClick={onClear} className="ml-auto">
        Clear selection
      </Button>
    </div>
  );
}
