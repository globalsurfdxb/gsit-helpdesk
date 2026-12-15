import type { Metadata } from 'next';
import { Suspense } from 'react';
import { PerformancePage } from '@/components/performance/performance-page';

export const metadata: Metadata = { title: 'Performance' };

export default function Performance() {
  // Agent and period live in the URL (useSearchParams), which needs a Suspense boundary
  return (
    <Suspense>
      <PerformancePage />
    </Suspense>
  );
}
