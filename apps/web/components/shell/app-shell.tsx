'use client';

import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useState, type ReactNode } from 'react';
import { useAuth } from '@/lib/auth';
import { activeTab, sectionFor } from '@/lib/nav';
import { useDocumentTitle } from '@/lib/use-document-title';
import { Rail } from './rail';
import { ShellSkeleton } from './shell-skeleton';
import { TopBar } from './top-bar';

/** Signed-in chrome (GS HRMS layout): navy rail, gradient top bar, centred page body. Guards every app route. */
export function AppShell({ children }: { children: ReactNode }) {
  const { status } = useAuth();
  const router = useRouter();
  const pathname = usePathname();
  // The mobile rail stays open only on the page where it was opened, so navigating closes it
  const [railOpenOn, setRailOpenOn] = useState<string | null>(null);
  const railOpen = railOpenOn === pathname;
  // Default tab title from the navigation; pages with their own subject (a ticket) override it
  const section = sectionFor(pathname);
  const tab = section ? activeTab(section.tabs, pathname) : undefined;
  const ownTitle = /^\/tickets\/(?!new$)[^/]+$/.test(pathname);
  useDocumentTitle(ownTitle ? null : pathname === '/profile' ? 'My profile' : (tab?.label ?? section?.title));

  useEffect(() => {
    if (status === 'signed-out') router.replace(`/login?next=${encodeURIComponent(pathname)}`);
  }, [status, router, pathname]);

  // While the session is restored, show the app's frame so nothing jumps when it arrives
  if (status !== 'signed-in') return <ShellSkeleton />;

  return (
    <div className="flex min-h-dvh">
      <a
        href="#main"
        className="sr-only z-[200] rounded-md bg-surface px-4 py-2 font-semibold text-primary focus:not-sr-only focus:fixed focus:top-3 focus:left-3"
      >
        Skip to content
      </a>
      <Rail open={railOpen} onClose={() => setRailOpenOn(null)} />
      <div className="flex min-w-0 flex-1 flex-col overflow-x-clip lg:ml-[88px]">
        <TopBar onMenu={() => setRailOpenOn(pathname)} />
        <main id="main" className="w-full min-w-0 flex-1 animate-page-in px-4 pt-7 pb-12 sm:px-6 2xl:px-8">
          {children}
        </main>
      </div>
    </div>
  );
}
