'use client';

import { formatDate } from '@helpdesk/api';
import { Alert } from '@helpdesk/ui';
import Link from 'next/link';
import { clientUpdateHref } from '@/lib/nav';
import { useClientUpdateLinks, useClientUpdateRequests } from '@/lib/queries';

/** On the company page: changes from the client waiting for review, or a link the client hasn't used yet */
export function ClientUpdateNotice({ companyId }: { companyId: string }) {
  const requests = useClientUpdateRequests({ status: 'pending', companyId });
  const links = useClientUpdateLinks({ companyId });
  const waiting = requests.data?.items ?? [];
  const open = links.data?.find((l) => l.status === 'active');

  if (waiting.length) {
    return (
      <Alert tone="info" className="mb-5" title="The client sent changes to their details">
        {waiting.map((r, i) => (
          <span key={r.id}>
            {i > 0 && ', '}
            <Link href={clientUpdateHref(r.id)} className="font-semibold underline">
              Review {r.reference}
            </Link>
          </span>
        ))}
        . Nothing changes until someone approves them.
      </Alert>
    );
  }
  if (open) {
    return (
      <p className="mb-5 text-[12.5px] text-muted">
        A details update link was sent{open.email ? ` to ${open.email}` : ''} by {open.createdBy.name}.{' '}
        {open.openedAt ? 'The client has opened it' : 'Not opened yet'}; it expires on {formatDate(open.expiresAt)}.{' '}
        <Link href="/companies/updates?tab=links" className="font-semibold text-primary hover:underline">
          Manage links
        </Link>
      </p>
    );
  }
  return null;
}
