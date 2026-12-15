'use client';

import { formatDuration, manualTimeSchema, type Ticket } from '@helpdesk/api';
import { Button, Card, CardBody, CardHeader, Drawer, Field, Input, Skeleton, Textarea, Toggle } from '@helpdesk/ui';
import { Pause, Play, Plus, Timer } from 'lucide-react';
import { useState } from 'react';
import { api } from '@/lib/api';
import { apiFieldErrors, check } from '@/lib/errors';
import { useTicketTime, useTimer } from '@/lib/queries';
import { useNow } from '@/lib/use-now';
import { useTicketMutation } from './use-ticket-mutation';

function LogTimeDrawer({ ticket, onClose }: { ticket: Ticket; onClose: () => void }) {
  const [hours, setHours] = useState('0');
  const [minutes, setMinutes] = useState('30');
  const [billable, setBillable] = useState(true);
  const [note, setNote] = useState('');
  const [startedAt, setStartedAt] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});

  const add = useTicketMutation(ticket.id, (input: Parameters<typeof api.tickets.addTime>[1]) => api.tickets.addTime(ticket.id, input), {
    success: 'Time logged',
    toastErrors: false,
    onSuccess: onClose,
  });

  const submit = () => {
    const durationSeconds = (Number(hours) || 0) * 3600 + (Number(minutes) || 0) * 60;
    const parsed = check(manualTimeSchema, {
      durationSeconds,
      billable,
      note,
      startedAt: startedAt ? new Date(startedAt).toISOString() : undefined,
    });
    if (!parsed.ok) return setErrors(parsed.errors);
    setErrors({});
    add.mutate(parsed.data, { onError: (err) => setErrors({ _: err instanceof Error ? err.message : 'Could not log time', ...apiFieldErrors(err) }) });
  };

  return (
    <Drawer
      open
      onClose={onClose}
      busy={add.isPending}
      title="Log time"
      description={`Manual time entry on ${ticket.displayId}`}
      onSubmit={submit}
      footer={
        <>
          <Button onClick={onClose} disabled={add.isPending}>
            Cancel
          </Button>
          <Button type="submit" variant="primary" loading={add.isPending}>
            Log time
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        {errors._ && <p className="text-[13px] font-medium text-danger">{errors._}</p>}
        <div className="grid grid-cols-2 gap-3">
          <Field label="Hours" error={errors.durationSeconds}>
            <Input type="number" min={0} max={24} inputMode="numeric" value={hours} onChange={(e) => setHours(e.target.value)} />
          </Field>
          <Field label="Minutes">
            <Input type="number" min={0} max={59} step={5} inputMode="numeric" value={minutes} onChange={(e) => setMinutes(e.target.value)} />
          </Field>
        </div>
        <Toggle checked={billable} onChange={setBillable} label="Billable" description="Counts towards the client's billable hours" />
        <Field label="Note" required error={errors.note}>
          <Textarea rows={3} value={note} onChange={(e) => setNote(e.target.value)} placeholder="What did you work on?" maxLength={500} />
        </Field>
        <Field label="Started at" hint="Optional. Defaults to ending now." error={errors.startedAt}>
          <Input type="datetime-local" value={startedAt} onChange={(e) => setStartedAt(e.target.value)} />
        </Field>
      </div>
    </Drawer>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-md bg-subtle px-3 py-2.5">
      <p className="text-[11px] font-semibold tracking-[0.02em] text-label uppercase">{label}</p>
      <p className="mt-0.5 text-[15px] font-extrabold text-heading tabular-nums">{value}</p>
    </div>
  );
}

/** Time totals, the live timer when it runs on this ticket, and manual entries. */
export function TimeCard({ ticket }: { ticket: Ticket }) {
  const time = useTicketTime(ticket.id);
  const timer = useTimer();
  const now = useNow(1000);
  const [logging, setLogging] = useState(false);
  const running = timer.data?.running?.ticketId === ticket.id ? timer.data.running : null;
  const elapsed = running ? (now - new Date(running.startedAt).getTime()) / 1000 : 0;
  const totals = time.data?.totals;
  const active = ticket.status.category === 'open' || ticket.status.category === 'pending';
  const start = useTicketMutation(ticket.id, () => api.tickets.startTimer(ticket.id), { timer: true, success: 'Timer started' });
  const pause = useTicketMutation(ticket.id, () => api.me.pauseTimer(), { timer: true, success: 'Timer paused' });

  return (
    <Card>
      <CardHeader
        title="Time"
        actions={
          !ticket.mergedInto && (
            <Button size="sm" icon={<Plus />} onClick={() => setLogging(true)}>
              Log time
            </Button>
          )
        }
      />
      <CardBody className="space-y-3">
        {/* The one timer control on the ticket: one running timer per agent, enforced by the API */}
        {running ? (
          <div className="flex items-center gap-2 rounded-md bg-primary-50 py-1.5 pr-1.5 pl-3 text-primary">
            <Timer aria-hidden className="size-4" />
            <span className="text-[12.5px] font-semibold">Timer running</span>
            <span role="timer" aria-label={`Elapsed ${formatDuration(elapsed)}`} className="ml-auto font-mono text-[13px] font-bold tabular-nums">
              {formatDuration(elapsed, { clock: true })}
            </span>
            <Button size="sm" icon={<Pause />} onClick={() => pause.mutate(undefined)} loading={pause.isPending}>
              Pause
            </Button>
          </div>
        ) : (
          active &&
          !ticket.mergedInto && (
            <Button size="sm" className="w-full" icon={<Play />} onClick={() => start.mutate(undefined)} loading={start.isPending}>
              {timer.data?.running ? `Start timer (pauses ${timer.data.running.displayId})` : 'Start timer'}
            </Button>
          )
        )}
        {time.isPending ? (
          <Skeleton className="h-16 w-full" />
        ) : totals ? (
          <div className="grid grid-cols-3 gap-2">
            <Stat label="Total" value={formatDuration(totals.totalSeconds)} />
            <Stat label="Billable" value={formatDuration(totals.billableSeconds)} />
            <Stat label="Non-bill." value={formatDuration(totals.nonBillableSeconds)} />
          </div>
        ) : (
          <p className="text-[12.5px] text-danger">Time could not be loaded.</p>
        )}
      </CardBody>
      {logging && <LogTimeDrawer ticket={ticket} onClose={() => setLogging(false)} />}
    </Card>
  );
}
