import { cn } from './cn';
import { TONE_TILE, toneFor, type Tone } from './tones';

function initialsOf(name: string) {
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (!words.length) return '?';
  return (words.length === 1 ? words[0]!.slice(0, 2) : `${words[0]![0]}${words[words.length - 1]![0]}`).toUpperCase();
}

const STATUS_DOT = { online: 'bg-success', away: 'bg-warning', on_leave: 'bg-[#7a4bd0]', offline: 'bg-faint' } as const;

export interface AvatarProps {
  name: string;
  size?: number;
  /** Defaults to a tone derived from the name */
  tone?: Tone;
  /** Shows a presence dot */
  status?: keyof typeof STATUS_DOT;
  className?: string;
  /** Avatars next to a visible name are decorative */
  decorative?: boolean;
}

/** Initials tile: a softly rounded square (radius ≈ 0.2 × size). */
export function Avatar({ name, size = 32, tone, status, className, decorative = true }: AvatarProps) {
  return (
    <span
      role={decorative ? undefined : 'img'}
      aria-label={decorative ? undefined : name}
      aria-hidden={decorative || undefined}
      className={cn('relative inline-grid shrink-0 place-items-center font-bold select-none', TONE_TILE[tone ?? toneFor(name)], className)}
      style={{ width: size, height: size, borderRadius: Math.max(4, Math.round(size * 0.2)), fontSize: Math.max(10, Math.round(size * 0.36)) }}
    >
      {initialsOf(name)}
      {status && (
        <span
          className={cn('absolute -right-0.5 -bottom-0.5 rounded-full ring-2 ring-white', STATUS_DOT[status])}
          style={{ width: Math.max(8, size * 0.28), height: Math.max(8, size * 0.28) }}
        />
      )}
    </span>
  );
}

/** Overlapping avatars with a "+n" overflow. */
export function AvatarStack({ names, max = 3, size = 26 }: { names: string[]; max?: number; size?: number }) {
  const shown = names.slice(0, max);
  const rest = names.length - shown.length;
  return (
    <span className="inline-flex items-center">
      {shown.map((n, i) => (
        <span key={`${n}-${i}`} className={cn('rounded-md ring-2 ring-white', i > 0 && '-ml-1.5')}>
          <Avatar name={n} size={size} />
        </span>
      ))}
      {rest > 0 && (
        <span
          className="-ml-1.5 grid place-items-center rounded-md bg-[#eef1f6] text-[11px] font-bold text-muted ring-2 ring-white"
          style={{ width: size, height: size }}
        >
          +{rest}
        </span>
      )}
    </span>
  );
}
