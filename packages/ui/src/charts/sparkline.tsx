import { cn } from '../cn';

export interface SparklineProps {
  /** Oldest first; null values are skipped */
  values: (number | null)[];
  height?: number;
  /** Sets the colour through currentColor, e.g. text-primary */
  className?: string;
}

/** Decorative trend line with a faint fill. Stretches to its container's width. */
export function Sparkline({ values, height = 28, className }: SparklineProps) {
  const points = values.flatMap((v, i) => (v === null ? [] : [[i, v] as const]));
  if (points.length < 2) return <div aria-hidden className={className} style={{ height }} />;
  const nums = points.map(([, v]) => v);
  const min = Math.min(0, ...nums);
  const range = Math.max(...nums) - min || 1;
  const last = values.length - 1 || 1;
  const pad = 3;
  const x = (i: number) => (i / last) * 100;
  const y = (v: number) => height - pad - ((v - min) / range) * (height - pad * 2);
  const line = points.map(([i, v], n) => `${n ? 'L' : 'M'}${x(i).toFixed(2)},${y(v).toFixed(2)}`).join(' ');
  const area = `${line} L${x(points.at(-1)![0]).toFixed(2)},${height} L${x(points[0]![0]).toFixed(2)},${height} Z`;
  return (
    <svg aria-hidden viewBox={`0 0 100 ${height}`} preserveAspectRatio="none" className={cn('block w-full overflow-visible', className)} style={{ height }}>
      <path d={area} className="fill-current opacity-[0.08]" />
      <path d={line} fill="none" stroke="currentColor" strokeWidth={1.75} strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}
