import type { Metadata } from 'next';
import { Suspense } from 'react';
import { TicketListPage } from '@/components/tickets/list/ticket-list-page';

export const metadata: Metadata = { title: 'Tickets' };

export default function TicketsPage() {
  // The list reads its filters from the URL (useSearchParams), which needs a Suspense boundary
  return (
    <Suspense>
      <TicketListPage />
    </Suspense>
  );
}
