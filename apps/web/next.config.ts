import type { NextConfig } from 'next';

const config: NextConfig = {
  // Shared workspace packages ship TypeScript source
  transpilePackages: ['@helpdesk/api', '@helpdesk/ui'],
  // The floating dev badge covers the Admin item at the bottom of the rail
  devIndicators: false,
  // Fixed at build time so a production bundle without the demo sign-in leaves its code (and password) out
  env: {
    NEXT_PUBLIC_HELPDESK_DEMO_LOGIN: process.env.NEXT_PUBLIC_HELPDESK_DEMO_LOGIN ?? '',
    NEXT_PUBLIC_HELPDESK_DEMO_PASSWORD: process.env.NEXT_PUBLIC_HELPDESK_DEMO_PASSWORD ?? '',
    // The review guide (/guide) and its sign-in link; 'off' removes both
    NEXT_PUBLIC_HELPDESK_GUIDE: process.env.NEXT_PUBLIC_HELPDESK_GUIDE ?? '',
  },
  // Lets phones and other devices on the local network use the dev server (http://<mac-ip>:3000)
  allowedDevOrigins: ['192.168.*.*', '10.*.*.*', '172.16.*.*', '172.17.*.*', '*.local'],
  // Public client forms (onboarding, details update): the link token is in the URL, so it must never leak through referrers,
  // caches, search engines or framing
  async headers() {
    return [
      // The review guide lists demo accounts: keep it out of search engines and other sites' frames
      {
        source: '/guide',
        headers: [
          { key: 'X-Robots-Tag', value: 'noindex, nofollow' },
          { key: 'X-Frame-Options', value: 'DENY' },
        ],
      },
      ...['/onboard/:path*', '/update/:path*'].map((source) => ({
        source,
        headers: [
          { key: 'Referrer-Policy', value: 'no-referrer' },
          { key: 'X-Robots-Tag', value: 'noindex, nofollow' },
          { key: 'Cache-Control', value: 'no-store' },
          { key: 'X-Frame-Options', value: 'DENY' },
          { key: 'Content-Security-Policy', value: "frame-ancestors 'none'" },
        ],
      })),
    ];
  },
};

export default config;
