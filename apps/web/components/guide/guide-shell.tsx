'use client';

import { cn, GsLogo } from '@helpdesk/ui';
import { ArrowUp, ChevronDown, ExternalLink, LogIn, Printer, Search, X } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { GuidePart } from './guide-nav';

/** Where the GS Chat button points; the review site by default */
const GSCHAT_URL = process.env.NEXT_PUBLIC_GSCHAT_WEB_URL || 'https://gsit-livechat.vercel.app';

/** Offset from the top of the window at which a section counts as the one being read */
const READING_LINE = 140;

export function GuideShell({ parts, children }: { parts: GuidePart[]; children: ReactNode }) {
  const ids = useMemo(() => parts.flatMap((p) => p.items.map((i) => i.id)), [parts]);
  const [active, setActive] = useState(ids[0]);
  const [query, setQuery] = useState('');
  const [mobileOpen, setMobileOpen] = useState(false);
  const [showTop, setShowTop] = useState(false);
  const navRef = useRef<HTMLElement>(null);

  // Highlight the section being read: the last one whose top has passed the reading line
  useEffect(() => {
    let frame = 0;
    const update = () => {
      frame = 0;
      const passed = (id: string) => {
        const el = document.getElementById(id);
        return Boolean(el && el.getBoundingClientRect().top <= READING_LINE);
      };
      let current = ids[0];
      for (const part of parts) {
        // A part's banner counts as its first section
        if (part.anchor && passed(part.anchor)) current = part.items[0]!.id;
        for (const item of part.items) if (passed(item.id)) current = item.id;
      }
      // At the very bottom, the last section is the one being read even if it is short
      if (window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 4) current = ids[ids.length - 1];
      setActive(current);
      setShowTop(window.scrollY > 600);
    };
    const onScroll = () => {
      if (!frame) frame = requestAnimationFrame(update);
    };
    update();
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll);
    return () => {
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onScroll);
      if (frame) cancelAnimationFrame(frame);
    };
  }, [ids, parts]);

  // Keep the active link visible in the side menu
  useEffect(() => {
    navRef.current?.querySelector<HTMLElement>(`[data-id="${active}"]`)?.scrollIntoView({ block: 'nearest' });
  }, [active]);

  // Escape closes the mobile contents panel
  useEffect(() => {
    if (!mobileOpen) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setMobileOpen(false);
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [mobileOpen]);

  const q = query.trim().toLowerCase();
  const filtered = parts
    .map((p) => ({ ...p, items: q ? p.items.filter((i) => `${i.label} ${i.keywords ?? ''}`.toLowerCase().includes(q)) : p.items }))
    .filter((p) => p.items.length);
  const activeLabel = parts.flatMap((p) => p.items).find((i) => i.id === active)?.label;

  const contents = (onPick?: () => void) => (
    <>
      <label className="relative mb-3 block">
        <span className="sr-only">Find a section</span>
        <Search aria-hidden className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-faint" />
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Find a section"
          className="h-8.5 w-full rounded-md border border-field bg-surface pr-2.5 pl-8 text-[13px] outline-none placeholder:text-faint hover:border-field-hover focus:border-primary focus:shadow-ring"
        />
      </label>
      {filtered.length === 0 && <p className="px-2 py-1 text-[12.5px] text-muted">No section matches “{query}”.</p>}
      {filtered.map((part) => (
        <div key={part.title} className="mb-4 last:mb-0">
          <p className="mb-1 px-2 text-[10.5px] font-bold tracking-[0.08em] text-label uppercase">{part.title}</p>
          <ul>
            {part.items.map((item) => {
              const on = item.id === active;
              return (
                <li key={item.id}>
                  <a
                    href={`#${item.id}`}
                    data-id={item.id}
                    onClick={onPick}
                    aria-current={on ? 'location' : undefined}
                    className={cn(
                      'flex gap-2 rounded-md border-l-2 px-2 py-1.5 text-[13px] leading-snug transition-colors',
                      on ? 'border-primary bg-primary-50 font-semibold text-primary' : 'border-transparent text-ink-2 hover:bg-hover hover:text-heading',
                    )}
                  >
                    {item.code && <span className={cn('w-7 shrink-0 tabular-nums', on ? 'text-primary' : 'text-faint')}>{item.code}</span>}
                    <span className="min-w-0">{item.label}</span>
                  </a>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </>
  );

  return (
    <div className="min-h-dvh bg-canvas text-ink">
      <a href="#guide-main" className="sr-only z-50 rounded-md bg-surface px-3 py-2 focus:not-sr-only focus:fixed focus:top-2 focus:left-2">
        Skip to the guide
      </a>
      <header className="sticky top-0 z-30 bg-linear-to-r from-[#131c3a] to-[#1a2756] shadow-[0_6px_24px_rgba(10,16,36,.16)] print:static print:shadow-none">
        <div className="mx-auto flex h-14 max-w-330 items-center gap-3 px-4 sm:px-6">
          <a href="#top" className="flex min-w-0 items-center gap-3">
            <GsLogo tone="light" height={24} />
            <span aria-hidden className="h-5 w-px bg-white/20" />
            <span className="truncate text-[14px] font-semibold text-white">
              Review guide <span className="hidden font-normal text-top-text sm:inline">· GSIT Helpdesk and GS Chat</span>
            </span>
          </a>
          <nav aria-label="Open the apps" className="ml-auto flex items-center gap-1.5 print:hidden">
            <Link
              href="/login"
              className="inline-flex h-8.5 shrink-0 items-center gap-1.5 rounded-md bg-white/10 px-2.5 text-[12.5px] font-semibold whitespace-nowrap text-white hover:bg-white/18 sm:px-3"
            >
              <LogIn aria-hidden className="size-4" />
              <span className="hidden md:inline">Open GSIT Helpdesk</span>
              <span className="hidden sm:inline md:hidden">Helpdesk</span>
              <span className="sr-only sm:hidden">Open GSIT Helpdesk</span>
            </Link>
            <a
              href={GSCHAT_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex h-8.5 shrink-0 items-center gap-1.5 rounded-md bg-white/10 px-2.5 text-[12.5px] font-semibold whitespace-nowrap text-white hover:bg-white/18 sm:px-3"
            >
              <ExternalLink aria-hidden className="size-4" />
              <span className="hidden md:inline">Open GS Chat</span>
              <span className="hidden sm:inline md:hidden">GS Chat</span>
              <span className="sr-only sm:hidden">Open GS Chat</span>
            </a>
            <button
              type="button"
              onClick={() => window.print()}
              aria-label="Print or save as PDF"
              title="Print or save as PDF"
              className="hidden size-8.5 place-items-center rounded-md text-top-text hover:bg-white/10 hover:text-white sm:grid"
            >
              <Printer aria-hidden className="size-4" />
            </button>
          </nav>
        </div>
      </header>

      {/* Small screens: a contents bar under the header */}
      <div className="sticky top-14 z-20 border-b border-line bg-surface/95 backdrop-blur lg:hidden print:hidden">
        <button
          type="button"
          onClick={() => setMobileOpen((o) => !o)}
          aria-expanded={mobileOpen}
          aria-controls="guide-mobile-contents"
          className="flex h-11 w-full items-center gap-2 px-4 text-left sm:px-6"
        >
          <span className="text-[11px] font-bold tracking-[0.08em] text-label uppercase">Contents</span>
          <span className="min-w-0 flex-1 truncate text-[13px] font-semibold text-heading">{activeLabel}</span>
          {mobileOpen ? <X aria-hidden className="size-4 text-muted" /> : <ChevronDown aria-hidden className="size-4 text-muted" />}
        </button>
        {mobileOpen && (
          <div id="guide-mobile-contents" className="max-h-[70dvh] overflow-y-auto border-t border-line px-4 py-3 sm:px-6">
            {contents(() => setMobileOpen(false))}
          </div>
        )}
      </div>

      <div id="top" className="mx-auto flex max-w-330 gap-8 px-4 sm:px-6 lg:gap-10">
        <aside className="hidden w-64 shrink-0 lg:block print:hidden">
          <nav ref={navRef} aria-label="Guide sections" className="sticky top-14 max-h-[calc(100dvh-3.5rem)] overflow-y-auto py-6 pr-1 scrollbar-thin">
            {contents()}
          </nav>
        </aside>
        <main id="guide-main" className="min-w-0 flex-1 py-6 lg:py-8">
          <div className="mx-auto max-w-230 space-y-10">{children}</div>
          <footer className="mx-auto mt-14 max-w-230 border-t border-line pt-5 pb-10 text-[12.5px] text-muted">
            GSIT Helpdesk and GS Chat · Front-end review guide. The production back end is built after this review.
          </footer>
        </main>
      </div>

      {showTop && (
        <a
          href="#top"
          aria-label="Back to top"
          className="fixed right-4 bottom-4 z-20 grid size-10 place-items-center rounded-full border border-line bg-surface text-ink-2 shadow-pop transition hover:border-primary-100 hover:text-primary print:hidden"
        >
          <ArrowUp aria-hidden className="size-4" />
        </a>
      )}
    </div>
  );
}
