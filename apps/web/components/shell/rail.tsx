'use client';

import { cn, GsLogo } from '@helpdesk/ui';
import { X } from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect } from 'react';
import { useCan } from '@/lib/auth';
import { SECTIONS, sectionFor, sectionHref, type Section } from '@/lib/nav';

function RailLink({ section, active }: { section: Section; active: boolean }) {
  const Icon = section.icon;
  const can = useCan();
  return (
    <Link
      href={sectionHref(section, can)}
      aria-current={active ? 'page' : undefined}
      className={cn(
        // Drawer (below lg): icon + label rows. Desktop: compact icon rail.
        'group relative flex w-full items-center gap-3 px-3 py-1.5 text-[14px] leading-tight font-semibold transition-colors lg:flex-col lg:gap-[5px] lg:px-1 lg:py-[11px] lg:text-center lg:text-[10.5px] lg:font-medium',
        active ? 'text-white' : 'text-rail-text hover:bg-white/5 hover:text-white',
      )}
    >
      {active && <span aria-hidden className="absolute top-2 bottom-2 left-0 w-[3px] rounded-r-[3px] bg-rail-active" />}
      <span
        className={cn(
          'grid size-10 shrink-0 place-items-center rounded-lg transition lg:size-[42px]',
          active
            ? 'bg-linear-135 from-[#3d60c8] to-primary text-white shadow-[0_8px_18px_rgba(8,14,36,.4),inset_0_0_0_1px_rgba(255,255,255,.1)]'
            : 'group-hover:bg-white/8',
        )}
      >
        <Icon className="size-[21px]" aria-hidden />
      </span>
      <span>{section.label}</span>
    </Link>
  );
}

/** Left navigation rail (GS HRMS .zrail). Off-canvas below lg. */
export function Rail({ open, onClose }: { open: boolean; onClose: () => void }) {
  const pathname = usePathname();
  const can = useCan();
  const active = sectionFor(pathname)?.key;
  const visible = SECTIONS.filter((s) => !s.anyOf || s.anyOf.some(can));

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  return (
    <>
      {open && <div aria-hidden className="fixed inset-0 z-40 animate-fade-in bg-[rgba(15,23,55,.45)] lg:hidden" onClick={onClose} />}
      <aside
        aria-label="Main navigation"
        className={cn(
          'fixed inset-y-0 left-0 z-50 flex w-[min(272px,85vw)] flex-col items-center lg:w-[88px] bg-linear-to-b from-rail to-rail-deep shadow-[4px_0_24px_rgba(10,16,36,.12)] transition-transform duration-250',
          open ? 'translate-x-0' : '-translate-x-full lg:translate-x-0',
        )}
      >
        <div className="flex h-14 w-full shrink-0 items-center justify-between border-b border-white/7 px-4 lg:justify-center lg:px-0">
          <Link href="/tickets" aria-label="GSIT Helpdesk home" className="flex items-center gap-2.5">
            <GsLogo tone="light" height={20} />
            <span className="text-[14px] font-bold text-white lg:hidden">GSIT Helpdesk</span>
          </Link>
          <button
            type="button"
            aria-label="Close navigation"
            onClick={onClose}
            className="grid size-9 place-items-center rounded-md text-white/80 transition hover:bg-white/10 hover:text-white lg:hidden"
          >
            <X className="size-5" />
          </button>
        </div>
        <nav className="w-full flex-1 overflow-y-auto py-2.5">
          {visible
            .filter((s) => !s.bottom)
            .map((s) => (
              <RailLink key={s.key} section={s} active={active === s.key} />
            ))}
        </nav>
        <div className="w-full border-t border-white/8 pt-2 pb-2.5">
          {visible
            .filter((s) => s.bottom)
            .map((s) => (
              <RailLink key={s.key} section={s} active={active === s.key} />
            ))}
        </div>
      </aside>
    </>
  );
}
