'use client';

import { formatDateTime, formatDuration, type ID } from '@helpdesk/api';
import { Alert, Avatar, Badge, Card, EmptyState, Table, TableSkeleton, TD, TH, THead, TR } from '@helpdesk/ui';
import { Clock } from 'lucide-react';
import { errorMessage } from '@/lib/errors';
import { useTicketTime } from '@/lib/queries';

/** Every timer and manual entry on the ticket, newest first. */
export function TimeLog({ ticketId }: { ticketId: ID }) {
  const time = useTicketTime(ticketId);
  if (time.isPending)
    return (
      <Card className="overflow-hidden">
        <TableSkeleton label="Loading time entries" columns={5} rows={3} avatar />
      </Card>
    );
  if (time.isError) return <Alert tone="danger">{errorMessage(time.error)}</Alert>;
  const entries = time.data.entries;

  return (
    <Card className="overflow-hidden">
      {entries.length === 0 ? (
        <EmptyState icon={Clock} title="No time logged yet" description="Start the timer or log time manually from the Time card." />
      ) : (
        <Table>
          <caption className="sr-only">Time entries</caption>
          <THead>
            <tr>
              <TH>Agent</TH>
              <TH className="hidden sm:table-cell">Started</TH>
              <TH>Duration</TH>
              <TH className="hidden md:table-cell">Type</TH>
              <TH className="hidden lg:table-cell">Note</TH>
            </tr>
          </THead>
          <tbody>
            {entries.map((e) => (
              <TR key={e.id}>
                <TD>
                  <span className="flex items-center gap-2 font-semibold whitespace-nowrap">
                    <Avatar name={e.agent.name} size={26} />
                    {e.agent.name}
                  </span>
                  {/* Smaller screens: started, type and note columns are hidden */}
                  <p className="mt-1 text-[12px] text-muted sm:hidden">{formatDateTime(e.startedAt)}</p>
                  {e.note && <p className="mt-0.5 text-[12px] text-ink-2 lg:hidden">{e.note}</p>}
                </TD>
                <TD className="hidden whitespace-nowrap text-muted sm:table-cell">{formatDateTime(e.startedAt)}</TD>
                <TD className="font-semibold whitespace-nowrap tabular-nums">
                  {formatDuration(e.durationSeconds)}
                  {!e.endedAt && <span className="ml-1.5 text-[11.5px] font-semibold text-primary">running</span>}
                </TD>
                <TD className="hidden md:table-cell">
                  <span className="flex flex-wrap gap-1.5">
                    <Badge size="sm" tone={e.billable ? 'green' : 'gray'}>
                      {e.billable ? 'Billable' : 'Non-billable'}
                    </Badge>
                    <Badge size="sm" tone={e.source === 'timer' ? 'blue' : 'purple'}>
                      {e.source === 'timer' ? 'Timer' : 'Manual'}
                    </Badge>
                  </span>
                </TD>
                <TD className="hidden max-w-[280px] text-ink-2 lg:table-cell">{e.note ?? <span className="text-faint">—</span>}</TD>
              </TR>
            ))}
          </tbody>
        </Table>
      )}
    </Card>
  );
}
