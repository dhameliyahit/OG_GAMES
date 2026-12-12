// @ts-check
import { defineConfig } from 'astro/config';
import tailwindcss from '@tailwindcss/vite';
import icon from 'astro-icon';
import node from '@astrojs/node';

// https://astro.build/config
export default defineConfig({
  site: 'https://oggamz.com',
  output: 'server',
  adapter: node({
    mode: 'middleware',
  }),
  build: {
    inlineStylesheets: 'always',
  },
  integrations: [icon()],
  vite: {
    plugins: [tailwindcss()],
  },
});
