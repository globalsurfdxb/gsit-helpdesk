'use client';

import { cn, Dropdown } from '@helpdesk/ui';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import type { ReactNode } from 'react';
import { useCan } from '@/lib/auth';
import { allowedTabs, isActivePath, SECTIONS, SETTINGS_GROUPS, type ScopeTab } from '@/lib/nav';

/** Settings pages the agent may open, in menu order */
export function useSettingsPages(): ScopeTab[] {
  const can = useCan();
  const settings = SECTIONS.find((s) => s.key === 'settings');
  return settings ? allowedTabs(settings, can) : [];
}

export const groupPages = (pages: ScopeTab[]) =>
  SETTINGS_GROUPS.map((group) => ({ group, pages: pages.filter((p) => p.group === group) })).filter((g) => g.pages.length > 0);

function MenuLink({ href, label, icon: Icon, active }: { href: string; label: string; icon?: ScopeTab['icon']; active: boolean }) {
  return (
    <Link
      href={href}
      aria-current={active ? 'page' : undefined}
      className={cn(
        'flex items-center gap-2.5 rounded-md px-2.5 py-2 text-[13px] transition',
        active ? 'bg-primary-soft font-semibold text-primary shadow-[inset_0_0_0_1px_#d3defa]' : 'font-medium text-ink-2 hover:bg-[#eef2fb] hover:text-primary',
      )}
    >
      {Icon && <Icon aria-hidden className={cn('size-4 shrink-0', active ? 'text-primary' : 'text-muted')} />}
      {label}
    </Link>
  );
}

/**
 * Frame of every Settings page: a grouped sub-menu on the left (a page picker on small screens).
 * Agents with a single page (canned responses only) see no menu. /admin itself only redirects, so it gets no menu either.
 */
export function SettingsFrame({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const pages = useSettingsPages();
  if (pathname === '/admin' || pages.length < 2) return <>{children}</>;
  const current = pages.find((p) => isActivePath(pathname, p.href, p.exact));

  return (
    <div className="gap-6 lg:grid lg:grid-cols-[220px_minmax(0,1fr)] lg:items-start 2xl:grid-cols-[240px_minmax(0,1fr)]">
      <nav aria-label="Settings" className="hidden lg:sticky lg:top-[84px] lg:block">
        {groupPages(pages).map(({ group, pages: items }, i) => (
          <div key={group} className={i > 0 ? 'mt-4' : undefined}>
            <p className="mb-1 px-2.5 text-[11px] font-bold tracking-[0.06em] text-label uppercase">{group}</p>
            <ul className="space-y-0.5">
              {items.map((p) => (
                <li key={p.href}>
                  <MenuLink href={p.href} label={p.label} icon={p.icon} active={p === current} />
                </li>
              ))}
            </ul>
          </div>
        ))}
      </nav>
      <div className="min-w-0">
        <div className="mb-4 lg:hidden">
          <Dropdown
            aria-label="Settings page"
            value={current?.href ?? null}
            onChange={(href) => href && router.push(href)}
            options={pages.map((p) => ({ value: p.href, label: p.label, group: p.group }))}
          />
        </div>
        {children}
      </div>
    </div>
  );
}
