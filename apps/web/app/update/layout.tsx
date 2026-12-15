import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { PublicFormLayout } from '@/components/onboarding/public-layout';

export const metadata: Metadata = {
  title: { absolute: 'Update your details · GS IT Remote Support' },
  description: 'Check and update your company details with GS IT Remote Support.',
  robots: { index: false, follow: false, nocache: true, googleBot: { index: false, follow: false } },
  referrer: 'no-referrer',
};

/** Public details-update form for existing clients: see PublicFormLayout */
export default function UpdateLayout({ children }: { children: ReactNode }) {
  return <PublicFormLayout>{children}</PublicFormLayout>;
}
