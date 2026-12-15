import { buttonClass, GsLogo, StatusState } from '@helpdesk/ui';
import { FileQuestion } from 'lucide-react';
import Link from 'next/link';

/** Fallback 404 outside the signed-in app (in-app addresses use the shell version). */
export default function NotFound() {
  return (
    <main className="grid min-h-dvh place-items-center bg-canvas px-4">
      <div className="flex flex-col items-center">
        <GsLogo height={30} />
        <div className="mt-8 w-full max-w-lg rounded-lg border border-line bg-surface shadow-card">
          <StatusState
            as="h1"
            icon={FileQuestion}
            code="Error 404"
            title="Page not found"
            description="The page you opened does not exist or was moved. Check the link, or continue to GSIT Helpdesk."
            actions={
              <Link href="/tickets" className={buttonClass({ variant: 'primary' })}>
                Go to GSIT Helpdesk
              </Link>
            }
          />
        </div>
      </div>
    </main>
  );
}
