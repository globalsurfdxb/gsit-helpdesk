import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { PublicFormLayout } from '@/components/onboarding/public-layout';

export const metadata: Metadata = {
  title: { absolute: 'Client onboarding · GS IT Remote Support' },
  description: 'Share your company details with GS IT Remote Support.',
  robots: { index: false, follow: false, nocache: true, googleBot: { index: false, follow: false } },
  referrer: 'no-referrer',
};

/** Public client onboarding form: see PublicFormLayout */
export default function OnboardLayout({ children }: { children: ReactNode }) {
  return <PublicFormLayout>{children}</PublicFormLayout>;
}
