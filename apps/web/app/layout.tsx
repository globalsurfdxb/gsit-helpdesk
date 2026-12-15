import type { Metadata, Viewport } from 'next';
import { DM_Sans } from 'next/font/google';
import type { ReactNode } from 'react';
import './globals.css';

const dmSans = DM_Sans({ subsets: ['latin'], variable: '--font-dm-sans', display: 'swap' });

export const metadata: Metadata = {
  title: { default: 'GSIT Helpdesk', template: '%s · GSIT Helpdesk' },
  description: 'GSIT Helpdesk: the IT remote support workspace for agents',
};

export const viewport: Viewport = { themeColor: '#131c3a' };

/**
 * Root layout: document shell only. Session, data and realtime providers live in the agent app's layouts
 * ((app) and login), so public pages such as the client onboarding form never load them.
 */
export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" className={dmSans.variable}>
      <body>{children}</body>
    </html>
  );
}
