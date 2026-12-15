/**
 * The GS IT logo (from gs-it.ae): "GS" in ink, a blue full stop and "IT" in grey.
 * tone="light" is for dark backgrounds: white letters, with the stop and "IT" lightened so they stay readable.
 */
const GS_IT_PATHS = {
  s: 'M60.0746 41H50.1677C45.0419 41 40.8723 36.8303 40.8723 31.7094V30.8935H47.968V31.7094C47.968 32.923 48.9529 33.9111 50.1677 33.9111H60.0746C62.1348 33.9111 63.8133 32.2342 63.8133 30.176V27.8062C63.8133 25.748 62.1348 24.0711 60.0746 24.0711H50.9516C44.9762 24.0711 40.1172 19.2126 40.1172 13.243V10.8609C40.1172 4.8954 44.9762 0.0368996 50.9516 0.0368996H60.7599C65.8857 0.0368996 70.0594 4.2066 70.0594 9.3275L70.043 10.209L62.9473 10.0737L62.9637 9.2783C62.9637 8.1139 61.9747 7.1258 60.7599 7.1258H50.9516C48.8914 7.1258 47.2129 8.8027 47.2129 10.8609V13.243C47.2129 15.3012 48.8914 16.9781 50.9516 16.9781H60.0746C66.0499 16.9781 70.9089 21.8325 70.9089 27.8021V30.1719C70.9089 36.1415 66.0458 40.9959 60.0746 40.9959V41Z',
  stop: 'M86.2561 34.0669H79.3164V41H86.2561V34.0669Z',
  g: 'M28.6905 41H20.5032C9.1969 41 0 31.8119 0 20.5205C0 9.2291 9.1969 0.0368996 20.4991 0.0368996H29.6714V7.1053H20.4991C13.0956 7.1053 7.07517 13.12 7.07517 20.5164C7.07517 27.9128 13.0956 33.9275 20.4991 33.9275H28.6864V40.9959L28.6905 41Z',
  gBar: 'M35.7726 33.9193H28.6934V24.4114H19.1641V17.3389H35.7726V33.9193Z',
  i: 'M98.4291 0H94.7109V40.9508H98.4291V0Z',
  t: 'M118.455 40.9508H122.173V3.5957H135.999V0H104.629V3.5957H118.455V40.9508Z',
};

const TONES = {
  dark: { ink: '#000000', stop: '#114a9f', it: '#7a797c' },
  light: { ink: '#ffffff', stop: '#4a86f0', it: '#b9bcc4' },
} as const;

export function GsLogo({ tone = 'dark', height = 28, title = 'GS IT' }: { tone?: 'dark' | 'light'; height?: number; title?: string }) {
  const c = TONES[tone];
  return (
    <svg viewBox="0 0 136 41" height={height} role="img" aria-label={title} style={{ display: 'block', width: 'auto' }}>
      <path d={GS_IT_PATHS.g} fill={c.ink} />
      <path d={GS_IT_PATHS.gBar} fill={c.ink} />
      <path d={GS_IT_PATHS.s} fill={c.ink} />
      <path d={GS_IT_PATHS.stop} fill={c.stop} />
      <path d={GS_IT_PATHS.i} fill={c.it} />
      <path d={GS_IT_PATHS.t} fill={c.it} />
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
