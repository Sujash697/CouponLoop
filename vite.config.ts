import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';

// https://vite.dev/config/
export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: [
        'couponloop-logo.svg',
        'favicon.svg',
        'favicon-32.png',
        'apple-touch-icon.png',
        'pwa-192.png',
        'pwa-512.png',
        'pwa-maskable-512.png',
      ],
      manifest: {
        name: 'CouponLoop',
        short_name: 'CouponLoop',
        description: 'Pass on a coupon. Pick one up.',
        theme_color: '#c93a2b',
        background_color: '#fbf6ee',
        display: 'standalone',
        scope: '/',
        start_url: '/',
        icons: [
          {
            src: 'pwa-192.png',
            sizes: '192x192',
            type: 'image/png',
          },
          {
            src: 'pwa-512.png',
            sizes: '512x512',
            type: 'image/png',
          },
          {
            src: 'pwa-maskable-512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'maskable',
          },
        ],
      },
      workbox: {
        // Activate new deployments immediately and drop old precached bundles.
        skipWaiting: true,
        clientsClaim: true,
        cleanupOutdatedCaches: true,
        // Never cache API calls or storage (coupon codes/screenshots are private).
        navigateFallback: '/index.html',
        // Never intercept static files (sitemap.xml, robots.txt, Google verification HTML, assets, etc.).
        navigateFallbackDenylist: [
          /^\/assets\//,
          /^\/sitemap\.xml$/,
          /^\/robots\.txt$/,
          /^\/google[a-z0-9]+\.html$/,
          /\/[^/?]+\.[^/]+$/,
        ],
        runtimeCaching: [],
      },
    }),
  ],
});
