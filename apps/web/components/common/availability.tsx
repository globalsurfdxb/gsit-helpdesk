'use client';

import { availabilitySchema, type Availability } from '@helpdesk/api';
import { Button, Checkbox, Drawer, Field, Input, TONE_BADGE, type Tone } from '@helpdesk/ui';
import { useState } from 'react';
import { SaveError } from '@/components/common/bits';
import { apiFieldErrors } from '@/lib/errors';

/** Presence dot colours; they match the Avatar status dot. */
export const AVAILABILITY_DOT: Record<Availability, string> = {
  online: 'bg-success',
  away: 'bg-warning',
  on_leave: TONE_BADGE.purple.dot,
  offline: 'bg-faint',
};

export const AVAILABILITY_TONE: Record<Availability, Tone> = {
  online: 'green',
  away: 'amber',
  on_leave: 'purple',
  offline: 'gray',
};

/** yyyy-mm-dd for <input type="date"> in local time */
const dateValue = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

/**
 * Asks for an optional return date before setting someone on leave. The leave runs to the end of the
 * chosen day; the API then sets the agent offline.
 */
export function LeaveDialog({
  title,
  description,
  busy,
  error,
  onClose,
  onConfirm,
}: {
  title: string;
  description: string;
  busy: boolean;
  error: unknown;
  onClose: () => void;
  onConfirm: (leaveUntil: string | null) => void;
}) {
  const [date, setDate] = useState('');
  const [noEnd, setNoEnd] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const today = dateValue(new Date());
  const serverField = apiFieldErrors(error).leaveUntil;

  const submit = () => {
    if (!noEnd && !date) {
      setProblem('Choose a return date, or tick “No return date”');
      return;
    }
    const leaveUntil = noEnd ? null : new Date(`${date}T23:59:59.999`).toISOString();
    const parsed = availabilitySchema.safeParse({
      availability: 'on_leave',
      leaveUntil,
    });
    if (!parsed.success) {
      setProblem(parsed.error.issues[0]?.message ?? 'Choose a valid date');
      return;
    }
    setProblem(null);
    onConfirm(leaveUntil);
  };

  return (
    <Drawer
      open
      variant="modal"
      onClose={onClose}
      busy={busy}
      title={title}
      description={description}
      onSubmit={submit}
      footer={
        <>
          <Button onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button type="submit" variant="primary" loading={busy}>
            Set on leave
          </Button>
        </>
      }
    >
      {error && !serverField ? <SaveError error={error} /> : null}
      <div className="grid gap-4">
        <Field label="On leave until" hint="Leave ends at the end of this day. The agent is then set to offline." error={problem ?? serverField}>
          <Input
            type="date"
            value={date}
            min={today}
            disabled={noEnd}
            onChange={(e) => {
              setDate(e.target.value);
              setProblem(null);
            }}
            className="sm:w-56"
          />
        </Field>
        <Checkbox
          label="No return date"
          description="Stays on leave until changed by hand."
          checked={noEnd}
          onChange={(e) => {
            setNoEnd(e.target.checked);
            setProblem(null);
          }}
        />
      </div>
    </Drawer>
  );
}
