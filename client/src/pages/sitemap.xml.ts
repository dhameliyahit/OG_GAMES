import type { APIRoute } from 'astro';
import { fetchPublishedGames } from '../services/gameService';

export const GET: APIRoute = async ({ url }) => {
  const games = await fetchPublishedGames();
  const origin = url.origin;

  const urls = [
    `<url><loc>${origin}/</loc><changefreq>daily</changefreq><priority>1.0</priority></url>`,
    ...games.map(
      (g) =>
        `<url><loc>${origin}/game/${g.slug}</loc><changefreq>weekly</changefreq><priority>0.8</priority></url>`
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
