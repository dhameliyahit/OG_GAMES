import type { APIRoute } from 'astro';
import { fetchSiteSettings } from '../services/gameService';

export const GET: APIRoute = async ({ url }) => {
  const settings = await fetchSiteSettings();
  const baseUrl = settings.site_url?.replace(/\/+$/, '') || url.origin;

  const content = `User-agent: *
Allow: /
Allow: /game/
Disallow: /admin/
Disallow: /api/

Sitemap: ${baseUrl}/sitemap.xml
`;

  return new Response(content, {
    headers: { 'Content-Type': 'text/plain; charset=utf-8' },
  });
};
