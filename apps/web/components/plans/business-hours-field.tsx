'use client';

import { minuteToTime, timeToMinute, WEEKDAY_SHORT, WEEKDAYS, type BusinessHours, type Weekday } from '@helpdesk/api';
import { Chip, Field, Input, Segmented } from '@helpdesk/ui';
import { useId } from 'react';
import { FormGrid } from '@/components/common/bits';

/** When an SLA policy's clocks run: 24/7, or working days and opening hours. */
export function BusinessHoursField({
  value,
  onChange,
  errors,
}: {
  value: BusinessHours;
  onChange: (hours: BusinessHours) => void;
  errors: { days?: string; endMinute?: string };
}) {
  const id = useId();
  const toggleDay = (d: Weekday) => onChange({ ...value, days: value.days.includes(d) ? value.days.filter((x) => x !== d) : [...value.days, d] });
  const setTime = (key: 'startMinute' | 'endMinute', text: string) => {
    const minute = timeToMinute(text);
    if (minute !== null) onChange({ ...value, [key]: minute });
  };

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-[12.5px] font-semibold text-ink-2">Business hours</p>
        <Segmented
          label="Business hours"
          value={value.alwaysOpen ? 'always' : 'set'}
          options={[
            { value: 'always', label: '24/7' },
            { value: 'set', label: 'Set hours' },
          ]}
          onChange={(v) => onChange({ ...value, alwaysOpen: v === 'always' })}
        />
      </div>
      {value.alwaysOpen ? (
        <p className="text-[12px] text-muted">The SLA clocks run around the clock, every day.</p>
      ) : (
        <>
          <div role="group" aria-labelledby={`${id}-days`} className="space-y-1.5">
            <p id={`${id}-days`} className="text-[12px] font-semibold text-ink-2">
              Working days
            </p>
            <div className="flex flex-wrap gap-1.5">
              {WEEKDAYS.map((d) => (
                <Chip key={d} active={value.days.includes(d)} onClick={() => toggleDay(d)}>
                  {WEEKDAY_SHORT[d]}
                </Chip>
              ))}
            </div>
            {errors.days && <p className="text-[11.5px] font-medium text-danger">{errors.days}</p>}
          </div>
          <FormGrid>
            <Field label="Opens">
              <Input type="time" value={minuteToTime(value.startMinute)} onChange={(e) => setTime('startMinute', e.target.value)} />
            </Field>
            <Field label="Closes" error={errors.endMinute}>
              <Input type="time" value={minuteToTime(Math.min(value.endMinute, 1439))} onChange={(e) => setTime('endMinute', e.target.value)} />
            </Field>
          </FormGrid>
        </>
      )}
      <p className="text-[11.5px] text-muted">Counted in each client company’s time zone. Public holidays are not excluded yet.</p>
    </div>
  );
}
