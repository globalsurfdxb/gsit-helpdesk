import type { Metadata } from 'next';
import { Suspense } from 'react';
import { DashboardPage } from '@/components/dashboard/dashboard-page';

export const metadata: Metadata = { title: 'Dashboard' };

export default function Dashboard() {
  // Scope and period live in the URL (useSearchParams), which needs a Suspense boundary
  return (
    <Suspense>
      <DashboardPage />
    </Suspense>
  );
}
