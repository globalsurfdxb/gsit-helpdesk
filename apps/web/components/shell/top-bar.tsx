'use client';

import {
  AVAILABILITIES,
  AVAILABILITY_HINTS,
  AVAILABILITY_LABELS,
  availabilityText,
  formatDuration,
  queryKeys,
  type Availability,
  type AvailabilityInput,
} from '@helpdesk/api';
import { Avatar, Badge, cn, Menu } from '@helpdesk/ui';
import { ChevronDown, ChevronRight, LogOut, Menu as MenuIcon, Pause, Plus, Search, Timer, UserRound } from 'lucide-react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { AVAILABILITY_DOT, LeaveDialog } from '@/components/common/availability';
import { api } from '@/lib/api';
import { useAuth, useCan, useMe } from '@/lib/auth';
import { activeTab, sectionFor, sectionHref } from '@/lib/nav';
import { useApiMutation, useClientUpdatePendingCount, useOnboardingPendingCount, useTimer } from '@/lib/queries';
import { useNow } from '@/lib/use-now';
import { NotificationBell } from './notifications';

/** Running ticket timer; one per agent, controlled by the API. */
function TimerChip() {
  const { data } = useTimer();
  const now = useNow(1000);
  const pause = useApiMutation(() => api.me.pauseTimer(), {
    invalidate: [queryKeys.timer],
    success: 'Timer paused',
  });
  const pathname = usePathname();
  const running = data?.running;
  // On the ticket itself the header already shows the timer
  if (!running || pathname === `/tickets/${running.ticketId}`) return null;
  const elapsed = (now - new Date(running.startedAt).getTime()) / 1000;
  return (
    <div className="hidden items-center gap-1 rounded-md bg-white/10 py-1 pr-1 pl-2.5 text-white md:flex">
      <Timer className="size-4 text-[#9fb6f2]" aria-hidden />
      <Link href={`/tickets/${running.ticketId}`} className="text-[12.5px] font-semibold hover:underline" title={running.ticketSubject}>
        {running.displayId}
      </Link>
      <span className="min-w-[52px] text-center font-mono text-[12.5px] tabular-nums" aria-label={`Elapsed ${formatDuration(elapsed)}`}>
        {formatDuration(elapsed, { clock: true })}
      </span>
      <button
        type="button"
        onClick={() => pause.mutate(undefined)}
        disabled={pause.isPending}
        aria-label="Pause timer"
        title="Pause timer"
        className="grid size-7 place-items-center rounded-md hover:bg-white/15"
      >
        <Pause className="size-3.5" />
      </button>
    </div>
  );
}

function AccountMenu() {
  const me = useMe();
  const { signOut } = useAuth();
  const router = useRouter();
  const [askLeave, setAskLeave] = useState(false);
  const setAvailability = useApiMutation((input: AvailabilityInput) => api.me.setAvailability(input), {
    invalidate: [queryKeys.me, queryKeys.agents],
    // "You are now away", "You are now on leave until 18 Dec"
    success: (m) => `You are now ${availabilityText(m).charAt(0).toLowerCase()}${availabilityText(m).slice(1)}`,
    toastErrors: !askLeave,
    onSuccess: () => setAskLeave(false),
  });

  const availabilityItems = AVAILABILITIES.map((a: Availability) => ({
    key: `av-${a}`,
    label: AVAILABILITY_LABELS[a],
    description: a === 'on_leave' && me.availability === 'on_leave' ? availabilityText(me) : AVAILABILITY_HINTS[a],
    icon: <span aria-hidden className={cn('mx-[3px] size-2.5 rounded-full', AVAILABILITY_DOT[a])} />,
    checked: me.availability === a,
    onSelect: () => {
      if (a === 'on_leave') {
        setAvailability.reset();
        setAskLeave(true);
      } else if (me.availability !== a) setAvailability.mutate({ availability: a });
    },
  }));

  return (
    <>
      <Menu
        width={300}
        header={
          <>
            <div className="flex items-center gap-3 rounded-md bg-linear-to-br from-primary-50 to-[#f6f8fe] px-3 py-3">
              <Avatar name={me.name} size={44} status={me.availability} />
              <div className="min-w-0">
                <p className="truncate text-[14px] font-bold text-heading">{me.name}</p>
                <p className="truncate text-[12px] text-muted">{me.email}</p>
                <Badge size="sm" tone="blue" className="mt-1">
                  {me.roleName}
                </Badge>
              </div>
            </div>
            <p className="px-2.5 pt-3 pb-1 text-[10.5px] font-bold tracking-[0.06em] text-label uppercase">Availability</p>
          </>
        }
        items={[
          ...availabilityItems,
          'separator',
          {
            key: 'profile',
            label: 'My profile',
            description: 'Details, signature and privileges',
            icon: <UserRound />,
            onSelect: () => router.push('/profile'),
          },
          'separator',
          {
            key: 'signout',
            label: 'Sign out',
            icon: <LogOut />,
            danger: true,
            onSelect: async () => {
              await signOut();
              router.replace('/login');
            },
          },
        ]}
        trigger={(props) => (
          <button
            type="button"
            {...props}
            aria-label={`Account menu for ${me.name}, ${availabilityText(me)}`}
            className="flex items-center gap-2.5 rounded-md py-1 pr-1.5 pl-1 transition hover:bg-white/8 aria-expanded:bg-white/10"
          >
            <Avatar name={me.name} size={30} status={me.availability} />
            <span className="hidden min-w-0 text-left md:block">
              <span className="block max-w-[160px] truncate text-[13px] leading-tight font-semibold text-white">{me.name}</span>
              {/* The avatar's dot already shows the colour; the text only names it */}
              <span className="mt-0.5 block text-[11.5px] leading-tight text-[#9fabce]">{availabilityText(me)}</span>
            </span>
            <ChevronDown className="size-4 text-[#9fabce]" aria-hidden />
          </button>
        )}
      />
      {askLeave && (
        <LeaveDialog
          title="Set yourself on leave"
          description="Round-robin skips you while you are on leave. Your running timer stops."
          busy={setAvailability.isPending}
          error={setAvailability.error}
          onClose={() => setAskLeave(false)}
          onConfirm={(leaveUntil) => setAvailability.mutate({ availability: 'on_leave', leaveUntil })}
        />
      )}
    </>
  );
}

/** Search tickets from anywhere; "/" focuses it (unless you are already typing). */
function GlobalSearch() {
  const router = useRouter();
  const [q, setQ] = useState('');
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => {
    const onKey = (e: globalThis.KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      const typing = !!t && (t.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(t.tagName));
      if (e.key === '/' && !typing && !e.metaKey && !e.ctrlKey) {
        e.preventDefault();
        ref.current?.focus();
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, []);
  return (
    <form
      role="search"
      onSubmit={(e) => {
        e.preventDefault();
        const text = q.trim();
        if (!text) return;
        router.push(`/tickets?view=view_all&q=${encodeURIComponent(text)}`);
        setQ('');
        ref.current?.blur();
      }}
      className="relative hidden w-full max-w-[400px] min-w-[220px] xl:block"
    >
      <Search aria-hidden className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-[#8f9bc0]" />
      <input
        ref={ref}
        type="search"
        value={q}
        onChange={(e) => setQ(e.target.value)}
        aria-label="Search tickets"
        placeholder="Search tickets by ID, subject or contact"
        className="peer h-9 w-full rounded-md border border-white/10 bg-white/7 pr-9 pl-9 text-[13px] text-white transition outline-none placeholder:text-[#8f9bc0] hover:bg-white/10 focus:border-white/25 focus:bg-white/12 focus:shadow-none"
      />
      <kbd
        aria-hidden
        className="pointer-events-none absolute top-1/2 right-2.5 -translate-y-1/2 rounded border border-white/15 px-1.5 font-sans text-[11px] leading-[18px] text-[#8f9bc0] peer-focus:hidden"
      >
        /
      </kbd>
    </form>
  );
}

/** Section tabs under the header on small screens; keeps the current tab scrolled into view. */
function SubTabs({ label, children }: { label: string; children: ReactNode }) {
  const ref = useRef<HTMLElement>(null);
  const pathname = usePathname();
  useEffect(() => {
    ref.current?.querySelector('[aria-current="page"]')?.scrollIntoView({ inline: 'nearest', block: 'nearest' });
  }, [pathname]);
  return (
    <nav
      ref={ref}
      aria-label={label}
      className="scrollbar-none flex gap-1.5 overflow-x-auto border-b border-line bg-surface/90 px-4 py-2 backdrop-blur lg:hidden"
    >
      {children}
    </nav>
  );
}

function ScopeLink({ href, label, active, variant, count = 0 }: { href: string; label: string; active: boolean; variant: 'dark' | 'light'; count?: number }) {
  return (
    <Link
      href={href}
      aria-current={active ? 'page' : undefined}
      className={cn(
        'flex items-center rounded-md whitespace-nowrap transition',
        variant === 'dark'
          ? cn('relative h-14 px-3 text-[13.5px]', active ? 'font-semibold text-white' : 'font-medium text-top-text hover:text-white')
          : cn(
              'h-8 px-3 text-[13px]',
              active
                ? 'bg-primary-soft font-semibold text-primary shadow-[inset_0_0_0_1px_#d3defa]'
                : 'font-medium text-ink-2 hover:bg-[#eef2fb] hover:text-primary',
            ),
      )}
    >
      {label}
      {count > 0 && (
        <>
          <span
            aria-hidden
            className={cn(
              'ml-1.5 grid h-[18px] min-w-[18px] place-items-center rounded-full px-1 text-[10.5px] leading-none font-bold tabular-nums',
              variant === 'dark' ? 'bg-danger text-white' : 'bg-primary text-white',
            )}
          >
            {count > 9 ? '9+' : count}
          </span>
          <span className="sr-only">, {count} waiting</span>
        </>
      )}
      {variant === 'dark' && active && <span aria-hidden className="absolute inset-x-3 bottom-0 h-[3px] rounded-t bg-[#5b8def]" />}
    </Link>
  );
}

/** Top bar (GS HRMS .ztop): section title, section tabs, timer, New ticket and account menu. Tabs move to a sub-bar on phones. */
export function TopBar({ onMenu }: { onMenu: () => void }) {
  const pathname = usePathname();
  const can = useCan();
  const section = sectionFor(pathname);
  // Settings lists its pages in a left sub-menu, so the bar shows a breadcrumb there instead of tabs
  const tabs = section?.sidebar ? [] : (section?.tabs ?? []).filter((t) => !t.permission || can(t.permission));
  const crumb = section?.sidebar ? activeTab(section.tabs, pathname) : undefined;
  const current = activeTab(tabs, pathname);
  const pendingOnboarding = useOnboardingPendingCount(tabs.some((t) => t.badge === 'onboarding'));
  const pendingUpdates = useClientUpdatePendingCount(tabs.some((t) => t.badge === 'client-updates'));
  const badgeOf = (t: (typeof tabs)[number]) => (t.badge === 'onboarding' ? pendingOnboarding : t.badge === 'client-updates' ? pendingUpdates : 0);
  // "Settings" opens the agent's first Settings page; on that page it is plain text
  const sectionLink = section ? sectionHref(section, can) : undefined;
  const showNew = can('tickets.create') && pathname !== '/tickets/new';

  return (
    <div className="sticky top-0 z-30">
      <header className="flex h-14 items-center gap-1 bg-linear-to-r from-[#131c3a] to-[#1a2756] pr-3 pl-1.5 shadow-[0_6px_24px_rgba(10,16,36,.16)] sm:pr-3.5">
        <button
          type="button"
          onClick={onMenu}
          aria-label="Open navigation"
          className="grid size-9 place-items-center rounded-md text-top-text hover:bg-white/9 hover:text-white lg:hidden"
        >
          <MenuIcon className="size-[18px]" />
        </button>
        {section?.sidebar ? (
          <nav aria-label="Breadcrumb" className="min-w-0 px-2 sm:px-3">
            <ol className="flex min-w-0 items-center gap-2 text-[15px] whitespace-nowrap">
              <li className="shrink-0">
                {crumb && sectionLink !== crumb.href ? (
                  <Link href={sectionLink ?? section.href} className="font-semibold text-top-text hover:text-white">
                    {section.title}
                  </Link>
                ) : (
                  <span aria-current="page" className="font-semibold text-white">
                    {section.title}
                  </span>
                )}
              </li>
              {crumb && (
                <li className="flex min-w-0 items-center gap-2">
                  <ChevronRight aria-hidden className="size-4 shrink-0 text-top-text" />
                  <span aria-current="page" className="truncate font-semibold text-white">
                    {crumb.label}
                  </span>
                </li>
              )}
            </ol>
          </nav>
        ) : (
          <p className="truncate px-2 text-[15px] font-semibold whitespace-nowrap text-white sm:px-3">{section?.title ?? 'Helpdesk'}</p>
        )}
        {tabs.length > 1 && (
          <>
            <span aria-hidden className="mr-1 hidden h-5 w-px bg-white/12 lg:block" />
            <nav aria-label={`${section?.title} pages`} className="scrollbar-none hidden h-14 items-stretch overflow-x-auto lg:flex">
              {tabs.map((t) => (
                <ScopeLink key={t.href} href={t.href} label={t.label} count={badgeOf(t)} active={t === current} variant="dark" />
              ))}
            </nav>
          </>
        )}
        <div className="flex min-w-0 flex-1 justify-center px-4">
          {/* The ticket list has its own search, so the global one would be a duplicate there */}
          {pathname !== '/tickets' && <GlobalSearch />}
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <TimerChip />
          <NotificationBell />
          {showNew && (
            <Link
              href="/tickets/new"
              aria-label="New ticket"
              className="flex h-9 items-center gap-1.5 rounded-md bg-accent px-2.5 text-[13px] font-semibold text-white shadow-[0_4px_12px_rgba(47,111,214,.35)] transition hover:bg-[#3a7ce0] sm:px-3"
            >
              <Plus className="size-4" aria-hidden />
              <span className="hidden sm:inline">New ticket</span>
            </Link>
          )}
          <span aria-hidden className="mx-1 hidden h-6 w-px bg-white/12 sm:block" />
          <AccountMenu />
        </div>
      </header>
      {tabs.length > 1 && (
        <SubTabs label={`${section?.title} pages`}>
          {tabs.map((t) => (
            <ScopeLink key={t.href} href={t.href} label={t.label} count={badgeOf(t)} active={t === current} variant="light" />
          ))}
        </SubTabs>
      )}
    </div>
  );
}
