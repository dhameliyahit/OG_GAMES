import type { APIRoute } from 'astro';
import { fetchSiteSettings } from '../services/gameService';

export const GET: APIRoute = async ({ url }) => {
  const settings = await fetchSiteSettings();
  const baseUrl = (settings.site_url || url.origin).replace(/\/+$/, '');

  const content = `User-agent: *
Allow: /
Allow: /game/
Allow: /about
Allow: /contact
Allow: /privacy-policy
Allow: /terms
Allow: /dmca
Allow: /ads.txt
Disallow: /admin/
Disallow: /api/

Sitemap: ${baseUrl}/sitemap.xml
`;

  return new Response(content, {
    headers: { 'Content-Type': 'text/plain; charset=utf-8' },
  });
};
