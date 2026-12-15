import { ChevronLeft, ChevronRight } from 'lucide-react';
import type { HTMLAttributes, TdHTMLAttributes, ThHTMLAttributes } from 'react';
import { cn } from './cn';

/**
 * Light vertical line between columns. It sits on each cell's left edge and is skipped on the first
 * cell, so a column hidden at a breakpoint (display: none) never leaves a stray or doubled line.
 * A cell marked `data-select` (the row checkbox) has no line after it, so checkbox and title read as one.
 */
const COLUMN_DIVIDER = 'border-l border-l-line-soft first:border-l-0 [[data-select]+&]:border-l-0 group-data-[dividers=off]/table:border-l-0';

export interface TableProps extends HTMLAttributes<HTMLTableElement> {
  /** Vertical lines between columns (default on); turn off for small key-value tables */
  dividers?: boolean;
}

/** Data table (GS HRMS .tbl): uppercase 10.5px header on #f6f8fd, 13px cells, soft row hover, light column lines. */
export function Table({ className, dividers = true, ...rest }: TableProps) {
  return (
    <div className="w-full overflow-x-auto">
      <table data-dividers={dividers ? undefined : 'off'} className={cn('group/table w-full border-collapse text-left text-[13px]', className)} {...rest} />
    </div>
  );
}

export function THead({ className, ...rest }: HTMLAttributes<HTMLTableSectionElement>) {
  return <thead className={cn('bg-subtle', className)} {...rest} />;
}

export function TH({ className, ...rest }: ThHTMLAttributes<HTMLTableCellElement>) {
  return (
    <th
      scope="col"
      className={cn(
        'border-b border-line px-3 py-2.5 sm:px-[18px] text-[10.5px] font-bold tracking-[0.06em] whitespace-nowrap text-label uppercase',
        COLUMN_DIVIDER,
        className,
      )}
      {...rest}
    />
  );
}

export function TR({ className, ...rest }: HTMLAttributes<HTMLTableRowElement>) {
  return <tr className={cn('border-b border-line-soft transition-colors last:border-b-0 hover:bg-hover', className)} {...rest} />;
}

export function TD({ className, ...rest }: TdHTMLAttributes<HTMLTableCellElement>) {
  return <td className={cn('px-3 py-3 sm:px-[18px] sm:py-[13px] align-middle', COLUMN_DIVIDER, className)} {...rest} />;
}

export interface PaginationProps {
  page: number;
  pageSize: number;
  total: number;
  onPageChange: (page: number) => void;
  className?: string;
}

export function Pagination({ page, pageSize, total, onPageChange, className }: PaginationProps) {
  const pages = Math.max(1, Math.ceil(total / pageSize));
  const from = total === 0 ? 0 : (page - 1) * pageSize + 1;
  const to = Math.min(total, page * pageSize);
  const btn =
    'grid size-8 place-items-center rounded-md border border-field bg-surface text-ink-2 transition hover:border-field-hover hover:text-primary disabled:pointer-events-none disabled:opacity-40';
  return (
    <nav aria-label="Pagination" className={cn('flex items-center justify-between gap-3 px-3 py-3 sm:px-[18px] text-[12.5px] text-muted', className)}>
      <p aria-live="polite">
        {from}–{to} of {total}
      </p>
      <div className="flex items-center gap-1.5">
        <button type="button" className={btn} onClick={() => onPageChange(page - 1)} disabled={page <= 1} aria-label="Previous page">
          <ChevronLeft className="size-4" />
        </button>
        <span className="min-w-16 text-center font-semibold text-ink-2">
          {page} / {pages}
        </span>
        <button type="button" className={btn} onClick={() => onPageChange(page + 1)} disabled={page >= pages} aria-label="Next page">
          <ChevronRight className="size-4" />
        </button>
      </div>
    </nav>
  );
}
