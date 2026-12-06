import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { VitePWA } from 'vite-plugin-pwa';
import { fileURLToPath } from 'node:url';

export default defineConfig({
  resolve: {
    alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
  },
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      strategies: 'injectManifest',
      srcDir: 'src',
      filename: 'sw.ts',
      // Prompt mode: the page decides when to apply an update (see src/app/pwa.ts).
      registerType: 'prompt',
      // The app registers the service worker itself (workbox-window); no inline script (CSP).
      injectRegister: false,
      manifestFilename: 'manifest.webmanifest',
      manifest: {
        name: 'Castiron',
        short_name: 'Castiron',
        description: 'Private, offline-first strength training and nutrition tracking.',
        display: 'standalone',
        start_url: '/',
        scope: '/',
        background_color: '#16191d',
        theme_color: '#16191d',
        icons: [
          { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
          { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
          {
            src: '/icons/icon-maskable-512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'maskable',
          },
        ],
      },
      injectManifest: {
        // The precache holds the app shell. Generated data bundles under /data are cached by the
        // data layer (ADR-0006), not precached here. `_headers` has no extension and is never matched.
        globPatterns: ['**/*.{js,css,html,svg,png,webmanifest,woff2,wasm}'],
        globIgnores: ['data/**'],
      },
    }),
  ],
  server: {
    port: 5173,
    strictPort: true,
    proxy: { '/api': 'http://localhost:8787' },
  },
  build: {
    // Safari 18.4+ and current evergreen browsers (ADR-0001).
    target: ['safari18.4', 'chrome130', 'firefox130', 'edge130'],
    sourcemap: false,
  },
});
