/** Colour tones shared by badges, avatars, tags and stat tiles (same palette as GS HRMS). */
export type Tone = 'blue' | 'green' | 'amber' | 'orange' | 'red' | 'purple' | 'teal' | 'gray';

/** Full class strings so Tailwind can see them. */
export const TONE_BADGE: Record<Tone, { pill: string; dot: string }> = {
  blue: { pill: 'bg-primary-50 text-primary', dot: 'bg-primary' },
  green: { pill: 'bg-success-50 text-success-700', dot: 'bg-success' },
  amber: { pill: 'bg-warning-50 text-warning-700', dot: 'bg-warning' },
  orange: { pill: 'bg-[#fef0e6] text-[#c2410c]', dot: 'bg-[#f97316]' },
  red: { pill: 'bg-danger-50 text-danger-700', dot: 'bg-danger' },
  purple: { pill: 'bg-[#f0eafc] text-[#6d3fc4]', dot: 'bg-[#7a4bd0]' },
  teal: { pill: 'bg-[#e3f4f8] text-[#0b7a90]', dot: 'bg-[#0e8fa8]' },
  gray: { pill: 'bg-[#f1f3f5] text-[#4b5563]', dot: 'bg-[#9ca3af]' },
};

/** Icon tiles (stat strip, empty states, avatars). */
export const TONE_TILE: Record<Tone, string> = {
  blue: 'bg-[#e7f0fc] text-[#2f6fd6]',
  green: 'bg-[#e7f6ee] text-[#1f9d63]',
  amber: 'bg-[#fdf3df] text-[#c6851b]',
  orange: 'bg-[#fef0e6] text-[#ea6c10]',
  red: 'bg-[#fce9e7] text-[#d5493f]',
  purple: 'bg-[#f0eafc] text-[#7a4bd0]',
  teal: 'bg-[#e3f4f8] text-[#0e8fa8]',
  gray: 'bg-[#eef1f6] text-[#6b7690]',
};

const SEEDED: Tone[] = ['blue', 'purple', 'green', 'amber', 'teal', 'red', 'orange'];

/** Stable tone for a name or id, so the same person always gets the same colour. */
export function toneFor(seed: string): Tone {
  let hash = 0;
  for (let i = 0; i < seed.length; i++) hash = (hash * 31 + seed.charCodeAt(i)) | 0;
  return SEEDED[Math.abs(hash) % SEEDED.length]!;
}

/** Text colour per tone, for charts that draw with currentColor (sparklines, bars, donut segments). */
export const TONE_TEXT: Record<Tone, string> = {
  blue: 'text-primary',
  green: 'text-success',
  amber: 'text-warning',
  orange: 'text-[#f97316]',
  red: 'text-danger',
  purple: 'text-[#7a4bd0]',
  teal: 'text-[#0e8fa8]',
  gray: 'text-faint',
};

/** Solid fill per tone (bars, legend dots). */
export const TONE_FILL: Record<Tone, string> = {
  blue: 'bg-primary',
  green: 'bg-success',
  amber: 'bg-warning',
  orange: 'bg-[#f97316]',
  red: 'bg-danger',
  purple: 'bg-[#7a4bd0]',
  teal: 'bg-[#0e8fa8]',
  gray: 'bg-faint',
};
