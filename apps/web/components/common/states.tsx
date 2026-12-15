'use client';

import { Button, buttonClass, Card, StatusState } from '@helpdesk/ui';
import { ArrowLeft, FileQuestion, Lock, RefreshCw, TriangleAlert } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import type { ReactNode } from 'react';
import { useDocumentTitle } from '@/lib/use-document-title';

/** Page-level state inside the shell: a card filling most of the viewport, content centred. */
function PageState({ children }: { children: ReactNode }) {
  return <Card className="grid min-h-[min(560px,70dvh)] place-items-center">{children}</Card>;
}

function BackButton() {
  const router = useRouter();
  return (
    <Button icon={<ArrowLeft />} onClick={() => (window.history.length > 1 ? router.back() : router.push('/tickets'))}>
      Go back
    </Button>
  );
}

export function NotFoundPage({
  title = 'Page not found',
  description = 'The page you opened does not exist or was moved. Check the link, or continue from the ticket list.',
  href = '/tickets',
  hrefLabel = 'Go to tickets',
}: {
  title?: string;
  description?: string;
  href?: string;
  hrefLabel?: string;
}) {
  useDocumentTitle(title);
  return (
    <PageState>
      <StatusState
        as="h1"
        icon={FileQuestion}
        code="Error 404"
        title={title}
        description={description}
        actions={
          <>
            <Link href={href} className={buttonClass({ variant: 'primary' })}>
              {hrefLabel}
            </Link>
            <BackButton />
          </>
        }
      />
    </PageState>
  );
}

export function NoAccessPage({ what = 'this page' }: { what?: string }) {
  return (
    <PageState>
      <StatusState
        as="h1"
        icon={Lock}
        tone="warning"
        code="No access"
        title="You don't have access"
        description={`Ask a Super Admin for the privilege to manage ${what}.`}
        actions={
          <>
            <Link href="/tickets" className={buttonClass({ variant: 'primary' })}>
              Go to tickets
            </Link>
            <BackButton />
          </>
        }
      />
    </PageState>
  );
}

export function ErrorPage({ title = 'This page could not be loaded', description, onRetry }: { title?: string; description?: string; onRetry?: () => void }) {
  return (
    <PageState>
      <StatusState
        as="h1"
        icon={TriangleAlert}
        tone="danger"
        code="Something went wrong"
        title={title}
        description={description ?? 'Check your connection and try again. If it keeps happening, tell the GSIT Helpdesk team.'}
        actions={
          <>
            {onRetry && (
              <Button variant="primary" icon={<RefreshCw />} onClick={onRetry}>
                Try again
              </Button>
            )}
            <Link href="/tickets" className={buttonClass({ variant: onRetry ? 'secondary' : 'primary' })}>
              Go to tickets
            </Link>
          </>
        }
      />
    </PageState>
  );
}
