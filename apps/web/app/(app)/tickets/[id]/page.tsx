'use client';

import { useParams } from 'next/navigation';
import { TicketDetail } from '@/components/tickets/detail/ticket-detail';

export default function TicketPage() {
  const { id } = useParams<{ id: string }>();
  // Remount per ticket so drafts and composer state never leak between tickets
  return <TicketDetail key={id} id={id} />;
}
