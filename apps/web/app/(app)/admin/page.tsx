'use client';

import { TableSkeleton } from '@helpdesk/ui';
import { useRouter } from 'next/navigation';
import { useEffect } from 'react';
import { useSettingsPages } from '@/components/settings/settings-frame';

/**
 * Settings has no home page: /admin opens the first Settings page the agent may use
 * (Agents for a Super Admin, Groups & routing for a Lead, Canned responses for an Agent).
 * `replace` keeps /admin out of history, so Back never lands here.
 */
export default function SettingsIndexPage() {
  const router = useRouter();
  const target = useSettingsPages()[0]?.href ?? '/tickets';

  useEffect(() => {
    router.replace(target);
  }, [router, target]);

  return <TableSkeleton label="Opening settings" rows={6} columns={5} avatar />;
}
