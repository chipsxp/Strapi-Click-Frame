// @ts-check
import { defineConfig } from 'astro/config';
import react from '@astrojs/react';
import node from '@astrojs/node';

// https://astro.build/config
export default defineConfig({
  site: 'https://chipncheddar.com',
  output: 'server',
  build: {
    inlineStylesheets: 'always',
  },
  security: {
    allowedDomains: [
      { hostname: 'chipncheddar.com', protocol: 'https' },
      { hostname: 'www.chipncheddar.com', protocol: 'https' },
      { hostname: '**.up.railway.app', protocol: 'https' },
      { hostname: 'localhost' },
      { hostname: '127.0.0.1' },
    ],
  },
  adapter: node({
    mode: 'standalone',
  }),
  integrations: [react()],
});
