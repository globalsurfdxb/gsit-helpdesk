'use client';

import { useEffect } from 'react';
import { ErrorPage } from '@/components/common/states';

/** Catches rendering errors inside the signed-in app and keeps the shell usable. */
export default function AppError({ error, retry }: { error: Error & { digest?: string }; retry: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <ErrorPage
      title="This page could not be displayed"
      description="Something went wrong while showing this page. Try again, or continue from the ticket list."
      onRetry={retry}
    />
  );
}
