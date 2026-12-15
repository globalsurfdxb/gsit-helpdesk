import type { ReactNode } from 'react';
import { cn } from '../cn';
import { TONE_TEXT, type Tone } from '../tones';

export interface DonutSegment {
  key: string;
  label: string;
  value: number;
  tone: Tone;
}

export interface DonutProps {
  segments: DonutSegment[];
  /** Accessible name, e.g. "Open tickets by SLA state" */
  title: string;
  size?: number;
  thickness?: number;
  /** Shown in the hole, e.g. a percentage */
  children?: ReactNode;
  className?: string;
}

/** Ring chart for a few parts of a whole. The visible legend is up to the caller; screen readers get a list. */
export function Donut({ segments, title, size = 168, thickness = 14, children, className }: DonutProps) {
  const total = segments.reduce((sum, s) => sum + s.value, 0);
  const r = (size - thickness) / 2;
  const c = 2 * Math.PI * r;
  const visible = segments.filter((s) => s.value > 0);
  const gap = visible.length > 1 ? 3 : 0;
  let offset = 0;
  return (
    <div className={cn('relative shrink-0', className)} style={{ width: size, height: size }}>
      <svg role="img" aria-label={`${title}: ${segments.map((s) => `${s.label} ${s.value}`).join(', ')}`} width={size} height={size} className="-rotate-90">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" strokeWidth={thickness} className="stroke-line-soft" />
        {total > 0 &&
          visible.map((s) => {
            const len = (s.value / total) * c;
            const dash = Math.max(0.5, len - gap);
            const el = (
              <circle
                key={s.key}
                cx={size / 2}
                cy={size / 2}
                r={r}
                fill="none"
                stroke="currentColor"
                strokeWidth={thickness}
                strokeDasharray={`${dash} ${c - dash}`}
                strokeDashoffset={-offset}
                className={cn('transition-[stroke-dasharray] duration-500', TONE_TEXT[s.tone])}
              />
            );
            offset += len;
            return el;
          })}
      </svg>
      {children && <div className="absolute inset-0 grid place-items-center text-center">{children}</div>}
    </div>
  );
}
