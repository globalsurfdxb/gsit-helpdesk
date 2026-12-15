import type { ComponentType, HTMLAttributes, ReactNode } from 'react';
import { cn } from './cn';
import { TONE_TILE, type Tone } from './tones';

export function Card({ className, ...rest }: HTMLAttributes<HTMLElement>) {
  return <section className={cn('rounded-lg border border-line bg-surface shadow-card', className)} {...rest} />;
}

export interface CardHeaderProps {
  title: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
  icon?: ReactNode;
  className?: string;
  /** Heading level for the title (default h3) */
  as?: 'h2' | 'h3';
}

export function CardHeader({ title, description, actions, icon, className, as: Heading = 'h3' }: CardHeaderProps) {
  return (
    <header className={cn('flex flex-wrap items-center gap-3 border-b border-line-soft px-[22px] py-[18px]', className)}>
      {icon}
      <div className="min-w-0 flex-1">
        <Heading className="text-[15.5px] leading-tight font-extrabold tracking-[-0.01em] text-heading">{title}</Heading>
        {description && <p className="mt-0.5 text-[12.5px] text-muted">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </header>
  );
}

export function CardBody({ className, ...rest }: HTMLAttributes<HTMLDivElement>) {
  return <div className={cn('px-[22px] py-[18px]', className)} {...rest} />;
}

export interface PageHeaderProps {
  title: ReactNode;
  description?: ReactNode;
  /** Page-level actions, right-aligned; the primary action goes last */
  actions?: ReactNode;
  className?: string;
}

/**
 * Page title block: heading, one-line description, actions on the right.
 * The top bar already names the section, so the header does not repeat it.
 */
export function PageHeader({ title, description, actions, className }: PageHeaderProps) {
  return (
    <div className={cn('mb-5 flex flex-wrap items-end gap-x-4 gap-y-3', className)}>
      <div className="min-w-[min(100%,22rem)] flex-1">
        <h1 className="text-[22px] leading-tight font-extrabold tracking-[-0.02em] text-heading sm:text-[24px]">{title}</h1>
        {description && <p className="mt-1 max-w-3xl text-[13px] text-muted">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

export interface EmptyStateProps {
  icon?: ComponentType<{ className?: string }>;
  title: ReactNode;
  description?: ReactNode;
  action?: ReactNode;
  className?: string;
}

export function EmptyState({ icon: Icon, title, description, action, className }: EmptyStateProps) {
  return (
    <div className={cn('flex flex-col items-center px-6 py-14 text-center', className)}>
      {Icon && (
        <div className="mb-4 grid size-[60px] place-items-center rounded-lg bg-linear-to-br from-primary-50 to-primary-100 text-primary">
          <Icon className="size-7" />
        </div>
      )}
      <p className="text-[15px] font-bold text-heading">{title}</p>
      {description && <p className="mt-1 max-w-sm text-[13px] text-muted">{description}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export interface StatItem {
  key: string;
  label: string;
  value: ReactNode;
  tone: Tone;
  icon: ComponentType<{ className?: string }>;
  hint?: string;
  /** Makes the tile a toggle (filters a list) */
  onClick?: () => void;
  active?: boolean;
}

/** Row of summary tiles. Clickable tiles act as filters and expose aria-pressed. */
export function StatStrip({ items, className }: { items: StatItem[]; className?: string }) {
  return (
    <div className={cn('grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-6', className)}>
      {items.map(({ key, label, value, tone, icon: Icon, hint, onClick, active }) => {
        const body = (
          <>
            <span className={cn('grid size-10 shrink-0 place-items-center rounded-md', TONE_TILE[tone])}>
              <Icon className="size-[19px]" />
            </span>
            <span className="min-w-0 text-left">
              <span className="block text-[22px] leading-none font-extrabold tracking-tight text-heading tabular-nums">{value}</span>
              <span className="mt-1 block truncate text-[12px] font-medium text-muted">{label}</span>
              {hint && <span className="block truncate text-[11.5px] text-faint">{hint}</span>}
            </span>
          </>
        );
        const tile = 'flex items-center gap-3 rounded-lg border bg-surface px-4 py-3.5 shadow-card';
        return onClick ? (
          <button
            key={key}
            type="button"
            onClick={onClick}
            aria-pressed={active}
            className={cn(
              tile,
              'transition hover:-translate-y-px hover:border-field-hover hover:shadow-hover',
              active ? 'border-primary/40 ring-2 ring-primary/15' : 'border-line',
            )}
          >
            {body}
          </button>
        ) : (
          <div key={key} className={cn(tile, 'border-line')}>
            {body}
          </div>
        );
      })}
    </div>
  );
}

/** Label/value pair for detail panels. */
export function DescriptionItem({ label, children, className }: { label: ReactNode; children: ReactNode; className?: string }) {
  return (
    <div className={cn('min-w-0', className)}>
      <dt className="text-[11.5px] font-semibold tracking-[0.02em] text-label uppercase">{label}</dt>
      <dd className="mt-0.5 text-[13px] break-words text-ink">{children}</dd>
    </div>
  );
}
