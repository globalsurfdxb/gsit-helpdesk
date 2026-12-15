import { forwardRef, type ButtonHTMLAttributes, type ReactNode } from 'react';
import { cn } from './cn';
import { Spinner } from './feedback';

export type ButtonVariant = 'primary' | 'secondary' | 'danger' | 'success' | 'ghost';
export type ButtonSize = 'sm' | 'md' | 'lg';

const BASE =
  'inline-flex shrink-0 items-center justify-center gap-2 font-semibold whitespace-nowrap transition select-none ' +
  'disabled:pointer-events-none disabled:opacity-55 focus-visible:shadow-ring [&_svg]:size-4 [&_svg]:shrink-0';

const VARIANTS: Record<ButtonVariant, string> = {
  primary: 'bg-linear-to-b from-primary-400 to-primary text-white shadow-primary hover:from-primary hover:to-primary-600 active:translate-y-px',
  secondary: 'border border-field bg-surface text-ink-2 hover:border-field-hover hover:bg-hover hover:text-heading',
  danger: 'bg-danger-50 text-danger hover:bg-[#fbdcdc]',
  success: 'bg-success-50 text-success-700 hover:bg-[#d9f5e3]',
  ghost: 'text-ink-2 hover:bg-primary-50 hover:text-primary',
};

const SIZES: Record<ButtonSize, string> = {
  sm: 'min-h-8 rounded-md px-3 text-[12.5px]',
  md: 'min-h-[38px] rounded-md px-4 text-[13px]',
  lg: 'min-h-11 rounded-md px-5 text-[14px]',
};

/** Class string for links styled as buttons (a <Link> must not contain a <button>). */
export function buttonClass({ variant = 'secondary', size = 'md', className }: { variant?: ButtonVariant; size?: ButtonSize; className?: string } = {}) {
  return cn(BASE, VARIANTS[variant], SIZES[size], className);
}

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  /** Shows a spinner and blocks clicks */
  loading?: boolean;
  icon?: ReactNode;
}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { variant = 'secondary', size = 'md', loading = false, icon, className, children, disabled, type = 'button', ...rest },
  ref,
) {
  return (
    <button
      ref={ref}
      type={type}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      className={buttonClass({ variant, size, className })}
      {...rest}
    >
      {loading ? <Spinner size={14} /> : icon}
      {children}
    </button>
  );
});

export interface IconButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  /** Accessible name; also shown as a tooltip */
  label: string;
  size?: 'sm' | 'md';
  variant?: 'ghost' | 'secondary' | 'danger';
}

export const IconButton = forwardRef<HTMLButtonElement, IconButtonProps>(function IconButton(
  { label, size = 'md', variant = 'ghost', className, children, type = 'button', ...rest },
  ref,
) {
  return (
    <button
      ref={ref}
      type={type}
      aria-label={label}
      title={label}
      className={cn(
        'inline-grid shrink-0 place-items-center text-muted transition disabled:pointer-events-none disabled:opacity-50 [&_svg]:size-4',
        size === 'sm' ? 'size-8 rounded-md' : 'size-9 rounded-md',
        variant === 'ghost' && 'hover:bg-primary-50 hover:text-primary',
        variant === 'secondary' && 'border border-field bg-surface hover:border-field-hover hover:text-heading',
        variant === 'danger' && 'hover:bg-danger-50 hover:text-danger',
        className,
      )}
      {...rest}
    >
      {children}
    </button>
  );
});
