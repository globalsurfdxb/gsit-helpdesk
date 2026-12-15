import type { MetadataRoute } from 'next';

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'GSIT Helpdesk',
    short_name: 'Helpdesk',
    description: 'GSIT Helpdesk: the IT remote support workspace for agents',
    start_url: '/tickets',
    display: 'standalone',
    background_color: '#f4f6fb',
    theme_color: '#131c3a',
    icons: [
      // The GS IT icon from gs-it.ae
      { src: '/icons/icon-192.png', type: 'image/png', sizes: '192x192' },
      { src: '/icons/icon-512.png', type: 'image/png', sizes: '512x512' },
    ],
  };
}
