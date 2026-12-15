import type { HTMLAttributes, ReactNode } from 'react';
import { cn } from './cn';
import { TONE_BADGE, type Tone } from './tones';

export interface BadgeProps extends HTMLAttributes<HTMLSpanElement> {
  tone?: Tone;
  /** Coloured dot before the label (status badges) */
  dot?: boolean;
  icon?: ReactNode;
  size?: 'sm' | 'md';
}

/** Pill label, e.g. a ticket status. Colour is never the only signal: the text always says it. */
export function Badge({ tone = 'gray', dot = false, icon, size = 'md', className, children, ...rest }: BadgeProps) {
  const t = TONE_BADGE[tone];
  return (
    <span
      className={cn(
        'inline-flex max-w-full items-center gap-1.5 rounded-md font-semibold whitespace-nowrap [&_svg]:size-3.5 [&_svg]:shrink-0',
        size === 'sm' ? 'px-2 py-0.5 text-[11px]' : 'px-2.5 py-[3px] text-[11.5px]',
        t.pill,
        className,
      )}
      {...rest}
    >
      {dot && <span aria-hidden className={cn('size-1.5 shrink-0 rounded-full', t.dot)} />}
      {icon}
      <span className="truncate">{children}</span>
    </span>
  );
}

/** Small count bubble, e.g. next to a filter chip or tab. */
export function CountPill({ children, active = false, className }: { children: ReactNode; active?: boolean; className?: string }) {
  return (
    <span
      className={cn(
        'inline-grid min-w-5 place-items-center rounded px-1.5 text-[10.5px] leading-5 font-bold tabular-nums',
        active ? 'bg-primary text-white' : 'bg-[#eef2fb] text-muted',
        className,
      )}
    >
      {children}
    </span>
  );
}
