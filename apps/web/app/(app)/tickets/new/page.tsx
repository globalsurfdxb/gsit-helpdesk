import type { Metadata } from 'next';
import { Suspense } from 'react';
import { NewTicketForm } from '@/components/tickets/new/new-ticket-form';

export const metadata: Metadata = { title: 'New ticket' };

export default function NewTicketPage() {
  // The form reads ?subject= and ?requesterId= prefill values (useSearchParams)
  return (
    <Suspense>
      <NewTicketForm />
    </Suspense>
  );
}
