import type { ComponentType, ReactNode } from 'react';
import { cn } from '../cn';
import { TONE_FILL, type Tone } from '../tones';

export interface BarListItem {
  key: string;
  label: ReactNode;
  value: number;
  tone?: Tone;
  icon?: ReactNode;
  /** Extra text after the value, e.g. "3 overdue" */
  meta?: ReactNode;
  href?: string;
}

export type LinkLike = ComponentType<{ href: string; className?: string; children: ReactNode; 'aria-label'?: string }>;

export interface BarListProps {
  items: BarListItem[];
  /** Router link component (e.g. next/link); plain <a> by default */
  linkAs?: LinkLike;
  /** Bar scale; defaults to the largest value */
  max?: number;
  formatValue?: (value: number) => ReactNode;
  className?: string;
}

/** Ranked horizontal bars: label and value on one line, a thin bar beneath. Rows with href are links. */
export function BarList({ items, linkAs: LinkAs, max, formatValue = (v) => v, className }: BarListProps) {
  const scale = max ?? Math.max(1, ...items.map((i) => i.value));
  return (
    <ul className={cn('space-y-0.5', className)}>
      {items.map((item) => {
        const body = (
          <>
            <span className="flex items-center gap-2 text-[13px]">
              {item.icon && <span className="grid shrink-0 place-items-center text-muted [&_svg]:size-4">{item.icon}</span>}
              <span className="min-w-0 flex-1 truncate font-medium text-ink-2">{item.label}</span>
              {item.meta && <span className="shrink-0 text-[11.5px] text-muted">{item.meta}</span>}
              <span className="w-8 shrink-0 text-right font-bold text-heading tabular-nums">{formatValue(item.value)}</span>
            </span>
            <span aria-hidden className="mt-1.5 block h-1.5 overflow-hidden rounded-full bg-line-soft">
              <span
                className={cn('block h-full rounded-full transition-[width] duration-500', TONE_FILL[item.tone ?? 'blue'])}
                style={{ width: `${item.value ? Math.max(2, (item.value / scale) * 100) : 0}%` }}
              />
            </span>
          </>
        );
        const row = 'block rounded-md px-2.5 py-2';
        if (!item.href)
          return (
            <li key={item.key} className={row}>
              {body}
            </li>
          );
        const linkClass = cn(row, 'transition hover:bg-hover focus-visible:shadow-ring');
        return (
          <li key={item.key}>
            {LinkAs ? (
              <LinkAs href={item.href} className={linkClass}>
                {body}
              </LinkAs>
            ) : (
              <a href={item.href} className={linkClass}>
                {body}
              </a>
            )}
          </li>
        );
      })}
    </ul>
  );
}
