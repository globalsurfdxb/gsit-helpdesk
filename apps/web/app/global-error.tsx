'use client';

import { Button, GsLogo, StatusState } from '@helpdesk/ui';
import { RefreshCw, TriangleAlert } from 'lucide-react';
import { useEffect } from 'react';
import './globals.css';

/** Last-resort screen when the root layout itself fails; replaces the whole document. */
export default function GlobalError({ error, retry }: { error: Error & { digest?: string }; retry: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <html lang="en">
      <body>
        <main className="grid min-h-dvh place-items-center bg-canvas px-4">
          <div className="flex flex-col items-center">
            <GsLogo height={30} />
            <div className="mt-8 w-full max-w-lg rounded-lg border border-line bg-surface shadow-card">
              <StatusState
                as="h1"
                icon={TriangleAlert}
                tone="danger"
                code="Something went wrong"
                title="GSIT Helpdesk could not start"
                description="Reload to try again. If it keeps happening, tell the GSIT Helpdesk team."
                actions={
                  <Button variant="primary" icon={<RefreshCw />} onClick={retry}>
                    Reload
                  </Button>
                }
              />
            </div>
          </div>
        </main>
      </body>
    </html>
  );
}
