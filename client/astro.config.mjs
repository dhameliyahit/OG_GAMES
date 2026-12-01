// @ts-check
import { defineConfig } from 'astro/config';
import tailwindcss from '@tailwindcss/vite';
import icon from 'astro-icon';
import node from '@astrojs/node';

// https://astro.build/config
export default defineConfig({
  site: 'https://oggames.duckdns.org',
  output: 'server',
  adapter: node({
    mode: 'middleware',
  }),
  integrations: [icon()],
  vite: {
    plugins: [tailwindcss()],
  },
});
