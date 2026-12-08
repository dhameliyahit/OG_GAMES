import type { Game, Category, SiteSettings } from './types';

const BACKEND_ORIGIN = import.meta.env.DEV ? 'http://localhost:7000' : '';
const SSR_PORT = (typeof process !== 'undefined' && process.env?.PORT) || '7000';
const API_BASE = import.meta.env.SSR
  ? `http://127.0.0.1:${SSR_PORT}/api`
  : `${BACKEND_ORIGIN}/api`;

const DEFAULT_SETTINGS: SiteSettings = {
  site_name: 'OG Gamz',
  tagline: 'Play Free Online Browser Games',
  site_url: 'https://oggamz.com',
  contact_email: 'support@oggamz.com',
  meta_title: 'OG Gamz - Free Online Games, Car Games, Bus Games & OG Games',
  meta_description: 'Play free online games, online car games, bus games, and OG games instantly at OG Gamz (oggamz.com). No downloads required.',
  ga_measurement_id: '',
  clarity_project_id: '',
  adsense_client_id: '',
  adsense_slot_id: '',
  adsense_enabled: 'false',
  adsense_verification_meta: 'true',
  custom_ads_txt: '',
  show_category_bar: 'true',
  show_play_next: 'true',
  auto_healer_enabled: 'true',
};

/**
 * Build safe asset URL for thumbnails & games.
 */
export const getAssetUrl = (relativePath?: string): string => {
  if (!relativePath) return '';
  if (relativePath.startsWith('http://') || relativePath.startsWith('https://')) {
    return relativePath;
  }
  const cleanPath = relativePath.startsWith('/') ? relativePath : `/${relativePath}`;
  return `${BACKEND_ORIGIN}${cleanPath}`;
};

/**
 * Fetch ultra-fast (<1ms RAM cached) site settings & analytics config
 */
export const fetchSiteSettings = async (): Promise<SiteSettings> => {
  try {
    const res = await fetch(`${API_BASE}/settings`, {
      signal: AbortSignal.timeout(2000),
    });
    if (!res.ok) return DEFAULT_SETTINGS;
    const data = await res.json();
    return { ...DEFAULT_SETTINGS, ...(data.settings || {}) };
  } catch {
    return DEFAULT_SETTINGS;
  }
};

export interface FetchGamesOptions {
  category?: string;
  q?: string;
  sort?: string;
}

/**
 * Fetch published games from the Fastify server with optional filters
 */
export const fetchPublishedGames = async (options: FetchGamesOptions | string = {}): Promise<Game[]> => {
  try {
    const opts: FetchGamesOptions =
      typeof options === 'string' ? { category: options } : options;

    const params = new URLSearchParams({ status: 'published' });
    if (opts.category && opts.category !== 'all') params.set('category', opts.category);
    if (opts.q && opts.q.trim()) params.set('q', opts.q.trim());
    if (opts.sort) params.set('sort', opts.sort);

    const res = await fetch(`${API_BASE}/games?${params.toString()}`, {
      signal: AbortSignal.timeout(4000),
    });
    if (!res.ok) return [];
    const data = await res.json();
    return data.games || [];
  } catch (err) {
    console.warn('[gameService] Backend unreachable or no published games:', (err as Error).message);
    return [];
  }
};

/**
 * Fetch single game by its unique slug
 */
export const fetchGameBySlug = async (slug: string): Promise<Game | null> => {
  try {
    const res = await fetch(`${API_BASE}/games/${encodeURIComponent(slug)}`, {
      signal: AbortSignal.timeout(4000),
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
export const fetchRelatedGames = async (currentSlug: string, limit: number = 20): Promise<Game[]> => {
  const games = await fetchPublishedGames();
  return games.filter((g) => g.slug !== currentSlug).slice(0, limit);
};

/**
 * Fetch categories with game counts
 */
export const fetchCategories = async (): Promise<Category[]> => {
  try {
    const res = await fetch(`${API_BASE}/categories`, {
      signal: AbortSignal.timeout(4000),
    });
    if (!res.ok) return [];
    const data = await res.json();
    return data.categories || [];
  } catch (err) {
    console.warn('[gameService] Failed to fetch categories:', (err as Error).message);
    return [];
  }
};
