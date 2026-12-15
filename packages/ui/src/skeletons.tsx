import type { ReactNode } from 'react';
import { cn } from './cn';

/** A single placeholder bar with a soft shimmer (static when the user prefers reduced motion). */
export function Skeleton({ className }: { className?: string }) {
  return (
    <span
      aria-hidden
      className={cn(
        'block animate-shimmer rounded bg-[linear-gradient(90deg,#e6eaf2_0%,#f2f4f9_50%,#e6eaf2_100%)] [background-size:200%_100%] motion-reduce:animate-none',
        className,
      )}
    />
  );
}

/** Announces loading once to screen readers and hides the placeholder shapes from them. */
export function SkeletonRegion({ label, className, children }: { label: string; className?: string; children: ReactNode }) {
  return (
    <div role="status" aria-busy="true">
      <span className="sr-only">{label}</span>
      {/* Layout classes apply to the shapes' own container so grids and spacing work */}
      <div aria-hidden className={className}>
        {children}
      </div>
    </div>
  );
}

// Varied, deterministic widths so placeholders read as content, not a grid of identical bars
const LINE_WIDTHS = ['w-3/5', 'w-2/5', 'w-1/2', 'w-2/3', 'w-1/3', 'w-[45%]'];
const width = (i: number) => LINE_WIDTHS[i % LINE_WIDTHS.length];
// Columns after the first collapse on smaller screens, like the real tables
const COLUMN_VISIBILITY = ['flex', 'hidden sm:flex', 'hidden md:flex', 'hidden lg:flex', 'hidden xl:flex', 'hidden 2xl:flex'];

/** Rows shaped like a data table: a primary column (optionally with an avatar) plus secondary columns. */
export function TableSkeleton({
  label = 'Loading',
  rows = 6,
  columns = 4,
  avatar = false,
}: {
  label?: string;
  rows?: number;
  columns?: number;
  avatar?: boolean;
}) {
  const secondary = Array.from({ length: columns - 1 }, (_, c) => c + 1);
  return (
    <SkeletonRegion label={label}>
      {/* Same light column lines as the real table, so the frame doesn't change when data arrives */}
      <div className="flex items-stretch border-b border-line bg-subtle">
        <div className="flex flex-1 items-center px-3 py-3 sm:px-[18px]">
          <Skeleton className="h-2.5 w-20" />
        </div>
        {secondary.map((c) => (
          <div key={c} className={cn('items-center border-l border-line-soft px-3 py-3 sm:px-[18px]', COLUMN_VISIBILITY[c] ?? 'hidden')}>
            <Skeleton className="h-2.5 w-16" />
          </div>
        ))}
      </div>
      {Array.from({ length: rows }, (_, r) => (
        <div key={r} className="flex items-stretch border-b border-line-soft last:border-b-0">
          <div className="flex min-w-0 flex-1 items-center gap-3 px-3 py-3.5 sm:px-[18px]">
            {avatar && <Skeleton className="size-8 shrink-0 rounded-md" />}
            <div className="min-w-0 flex-1 space-y-2">
              <Skeleton className={cn('h-3', width(r))} />
              <Skeleton className={cn('h-2.5', width(r + 3))} />
            </div>
          </div>
          {secondary.map((c) => (
            <div key={c} className={cn('items-center border-l border-line-soft px-3 py-3.5 sm:px-[18px]', COLUMN_VISIBILITY[c] ?? 'hidden')}>
              <Skeleton className="h-3 w-16" />
            </div>
          ))}
        </div>
      ))}
    </SkeletonRegion>
  );
}

/** Cards shaped like the canned-response and role cards. */
export function CardGridSkeleton({ label = 'Loading', count = 6, className }: { label?: string; count?: number; className?: string }) {
  return (
    <SkeletonRegion label={label} className={cn('grid gap-4 sm:grid-cols-2 xl:grid-cols-3 min-[1800px]:grid-cols-4', className)}>
      {Array.from({ length: count }, (_, i) => (
        <div key={i} className="rounded-lg border border-line bg-surface p-5 shadow-card">
          <Skeleton className={cn('h-3.5', width(i))} />
          <div className="mt-3 flex gap-2">
            <Skeleton className="h-5 w-16 rounded-md" />
            <Skeleton className="h-5 w-12 rounded-md" />
          </div>
          <div className="mt-4 space-y-2">
            <Skeleton className="h-2.5 w-full" />
            <Skeleton className="h-2.5 w-11/12" />
            <Skeleton className={cn('h-2.5', width(i + 2))} />
          </div>
        </div>
      ))}
    </SkeletonRegion>
  );
}

/** Field placeholders for a card of form inputs. */
export function FieldsSkeleton({ fields = 3 }: { fields?: number }) {
  return (
    <div className="space-y-5">
      {Array.from({ length: fields }, (_, i) => (
        <div key={i}>
          <Skeleton className="h-2.5 w-24" />
          <Skeleton className="mt-2 h-10 w-full rounded-md" />
        </div>
      ))}
    </div>
  );
}

/** Form cards: a header and a few fields each. */
export function FormSkeleton({ label = 'Loading', sections = [3, 4] }: { label?: string; sections?: number[] }) {
  return (
    <SkeletonRegion label={label} className="space-y-5">
      {sections.map((fields, i) => (
        <div key={i} className="rounded-lg border border-line bg-surface shadow-card">
          <div className="border-b border-line-soft px-5 py-4">
            <Skeleton className="h-3.5 w-28" />
            <Skeleton className="mt-2 h-2.5 w-44" />
          </div>
          <div className="p-5">
            <FieldsSkeleton fields={fields} />
          </div>
        </div>
      ))}
    </SkeletonRegion>
  );
}

/** Timeline or feed rows: an icon and two lines of text. */
export function ListSkeleton({ label = 'Loading', rows = 5 }: { label?: string; rows?: number }) {
  return (
    <SkeletonRegion label={label} className="space-y-5 p-5">
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="flex gap-3">
          <Skeleton className="size-8 shrink-0 rounded-md" />
          <div className="flex-1 space-y-2 pt-1">
            <Skeleton className={cn('h-3', width(i))} />
            <Skeleton className={cn('h-2.5', width(i + 2))} />
          </div>
        </div>
      ))}
    </SkeletonRegion>
  );
}
