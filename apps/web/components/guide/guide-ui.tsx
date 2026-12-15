import { cn } from '@helpdesk/ui';
import { Check, Info, TriangleAlert } from 'lucide-react';
import type { ReactNode } from 'react';

/** Building blocks of the review guide (/guide). Static markup only, so the content stays a server component. */

export function Section({ id, title, intro, children }: { id: string; title: string; intro?: ReactNode; children: ReactNode }) {
  return (
    <section id={id} aria-labelledby={`${id}-title`} className="scroll-mt-28 border-t border-line pt-9 first:border-t-0 first:pt-0 lg:scroll-mt-20">
      <h2 id={`${id}-title`} className="text-[22px] leading-tight font-extrabold tracking-[-0.02em] text-heading">
        {title}
      </h2>
      {intro && <div className="mt-2 max-w-3xl text-[14.5px] leading-relaxed text-muted">{intro}</div>}
      <div className="mt-5 space-y-4">{children}</div>
    </section>
  );
}

export function PartHeader({ id, tag, title, text, icon }: { id: string; tag: string; title: string; text: string; icon: ReactNode }) {
  return (
    <div
      id={id}
      className="relative scroll-mt-28 overflow-hidden rounded-lg bg-linear-135 from-[#141d3f] via-primary to-[#3d62d0] px-6 py-7 text-white shadow-card sm:px-8 lg:scroll-mt-20"
    >
      <div aria-hidden className="absolute -top-20 -right-16 size-56 rounded-full bg-white/6" />
      <div className="relative flex items-start gap-4">
        <span className="hidden size-11 shrink-0 place-items-center rounded-lg bg-white/12 shadow-[inset_0_0_0_1px_rgba(255,255,255,.15)] sm:grid [&_svg]:size-5.5">
          {icon}
        </span>
        <div>
          <p className="text-[11.5px] font-bold tracking-[0.12em] text-white/65 uppercase">{tag}</p>
          <h2 className="mt-1 text-[26px] leading-tight font-extrabold tracking-[-0.02em] text-white">{title}</h2>
          <p className="mt-2 max-w-2xl text-[14px] leading-relaxed text-white/80">{text}</p>
        </div>
      </div>
    </div>
  );
}

/** A bordered panel; with a title it reads as one feature */
export function Panel({ title, children, className }: { title?: string; children: ReactNode; className?: string }) {
  return (
    <div className={cn('rounded-lg border border-line bg-surface px-5 py-4 shadow-card', className)}>
      {title && <h3 className="mb-2.5 text-[15px] font-bold text-heading">{title}</h3>}
      <div className="space-y-3">{children}</div>
    </div>
  );
}

/** Two panels side by side on wide screens */
export function Pair({ children }: { children: ReactNode }) {
  return <div className="grid gap-4 xl:grid-cols-2">{children}</div>;
}

export function Label({ children }: { children: ReactNode }) {
  return <p className="text-[11px] font-bold tracking-[0.08em] text-primary uppercase">{children}</p>;
}

export function Bullets({ children }: { children: ReactNode }) {
  return <ul className="list-disc space-y-1.5 pl-5 marker:text-faint [&_ul]:mt-1.5 [&_ul]:list-[circle] [&_ul]:space-y-1 [&_ul]:pl-5">{children}</ul>;
}

export function Steps({ items }: { items: ReactNode[] }) {
  return (
    <ol className="space-y-0">
      {items.map((item, i) => (
        <li key={i} className="flex gap-3 border-b border-dashed border-line py-2.5 last:border-b-0">
          <span className="mt-px grid size-6 shrink-0 place-items-center rounded-full bg-primary text-[11.5px] font-bold text-white">{i + 1}</span>
          <div className="min-w-0 flex-1">{item}</div>
        </li>
      ))}
    </ol>
  );
}

export function Callout({ tone = 'info', title, children }: { tone?: 'info' | 'warning'; title?: string; children: ReactNode }) {
  const warning = tone === 'warning';
  const Icon = warning ? TriangleAlert : Info;
  return (
    <div
      className={cn(
        'flex gap-3 rounded-lg border px-4 py-3.5',
        warning ? 'border-warning/30 bg-warning-50 [&_svg]:text-warning-700' : 'border-primary-100 bg-primary-50 [&_svg]:text-primary',
      )}
    >
      <Icon aria-hidden className="mt-0.5 size-4.5 shrink-0" />
      <div className="min-w-0 flex-1 space-y-2">
        {title && <p className="font-bold text-heading">{title}</p>}
        {children}
      </div>
    </div>
  );
}

/** A simple table; `center` lists column indexes to centre (tick columns) */
export function DataTable({ head, rows, center = [], caption }: { head: string[]; rows: ReactNode[][]; center?: number[]; caption?: string }) {
  return (
    <div className="overflow-x-auto rounded-lg border border-line bg-surface shadow-card">
      <table className="w-full border-collapse text-left text-[13.5px]">
        {caption && <caption className="sr-only">{caption}</caption>}
        <thead>
          <tr className="bg-subtle">
            {head.map((h, i) => (
              <th
                key={h}
                scope="col"
                className={cn(
                  'border-b border-line py-2.5 text-[11.5px] font-bold tracking-[0.04em] text-label uppercase',
                  center.includes(i) ? 'w-16 px-2 text-center sm:w-24 sm:px-4' : 'px-3 sm:px-4',
                )}
              >
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, r) => (
            <tr key={r} className="border-b border-line-soft last:border-b-0">
              {row.map((cell, c) => (
                <td key={c} className={cn('py-2.5', center.includes(c) ? 'px-2 text-center align-middle sm:px-4' : 'px-3 align-top sm:px-4')}>
                  {cell}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** A tick for privilege tables, or an empty cell */
export function Tick({ on }: { on?: boolean }) {
  return on ? <Check aria-label="Yes" className="mx-auto block size-4 text-success-700" /> : <span className="sr-only">No</span>;
}

export function Kbd({ children }: { children: ReactNode }) {
  return <code className="rounded border border-line bg-subtle px-1.5 py-px font-mono text-[12px] text-ink">{children}</code>;
}
