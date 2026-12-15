'use client';

import { ArrowDownRight, ArrowUpRight, Minus } from 'lucide-react';
import { useEffect, useRef, useState, type ComponentType, type ReactNode } from 'react';
import { cn } from '../cn';
import { TONE_BADGE, TONE_TEXT, TONE_TILE, type Tone } from '../tones';
import type { LinkLike } from './bar-list';
import { prefersReducedMotion } from './shared';
import { Sparkline } from './sparkline';

/** Counts up from 0 once on mount (≤ 400 ms); later changes show at once. Static with reduced motion. */
export function AnimatedNumber({ value, format = (v) => String(v) }: { value: number; format?: (v: number) => string }) {
  const [shown, setShown] = useState(value);
  const done = useRef(false);
  useEffect(() => {
    if (done.current || prefersReducedMotion() || value === 0) {
      done.current = true;
      setShown(value);
      return;
    }
    done.current = true;
    const start = performance.now();
    let frame = 0;
    const tick = (t: number) => {
      const p = Math.min(1, (t - start) / 400);
      setShown(Math.round(value * (1 - (1 - p) ** 3)));
      if (p < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [value]);
  return <>{format(shown)}</>;
}

export interface KpiDelta {
  /** e.g. "+3" or "−12m" */
  text: string;
  direction: 'up' | 'down' | 'flat';
  /** Colour by meaning: fewer breaches is good even though the number went down */
  sentiment: 'good' | 'bad' | 'neutral';
  /** Read by screen readers and shown on hover, e.g. "3 more than at the start of the period" */
  description: string;
}

export interface KpiTileProps {
  label: string;
  value: ReactNode;
  /** Plain value that triggers a brief highlight when it changes (live updates) */
  watch?: number | null;
  icon: ComponentType<{ className?: string }>;
  tone: Tone;
  delta?: KpiDelta | null;
  hint?: ReactNode;
  trend?: (number | null)[];
  href: string;
  linkAs?: LinkLike;
  className?: string;
}

const SENTIMENT: Record<KpiDelta['sentiment'], string> = {
  good: TONE_BADGE.green.pill,
  bad: TONE_BADGE.red.pill,
  neutral: TONE_BADGE.gray.pill,
};
const ARROW = { up: ArrowUpRight, down: ArrowDownRight, flat: Minus };

/** Headline figure: label, big number, change versus the previous period and a sparkline. The tile is a link. */
export function KpiTile({ label, value, watch, icon: Icon, tone, delta, hint, trend, href, linkAs: LinkAs, className }: KpiTileProps) {
  const [flash, setFlash] = useState(false);
  const previous = useRef(watch);
  useEffect(() => {
    if (previous.current === watch) return;
    previous.current = watch;
    setFlash(true);
    const id = window.setTimeout(() => setFlash(false), 1400);
    return () => window.clearTimeout(id);
  }, [watch]);

  const Arrow = delta ? ARROW[delta.direction] : null;
  const body = (
    <>
      <span className="flex items-center gap-2">
        <span className={cn('grid size-7 shrink-0 place-items-center rounded-md', TONE_TILE[tone])}>
          <Icon aria-hidden className="size-[15px]" />
        </span>
        <span className="min-w-0 truncate text-[12.5px] font-semibold text-muted">{label}</span>
      </span>
      <span className="mt-3 flex flex-wrap items-end justify-between gap-x-2 gap-y-1">
        <span className="text-[28px] leading-none font-extrabold tracking-[-0.02em] text-heading tabular-nums max-sm:text-[22px]">{value}</span>
        {delta && Arrow && (
          <span
            title={delta.description}
            className={cn('inline-flex items-center gap-0.5 rounded-md px-1.5 py-0.5 text-[11.5px] font-bold tabular-nums', SENTIMENT[delta.sentiment])}
          >
            <Arrow aria-hidden className="size-3.5" />
            {delta.text}
            <span className="sr-only">, {delta.description}</span>
          </span>
        )}
      </span>
      {hint && <span className="mt-1.5 block truncate text-[11.5px] text-faint">{hint}</span>}
      {trend && <Sparkline values={trend} height={30} className={cn('-mx-4 mt-auto pt-3 max-sm:hidden', TONE_TEXT[tone])} />}
    </>
  );
  const classes = cn(
    'group relative flex min-h-full flex-col overflow-hidden rounded-lg border border-line px-4 pt-3.5 shadow-card transition duration-300',
    'hover:-translate-y-px hover:border-field-hover hover:shadow-hover focus-visible:shadow-ring',
    trend ? 'pb-0 max-sm:pb-3.5' : 'pb-3.5',
    flash ? 'bg-primary-50' : 'bg-surface',
    className,
  );
  return LinkAs ? (
    <LinkAs href={href} className={classes}>
      {body}
    </LinkAs>
  ) : (
    <a href={href} className={classes}>
      {body}
    </a>
  );
}

/** Capacity bar: primary, amber from 75 %, red at 100 %. */
export function Meter({ value, max, label, className }: { value: number; max: number; label: string; className?: string }) {
  const pct = max ? Math.min(100, Math.round((value / max) * 100)) : 0;
  return (
    <div
      role="meter"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={max}
      aria-valuenow={Math.min(value, max)}
      aria-valuetext={`${value} of ${max}`}
      className={cn('h-1.5 overflow-hidden rounded-full bg-line-soft', className)}
    >
      <div
        className={cn('h-full rounded-full transition-[width] duration-500', pct >= 100 ? 'bg-danger' : pct >= 75 ? 'bg-warning' : 'bg-primary')}
        style={{ width: `${pct}%` }}
      />
    </div>
  );
}
