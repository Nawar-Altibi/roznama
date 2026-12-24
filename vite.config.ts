/// <reference types="vitest/config" />
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig({
  // Relative, so the build runs from any folder or host.
  base: './',
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['icon.svg', 'icon-180.png'],
      manifest: {
        name: 'روزنامة',
        short_name: 'روزنامة',
        description: 'أهدافك ومهامك وعاداتك ومواعيدك، ورقة ورقة',
        lang: 'ar',
        dir: 'rtl',
        theme_color: '#00343d',
        background_color: '#e7eff0',
        display: 'standalone',
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: { globPatterns: ['**/*.{js,css,html,svg,woff2}'], navigateFallbackDenylist: [/^\/__\//] },
    }),
  ],
  server: { watch: { ignored: ['**/android/**'] } },
  test: { environment: 'node' },
});
