import type { APIRoute } from 'astro';
import { fetchPublishedGames, fetchCategories, fetchSiteSettings } from '../services/gameService';

export const GET: APIRoute = async ({ url }) => {
  const [games, categories, settings] = await Promise.all([
    fetchPublishedGames(),
    fetchCategories(),
    fetchSiteSettings(),
  ]);

  const origin = (settings.site_url || url.origin).replace(/\/+$/, '');
  const staticPages = ['/', '/about', '/contact', '/privacy-policy', '/terms', '/dmca'];

  const urls = [
    ...staticPages.map(
      (p) =>
        `<url><loc>${origin}${p}</loc><changefreq>${p === '/' ? 'daily' : 'monthly'}</changefreq><priority>${p === '/' ? '1.0' : '0.6'}</priority></url>`
    ),
    ...categories
      .filter((c) => Number(c.games_count || 0) > 0)
      .map(
        (c) =>
          `<url><loc>${origin}/category/${encodeURIComponent(c.slug)}</loc><changefreq>daily</changefreq><priority>0.8</priority></url>`
      ),
    ...games.map(
      (g) =>
        `<url><loc>${origin}/game/${encodeURIComponent(g.slug)}</loc><changefreq>weekly</changefreq><priority>0.8</priority></url>`
    ),
  ].join('');

  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls}
</urlset>`;

  return new Response(xml, {
    headers: { 'Content-Type': 'application/xml; charset=utf-8' },
  });
};
