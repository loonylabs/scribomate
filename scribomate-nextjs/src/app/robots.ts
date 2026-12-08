/**
 * robots.txt configuration for SEO.
 * Allows public pages, disallows private/authenticated areas.
 *
 * @since Story sc03: SEO + Landing Integration
 */

import type { MetadataRoute } from 'next';

export default function robots(): MetadataRoute.Robots {
  const baseUrl = 'https://scribomate.ai';

  return {
    rules: [
      {
        userAgent: '*',
        allow: '/',
        disallow: [
          '/api/',
          '/admin/',
          '/settings/',
          '/book-creator/',
          '/section-creator/',
          '/whiteboard/',
          '/payment-success/',
          '/dashboard/',
          '/export-studio/',
        ],
      },
    ],
    sitemap: `${baseUrl}/sitemap.xml`,
  };
}
