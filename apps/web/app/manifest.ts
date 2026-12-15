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
      { src: '/icon.svg', type: 'image/svg+xml', sizes: 'any' },
      { src: '/apple-icon', type: 'image/png', sizes: '180x180' },
    ],
  };
}
