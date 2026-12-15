'use client';

import { useId, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import { cn } from '../cn';
import { TONE_FILL, TONE_TEXT, type Tone } from '../tones';
import { niceScale, useElementWidth } from './shared';

export interface ChartSeries {
  key: string;
  label: string;
  values: number[];
  tone: Tone;
  /** Faint fill under the line (use for the main series only) */
  area?: boolean;
}

export interface AreaChartProps {
  /** One label per point, shown in the tooltip ("Mon 14 Dec", "09:00") */
  labels: string[];
  /** Short axis labels, same length as labels; thinned automatically to fit */
  ticks: string[];
  series: ChartSeries[];
  /** Accessible name, e.g. "Tickets created and resolved, last 7 days" */
  title: string;
  height?: number;
  className?: string;
}

const PAD = { top: 12, right: 10, bottom: 26, left: 34 };

/**
 * Line/area chart for a few series over time: horizontal gridlines, hover or arrow-key crosshair
 * with a tooltip, and a visually hidden data table for screen readers.
 */
export function AreaChart({ labels, ticks, series, title, height = 240, className }: AreaChartProps) {
  const ref = useRef<HTMLDivElement>(null);
  const width = useElementWidth(ref);
  const [active, setActive] = useState<number | null>(null);
  const tableId = useId();
  const n = labels.length;
  const plotW = Math.max(0, width - PAD.left - PAD.right);
  const plotH = height - PAD.top - PAD.bottom;
  const max = Math.max(0, ...series.flatMap((s) => s.values));
  const { top, ticks: yTicks } = niceScale(max);
  const x = (i: number) => PAD.left + (n <= 1 ? plotW / 2 : (i / (n - 1)) * plotW);
  const y = (v: number) => PAD.top + plotH - (v / top) * plotH;
  const path = (values: number[]) => values.map((v, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(' ');
  const every = Math.max(1, Math.ceil(n / Math.max(2, Math.floor(plotW / 64))));

  const pick = (e: PointerEvent<HTMLDivElement>) => {
    if (!n || !plotW) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const ratio = (e.clientX - rect.left - PAD.left) / plotW;
    setActive(Math.max(0, Math.min(n - 1, Math.round(ratio * (n - 1)))));
  };
  const onKey = (e: KeyboardEvent<HTMLDivElement>) => {
    const moves: Record<string, (i: number) => number> = {
      ArrowLeft: (i) => i - 1,
      ArrowRight: (i) => i + 1,
      Home: () => 0,
      End: () => n - 1,
    };
    const move = moves[e.key];
    if (!move || !n) return;
    e.preventDefault();
    setActive((i) => Math.max(0, Math.min(n - 1, move(i ?? n - 1))));
  };

  const tipLeft = active === null ? 0 : Math.min(Math.max(x(active), 80), Math.max(80, width - 80));

  return (
    <div className={cn('relative', className)}>
      <div
        ref={ref}
        role="group"
        tabIndex={0}
        aria-label={`${title}. Use the left and right arrow keys to read each point.`}
        aria-describedby={tableId}
        onPointerMove={pick}
        onPointerLeave={() => setActive(null)}
        onKeyDown={onKey}
        onFocus={() => setActive((i) => i ?? n - 1)}
        onBlur={() => setActive(null)}
        className="relative touch-pan-y rounded-md outline-none"
        style={{ height }}
      >
        {width > 0 && (
          <svg aria-hidden width={width} height={height} className="block overflow-visible">
            {yTicks.map((t) => (
              <g key={t}>
                <line x1={PAD.left} x2={width - PAD.right} y1={y(t)} y2={y(t)} className="stroke-line-soft" strokeWidth={1} />
                <text x={PAD.left - 8} y={y(t)} dy="0.32em" textAnchor="end" className="fill-faint text-[11px] tabular-nums">
                  {t}
                </text>
              </g>
            ))}
            {ticks.map((t, i) =>
              i % every === 0 || (i === n - 1 && (n - 1) % every > every / 2) ? (
                <text key={i} x={x(i)} y={height - 6} textAnchor="middle" className="fill-faint text-[11px]">
                  {t}
                </text>
              ) : null,
            )}
            {series.map((s) =>
              s.area && n > 1 ? (
                <path
                  key={`${s.key}-area`}
                  d={`${path(s.values)} L${x(n - 1)},${y(0)} L${x(0)},${y(0)} Z`}
                  className={cn('fill-current opacity-[0.09]', TONE_TEXT[s.tone])}
                />
              ) : null,
            )}
            {series.map((s) => (
              <path
                key={s.key}
                d={path(s.values)}
                fill="none"
                stroke="currentColor"
                strokeWidth={2}
                strokeLinejoin="round"
                strokeLinecap="round"
                className={TONE_TEXT[s.tone]}
              />
            ))}
            {active !== null && (
              <g>
                <line x1={x(active)} x2={x(active)} y1={PAD.top} y2={PAD.top + plotH} className="stroke-field-hover" strokeDasharray="3 3" />
                {series.map((s) => (
                  <circle
                    key={s.key}
                    cx={x(active)}
                    cy={y(s.values[active] ?? 0)}
                    r={4}
                    strokeWidth={2}
                    className={cn('fill-surface stroke-current', TONE_TEXT[s.tone])}
                  />
                ))}
              </g>
            )}
          </svg>
        )}
        {active !== null && (
          <div
            aria-hidden
            className="pointer-events-none absolute top-0 z-10 min-w-36 -translate-x-1/2 animate-pop-in rounded-lg border border-line bg-surface px-3 py-2 shadow-pop"
            style={{ left: tipLeft }}
          >
            <p className="text-[11.5px] font-semibold text-muted">{labels[active]}</p>
            {series.map((s) => (
              <p key={s.key} className="mt-1 flex items-center gap-2 text-[12.5px]">
                <span className={cn('size-2 rounded-full', TONE_FILL[s.tone])} />
                <span className="flex-1 text-ink-2">{s.label}</span>
                <span className="font-bold text-heading tabular-nums">{s.values[active]}</span>
              </p>
            ))}
          </div>
        )}
      </div>
      <table id={tableId} className="sr-only">
        <caption>{title}</caption>
        <thead>
          <tr>
            <th scope="col">Period</th>
            {series.map((s) => (
              <th key={s.key} scope="col">
                {s.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {labels.map((l, i) => (
            <tr key={i}>
              <th scope="row">{l}</th>
              {series.map((s) => (
                <td key={s.key}>{s.values[i]}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** Inline legend for a chart's card header. */
export function ChartLegend({ items, className }: { items: { key: string; label: string; tone: Tone }[]; className?: string }) {
  return (
    <ul className={cn('flex flex-wrap items-center gap-x-4 gap-y-1 text-[12px] text-muted', className)}>
      {items.map((i) => (
        <li key={i.key} className="inline-flex items-center gap-1.5">
          <span aria-hidden className={cn('h-0.5 w-3.5 rounded-full', TONE_FILL[i.tone])} />
          {i.label}
        </li>
      ))}
    </ul>
  );
}
