import type { Metadata } from 'next';
import { GsLogo } from '@helpdesk/ui';
import { LockKeyhole } from 'lucide-react';
import type { ReactNode } from 'react';

export const metadata: Metadata = {
  title: { absolute: 'Client onboarding · GS IT Remote Support' },
  description: 'Share your company details with GS IT Remote Support.',
  robots: { index: false, follow: false, nocache: true, googleBot: { index: false, follow: false } },
  referrer: 'no-referrer',
};

/**
 * Public client onboarding form. Deliberately outside the agent app: no session, data or realtime
 * providers, no shell, and nothing that reads the agent's sign-in.
 */
export default function OnboardLayout({ children }: { children: ReactNode }) {
  return (
    <div className="min-h-dvh bg-canvas">
      <header className="border-b border-line bg-surface">
        <div className="mx-auto flex h-16 max-w-3xl items-center justify-between gap-4 px-4 sm:px-6">
          <GsLogo height={26} />
          <span className="inline-flex items-center gap-1.5 text-[12px] font-semibold text-muted">
            <LockKeyhole aria-hidden className="size-3.5" />
            Secure form
          </span>
        </div>
      </header>
      <main className="mx-auto max-w-3xl px-4 py-6 sm:px-6 sm:py-10">{children}</main>
      <footer className="mx-auto max-w-3xl px-4 pb-10 text-center text-[12px] leading-relaxed text-faint sm:px-6">
        Your details go only to the GS IT Remote Support team. This form does not give access to any of our systems.
      </footer>
    </div>
  );
}
