'use client';

import { useEffect } from 'react';

const SUFFIX = 'GSIT Helpdesk';

/** Sets the browser tab title for client-rendered pages ("TKT-10428 · GSIT Helpdesk"). */
export function useDocumentTitle(title: string | null | undefined) {
  useEffect(() => {
    if (title) document.title = `${title} · ${SUFFIX}`;
  }, [title]);
}
