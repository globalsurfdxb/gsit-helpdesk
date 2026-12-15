import type { ComponentType, ReactNode } from 'react';
import { cn } from './cn';

const TONES = {
  primary: 'bg-linear-to-br from-primary-50 to-primary-100 text-primary',
  danger: 'bg-danger-50 text-danger',
  warning: 'bg-warning-50 text-warning-700',
  success: 'bg-success-50 text-success-700',
} as const;

export interface StatusStateProps {
  icon: ComponentType<{ className?: string }>;
  tone?: keyof typeof TONES;
  /** Short label above the title, such as "Error 404" */
  code?: string;
  title: ReactNode;
  description?: ReactNode;
  /** Primary action first, then secondary */
  actions?: ReactNode;
  /** h1 when the state replaces a whole page */
  as?: 'h1' | 'h2';
  className?: string;
}

/** Full-panel state for not found, no access and failures: one consistent layout everywhere. */
export function StatusState({ icon: Icon, tone = 'primary', code, title, description, actions, as: Heading = 'h2', className }: StatusStateProps) {
  return (
    <div className={cn('flex flex-col items-center px-6 py-16 text-center', className)}>
      <div className={cn('grid size-14 place-items-center rounded-lg', TONES[tone])}>
        <Icon className="size-7" aria-hidden />
      </div>
      {code && <p className="mt-5 text-[11.5px] font-bold tracking-[0.08em] text-label uppercase">{code}</p>}
      <Heading className={cn('text-[19px] font-extrabold tracking-[-0.015em] text-heading', code ? 'mt-1.5' : 'mt-5')}>{title}</Heading>
      {description && <p className="mt-2 max-w-md text-[13.5px] text-muted">{description}</p>}
      {actions && <div className="mt-6 flex flex-wrap items-center justify-center gap-2">{actions}</div>}
    </div>
  );
}
