export interface Game {
  id: number;
  title: string;
  slug: string;
  description?: string;
  thumbnail?: string;
  game_path: string;
  status?: string;
  category_names?: string;
  category_ids?: string;
  plays_count?: number;
  is_featured?: number;
  created_at?: string;
  updated_at?: string;
}

export interface Category {
  id: number;
  name: string;
  slug: string;
  icon?: string;
  description?: string;
  games_count?: number;
}
