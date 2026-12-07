export interface GameControl {
  keys: string;
  action: string;
}

export interface Game {
  id: number;
  title: string;
  slug: string;
  description?: string;
  developer?: string;
  release_date?: string;
  game_engine?: string;
  platforms?: string;
  orientation?: string;
  tags?: string;
  controls?: string;
  source_type?: string;
  source_url?: string;
  thumbnail?: string;
  game_path: string;
  status?: string;
  category_names?: string;
  category_slugs?: string;
  category_ids?: string;
  plays_count?: number;
  likes_count?: number;
  dislikes_count?: number;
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

export interface SiteSettings {
  site_name: string;
  tagline: string;
  site_url: string;
  contact_email?: string;
  meta_title: string;
  meta_description: string;
  ga_measurement_id: string;
  clarity_project_id?: string;
  adsense_client_id: string;
  adsense_slot_id: string;
  adsense_enabled: string;
  adsense_verification_meta?: string;
  custom_ads_txt?: string;
  show_category_bar: string;
  show_play_next: string;
  auto_healer_enabled: string;
}
