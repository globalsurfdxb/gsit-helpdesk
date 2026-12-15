'use client';

import { formatDateTime, formatRelative } from '@helpdesk/api';
import { Alert, Badge, Card, CardHeader, PageHeader, Skeleton, SkeletonRegion } from '@helpdesk/ui';
import type { ReactNode } from 'react';
import { LoadError, PermissionGate } from '@/components/common/bits';
import { useGsChatIntegration } from '@/lib/queries';
import { useNow } from '@/lib/use-now';

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="grid gap-1 border-b border-line-soft px-[22px] py-3 last:border-b-0 sm:grid-cols-[200px_1fr] sm:gap-4">
      <dt className="text-[13px] text-ink-3">{label}</dt>
      <dd className="min-w-0 text-[13px] break-words text-ink">{children}</dd>
    </div>
  );
}

function When({ at, now }: { at: string | null; now: number }) {
  if (!at) return <span className="text-ink-3">Never</span>;
  return (
    <time dateTime={at} title={formatDateTime(at)}>
      {formatRelative(at, now)}
    </time>
  );
}

function IntegrationsPage() {
  const status = useGsChatIntegration();
  const now = useNow();

  return (
    <>
      <PageHeader title="Integrations" description="Apps connected to GSIT Helpdesk. Secrets are masked; change them in the server environment." />
      {status.isPending ? (
        <SkeletonRegion label="Loading integrations">
          <div className="rounded-lg border border-line bg-surface p-5 shadow-card">
            <Skeleton className="h-4 w-40" />
            <Skeleton className="mt-5 h-40 w-full" />
          </div>
        </SkeletonRegion>
      ) : status.isError ? (
        <Card className="p-5">
          <LoadError error={status.error} onRetry={() => status.refetch()} />
        </Card>
      ) : (
        <Card>
          <CardHeader
            title="GS Chat"
            description="Creates tickets from chat conversations and receives status and assignee changes."
            actions={
              status.data.usingDevDefaults ? (
                <Badge tone="amber" dot>
                  Development secrets
                </Badge>
              ) : (
                <Badge tone="green" dot>
                  Configured
                </Badge>
              )
            }
          />
          {status.data.usingDevDefaults && (
            <div className="border-b border-line-soft px-[22px] py-3">
              <Alert tone="warning" title="Development secrets in use">
                Set GSCHAT_SERVICE_KEY and GSCHAT_WEBHOOK_SECRET on both servers before going live.
              </Alert>
            </div>
          )}
          <dl>
            <Row label="Service key">
              <code className="font-mono">{status.data.serviceKey}</code>
            </Row>
            <Row label="Webhook secret">
              <code className="font-mono">{status.data.webhookSecret}</code>
            </Row>
            <Row label="Webhook URL">
              <code className="font-mono">{status.data.webhookUrl}</code>
            </Row>
            <Row label="Trusted chat origin">
              <code className="font-mono">{status.data.chatOrigin}</code>
              <p className="mt-1 text-ink-3">“From chat” links are shown only for this origin.</p>
            </Row>
            <Row label="Key can call">
              <ul className="space-y-0.5">
                {status.data.allowedRoutes.map((r) => (
                  <li key={r}>
                    <code className="font-mono">{r}</code>
                  </li>
                ))}
              </ul>
              <p className="mt-1 text-ink-3">Every other request with the key is refused.</p>
            </Row>
            <Row label="Tickets from chat">{status.data.ticketsCreated}</Row>
            <Row label="Last request from GS Chat">
              <When at={status.data.lastRequestAt} now={now} />
            </Row>
            <Row label="Last webhook">
              {status.data.lastWebhook ? (
                <span className="inline-flex flex-wrap items-center gap-2">
                  <Badge tone={status.data.lastWebhook.ok ? 'green' : 'red'} size="sm">
                    {status.data.lastWebhook.ok ? 'Delivered' : 'Failed after retries'}
                  </Badge>
                  <span>
                    {status.data.lastWebhook.ticket} · <When at={status.data.lastWebhook.at} now={now} />
                    {status.data.lastWebhook.status > 0 && ` · HTTP ${status.data.lastWebhook.status}`}
                  </span>
                </span>
              ) : (
                <span className="text-ink-3">None sent yet</span>
              )}
            </Row>
          </dl>
        </Card>
      )}
    </>
  );
}

export default function Page() {
  return (
    <PermissionGate permission="admin.integrations" what="integrations">
      <IntegrationsPage />
    </PermissionGate>
  );
}
