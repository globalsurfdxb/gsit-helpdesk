'use client';

import { TriangleAlert, X } from 'lucide-react';
import { useEffect, useId, useRef, type FormEvent, type ReactNode } from 'react';
import { Button } from './button';
import { cn } from './cn';

export interface DrawerProps {
  open: boolean;
  onClose: () => void;
  title: ReactNode;
  description?: ReactNode;
  children: ReactNode;
  /** Sticky footer, usually Cancel + primary action */
  footer?: ReactNode;
  /** side: slides in from the right (GS HRMS .drawer); modal: centred dialog */
  variant?: 'side' | 'modal';
  size?: 'md' | 'lg';
  /** Wraps the body in a <form> so Enter submits and the footer can use type="submit" */
  onSubmit?: (e: FormEvent<HTMLFormElement>) => void;
  /** Blocks closing while saving */
  busy?: boolean;
}

/**
 * Native <dialog> with showModal(): focus trap, Escape, inert background and top layer for free.
 * Unmounts its content when closed so forms reset.
 */
export function Drawer({ open, onClose, title, description, children, footer, variant = 'side', size = 'md', onSubmit, busy = false }: DrawerProps) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const descId = useId();
  // Where the press started. A drag that starts inside the panel (selecting text in a field) and ends on the
  // backdrop also produces a click on the dialog element, so only a press that started on the backdrop closes it.
  const pressedOnBackdrop = useRef(false);

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  const side = variant === 'side';
  const width = side ? (size === 'lg' ? 'w-[600px]' : 'w-[440px]') : size === 'lg' ? 'w-[720px]' : 'w-[560px]';
  const inner = (
    <>
      <header className="flex shrink-0 items-start gap-3 border-b border-line-soft px-6 py-5">
        <div className="min-w-0 flex-1">
          <h2 id={titleId} className="text-[17px] leading-tight font-extrabold tracking-[-0.01em] text-heading">
            {title}
          </h2>
          {description && (
            <p id={descId} className="mt-1 text-[12.5px] text-muted">
              {description}
            </p>
          )}
        </div>
        <button
          type="button"
          onClick={onClose}
          disabled={busy}
          aria-label="Close"
          className="-mt-1 -mr-2 grid size-9 place-items-center rounded-md text-muted hover:bg-primary-50 hover:text-primary"
        >
          <X className="size-[18px]" />
        </button>
      </header>
      {/* Only the body scrolls; `relative` makes positioned content scroll with it instead of moving the panel */}
      <div className="relative min-h-0 flex-1 overflow-y-auto px-6 py-5">{children}</div>
      {footer && <footer className="flex shrink-0 flex-wrap items-center justify-end gap-2 border-t border-line-soft bg-subtle/60 px-6 py-4">{footer}</footer>}
    </>
  );

  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      aria-describedby={description ? descId : undefined}
      onCancel={(e) => {
        e.preventDefault();
        if (!busy) onClose();
      }}
      onPointerDown={(e) => {
        pressedOnBackdrop.current = e.target === e.currentTarget;
      }}
      onClick={(e) => {
        // Closes only when the press both started and ended on the backdrop (the dialog element itself)
        const fromBackdrop = pressedOnBackdrop.current;
        pressedOnBackdrop.current = false;
        if (fromBackdrop && e.target === e.currentTarget && !busy) onClose();
      }}
      className={cn(
        'max-w-[calc(100vw-24px)] border border-line bg-surface p-0 text-ink shadow-pop backdrop:bg-[rgba(15,23,55,0.42)] backdrop:backdrop-blur-[2px]',
        width,
        side
          ? 'fixed inset-y-0 right-0 left-auto m-0 h-dvh max-h-dvh animate-drawer-in rounded-l-lg'
          : 'm-auto max-h-[calc(100dvh-48px)] animate-pop-in rounded-lg',
        // The panel itself never scrolls: header and footer stay put
        open ? 'flex flex-col overflow-hidden' : 'hidden',
      )}
    >
      {open &&
        (onSubmit ? (
          <form
            noValidate
            onSubmit={(e) => {
              e.preventDefault();
              onSubmit(e);
            }}
            className="flex min-h-0 flex-1 flex-col"
          >
            {inner}
          </form>
        ) : (
          inner
        ))}
    </dialog>
  );
}

export interface ConfirmDialogProps {
  open: boolean;
  title: ReactNode;
  description?: ReactNode;
  confirmLabel?: string;
  /** Optional middle button, e.g. "Discard" in a Save / Discard / Cancel prompt */
  secondaryLabel?: string;
  onSecondary?: () => void;
  tone?: 'danger' | 'primary';
  busy?: boolean;
  /** Keeps the confirm button disabled, e.g. until a typed confirmation matches */
  confirmDisabled?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
  children?: ReactNode;
}

/** Confirmation for destructive or irreversible actions (GS HRMS ConfirmDialog). */
export function ConfirmDialog({
  open,
  title,
  description,
  confirmLabel = 'Confirm',
  secondaryLabel,
  onSecondary,
  tone = 'danger',
  busy = false,
  confirmDisabled = false,
  onConfirm,
  onCancel,
  children,
}: ConfirmDialogProps) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  return (
    <dialog
      ref={ref}
      role="alertdialog"
      aria-labelledby={titleId}
      onCancel={(e) => {
        e.preventDefault();
        if (!busy) onCancel();
      }}
      className={cn(
        'm-auto w-[440px] max-w-[calc(100vw-24px)] animate-pop-in rounded-lg border border-line bg-surface p-6 text-ink shadow-pop backdrop:bg-[rgba(15,23,55,0.42)] backdrop:backdrop-blur-[2px]',
        !open && 'hidden',
      )}
    >
      {open && (
        <>
          <div className="flex gap-4">
            <span
              className={cn(
                'grid size-11 shrink-0 place-items-center rounded-lg',
                tone === 'danger' ? 'bg-danger-50 text-danger' : 'bg-primary-50 text-primary',
              )}
            >
              <TriangleAlert className="size-5" aria-hidden />
            </span>
            <div className="min-w-0 flex-1">
              <h2 id={titleId} className="text-[16px] font-extrabold text-heading">
                {title}
              </h2>
              {description && <p className="mt-1 text-[13px] text-muted">{description}</p>}
              {children}
            </div>
          </div>
          <div className="mt-6 flex justify-end gap-2">
            <Button onClick={onCancel} disabled={busy}>
              Cancel
            </Button>
            {secondaryLabel && onSecondary && (
              <Button onClick={onSecondary} disabled={busy}>
                {secondaryLabel}
              </Button>
            )}
            <Button variant={tone === 'danger' ? 'danger' : 'primary'} onClick={onConfirm} loading={busy} disabled={confirmDisabled} autoFocus>
              {confirmLabel}
            </Button>
          </div>
        </>
      )}
    </dialog>
  );
}
