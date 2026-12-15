'use client';

import type { SignatureDoc } from '@helpdesk/api';
import { cn } from '@helpdesk/ui';
import { Monitor, Moon, Smartphone, Sun, type LucideIcon } from 'lucide-react';
import { useState } from 'react';
import { SignatureView } from '@/components/common/signature-view';
import { useConfig } from '@/lib/queries';

function Toggle<V extends string>({
  label,
  value,
  onChange,
  options,
}: {
  label: string;
  value: V;
  onChange: (v: V) => void;
  options: { value: V; label: string; icon: LucideIcon }[];
}) {
  return (
    <div role="radiogroup" aria-label={label} className="flex rounded-md border border-line bg-surface p-0.5">
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={value === o.value}
          onClick={() => onChange(o.value)}
          title={o.label}
          className={cn(
            'inline-flex h-7 items-center gap-1 rounded px-2 text-[12px] font-semibold text-muted hover:text-ink',
            value === o.value && 'bg-primary-50 text-primary hover:text-primary',
          )}
        >
          <o.icon aria-hidden className="size-3.5" />
          <span className="hidden sm:inline">{o.label}</span>
        </button>
      ))}
    </div>
  );
}

/**
 * How a reply with this signature reaches the client: a realistic email at desktop or phone width,
 * in light or dark mode, like Outlook's signature preview. Updates as the signature changes.
 */
export function EmailPreview({ doc, agentName, signatureName }: { doc: SignatureDoc; agentName: string; signatureName: string }) {
  const config = useConfig();
  const [width, setWidth] = useState<'desktop' | 'phone'>('desktop');
  const [mode, setMode] = useState<'light' | 'dark'>('light');
  const dark = mode === 'dark';
  const supportEmail = config.data?.supportEmail ?? 'support@example.com';

  return (
    <section aria-label={`Preview of ${signatureName || 'signature'}`} className="flex min-w-0 flex-col gap-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-[12.5px] font-semibold text-ink-2">Preview</p>
        <div className="flex gap-1.5">
          <Toggle
            label="Preview width"
            value={width}
            onChange={setWidth}
            options={[
              { value: 'desktop', label: 'Desktop', icon: Monitor },
              { value: 'phone', label: 'Phone', icon: Smartphone },
            ]}
          />
          <Toggle
            label="Preview colours"
            value={mode}
            onChange={setMode}
            options={[
              { value: 'light', label: 'Light', icon: Sun },
              { value: 'dark', label: 'Dark', icon: Moon },
            ]}
          />
        </div>
      </div>
      <div className="rounded-lg border border-line bg-canvas p-3">
        <div
          style={{ maxWidth: width === 'phone' ? 375 : 600 }}
          className={cn(
            'mx-auto overflow-hidden rounded-md border shadow-card transition-[max-width]',
            dark ? 'border-[#3c4043] bg-[#1f1f1f]' : 'border-line bg-white',
          )}
        >
          <dl
            className={cn(
              'grid grid-cols-[56px_1fr] gap-x-2 gap-y-0.5 border-b px-4 py-3 text-[12px]',
              dark ? 'border-[#3c4043] text-[#bdc1c6]' : 'border-line-soft text-muted',
            )}
          >
            <dt className="font-semibold">From</dt>
            <dd className="truncate">
              {agentName} &lt;{supportEmail}&gt;
            </dd>
            <dt className="font-semibold">To</dt>
            <dd className="truncate">Ahmed Saleh &lt;ahmed.saleh@atlaslogistics.example&gt;</dd>
            <dt className="font-semibold">Subject</dt>
            <dd className={cn('truncate font-semibold', dark ? 'text-[#e8eaed]' : 'text-ink')}>Re: VPN not connecting [TKT-10412]</dd>
          </dl>
          <div className={cn('px-4 py-4 text-[13.5px] leading-relaxed', dark ? 'text-[#e8eaed]' : 'text-ink')}>
            <p>Hi Ahmed,</p>
            <p className="mt-3">The VPN profile has been reset on our side. Please try connecting again and let us know if it still fails.</p>
            <SignatureView doc={doc} tone={mode} className="mt-4" />
          </div>
        </div>
      </div>
    </section>
  );
}
