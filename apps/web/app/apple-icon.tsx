import { ImageResponse } from 'next/og';

export const size = { width: 180, height: 180 };
export const contentType = 'image/png';

const SQUARES = [
  { left: 34, top: 34, color: '#0741a2' },
  { left: 94, top: 34, color: '#fc3f28' },
  { left: 34, top: 94, color: '#98cc45' },
  { left: 94, top: 94, color: '#35b191' },
];

/** Home-screen icon: the GS squares on white (iOS rounds the corners itself). */
export default function AppleIcon() {
  return new ImageResponse(
    <div style={{ width: '100%', height: '100%', display: 'flex', position: 'relative', background: '#ffffff' }}>
      {SQUARES.map((s) => (
        <div key={s.color} style={{ position: 'absolute', left: s.left, top: s.top, width: 52, height: 52, borderRadius: 8, background: s.color }} />
      ))}
    </div>,
    size,
  );
}
