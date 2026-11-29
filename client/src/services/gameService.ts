import type { Game, Category } from './types';

const isDev = typeof window !== 'undefined' && window.location.port === '4321';
const API_BASE = isDev ? 'http://localhost:7000/api' : (process.env.INTERNAL_API_URL || 'http://localhost:7000/api');

/**
 * Helper to build safe absolute asset URLs for thumbnails and games
 */
export const getAssetUrl = (relativePath?: string): string => {
  if (!relativePath) return '';
  if (relativePath.startsWith('http://') || relativePath.startsWith('https://')) {
    return relativePath;
  }
  const cleanPath = relativePath.startsWith('/') ? relativePath : `/${relativePath}`;
  if (typeof window !== 'undefined' && window.location.port !== '4321') {
    return cleanPath;
  }
  return `http://localhost:7000${cleanPath}`;
};

/**
 * Fetch all published games from the Fastify server
 */
export const fetchPublishedGames = async (categorySlug?: string): Promise<Game[]> => {
  try {
    const res = await fetch(`${API_BASE}/games?status=published`, {
      signal: AbortSignal.timeout(3000),
    });
    if (!res.ok) return [];
    const data = await res.json();
    let games: Game[] = data.games || [];

    if (categorySlug && categorySlug !== 'all') {
      games = games.filter((g) =>
        g.category_names?.toLowerCase().includes(categorySlug.toLowerCase())
      );
    }
    return games;
  } catch (err) {
    console.warn('[gameService] Backend unreachable or no published games:', (err as Error).message);
    return [];
  }
};

/**
 * Fetch featured game or fallback to first published game
 */
export const fetchFeaturedGame = async (): Promise<Game | null> => {
  const games = await fetchPublishedGames();
  if (games.length === 0) return null;
  const featured = games.find((g) => g.is_featured === 1);
  return featured || games[0];
};

/**
 * Fetch single game by its unique slug
 */
export const fetchGameBySlug = async (slug: string): Promise<Game | null> => {
  try {
    const res = await fetch(`${API_BASE}/games/${slug}`, {
      signal: AbortSignal.timeout(3000),
    });
    if (!res.ok) return null;
    const data = await res.json();
    return data.game || null;
  } catch (err) {
    console.warn(`[gameService] Failed to fetch game "${slug}":`, (err as Error).message);
    return null;
  }
};

/**
 * Fetch related games excluding current game
 */
export const fetchRelatedGames = async (currentSlug: string, limit: number = 6): Promise<Game[]> => {
  const games = await fetchPublishedGames();
  return games.filter((g) => g.slug !== currentSlug).slice(0, limit);
};

/**
 * Fetch categories with game counts
 */
export const fetchCategories = async (): Promise<Category[]> => {
  try {
    const res = await fetch(`${API_BASE}/categories`, {
      signal: AbortSignal.timeout(3000),
    });
    if (!res.ok) return [];
    const data = await res.json();
    return data.categories || [];
  } catch (err) {
    console.warn('[gameService] Failed to fetch categories:', (err as Error).message);
    return [];
  }
};
