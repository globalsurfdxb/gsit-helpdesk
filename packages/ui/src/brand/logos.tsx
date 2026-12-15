import { BRAND, GS_FLIP, GS_LETTERS, GS_SQUARE_SIZE, GS_SQUARES, GS_VIEWBOX } from './brand-assets';

/** The GS Group logo. tone="light" turns the letters white for dark backgrounds; the squares keep their colours. */
export function GsLogo({ tone = 'dark', height = 28, title = 'GS' }: { tone?: 'dark' | 'light'; height?: number; title?: string }) {
  const ink = tone === 'light' ? '#ffffff' : BRAND.ink;
  return (
    <svg viewBox={GS_VIEWBOX} height={height} role="img" aria-label={title} style={{ display: 'block', width: 'auto' }}>
      <g transform={GS_FLIP}>
        {GS_LETTERS.map((l) => (
          <path key={l.at} transform={`translate(${l.at})`} d={l.d} fill={ink} />
        ))}
        {GS_SQUARES.map((q) => (
          <rect key={`${q.x}-${q.y}`} x={q.x} y={q.y} width={GS_SQUARE_SIZE} height={GS_SQUARE_SIZE} fill={q.fill} />
        ))}
      </g>
    </svg>
  );
}

/** Microsoft four-square mark for the "Continue with Microsoft" button. */
export function MicrosoftLogo({ size = 18 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 21 21" aria-hidden>
      <rect x="1" y="1" width="9" height="9" fill="#f25022" />
      <rect x="11" y="1" width="9" height="9" fill="#7fba00" />
      <rect x="1" y="11" width="9" height="9" fill="#00a4ef" />
      <rect x="11" y="11" width="9" height="9" fill="#ffb900" />
    </svg>
  );
}
