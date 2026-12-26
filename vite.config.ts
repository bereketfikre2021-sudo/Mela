import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'

export default defineConfig({
  build: {
    sourcemap: false,
    // iOS 14 is the minimum supported target.
    // Without this, Vite 8 emits logical-assignment operators (??=, ||=, &&=)
    // which Safari < 14 cannot parse at all — instant blank white screen.
    target: ['es2020', 'safari14'],
  },
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      injectRegister: 'auto',
      includeAssets: [
        'Logo.svg',
        'og-image.jpg',
        'robots.txt',
        'sitemap.xml',
        'googlecec3914eb272e0dd.html',
        'BingSiteAuth.xml',
        'favicon/favicon.svg',
        'favicon/favicon.ico',
        'favicon/apple-touch-icon.png',
        'favicon/favicon-96x96.png',
        'favicon/web-app-manifest-192x192.png',
        'favicon/web-app-manifest-512x512.png',
        'fonts/Google_Sans/*.ttf',
      ],
      manifest: {
        name: 'MELA — Business Management',
        short_name: 'MELA',
        description: 'Simple business management for Ethiopian small businesses. Sales, inventory, expenses and insights — offline-ready, in English and Amharic.',
        theme_color: '#123D35',
        background_color: '#F7F7F2',
        display: 'standalone',
        display_override: ['standalone', 'minimal-ui'],
        orientation: 'portrait',
        start_url: '/',
        scope: '/',
        lang: 'en',
        categories: ['business', 'finance', 'productivity'],
        icons: [
          {
            src: 'favicon/web-app-manifest-192x192.png',
            sizes: '192x192',
            type: 'image/png',
            purpose: 'any',
          },
          {
            src: 'favicon/web-app-manifest-512x512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'any',
          },
          {
            src: 'favicon/web-app-manifest-512x512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'maskable',
          },
        ],
        screenshots: [
          {
            src: 'og-image.jpg',
            sizes: '1200x630',
            type: 'image/jpeg',
            form_factor: 'wide',
            label: 'MELA dashboard',
          },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,ico,png,svg,jpg}'],
        globIgnores: ['**/fonts/**', '**/workbox-*.js'],
        maximumFileSizeToCacheInBytes: 4 * 1024 * 1024, // 4 MB
        navigateFallback: '/index.html',
        navigateFallbackDenylist: [
          /^\/assets\//,         // never serve HTML as a JS/CSS chunk
          /^\/auth\/v1\//,
          /^\/rest\/v1\//,
          /^\/admin\//,
          /\.webmanifest$/,
          /\/sw\.js$/,
          /\/workbox-.*\.js$/,
        ],
        skipWaiting: true,            // new worker activates immediately on deploy
        clientsClaim: true,           // new worker takes control of all open tabs
        cleanupOutdatedCaches: true,  // delete precaches from previous deploys so a stale index.html
                                       // can never reference deleted hashed assets
        runtimeCaching: [
          {
            urlPattern: /\/fonts\/Google_Sans\/.*\.ttf$/,
            handler: 'CacheFirst',
            options: {
              cacheName: 'google-sans-fonts',
              expiration: { maxEntries: 10, maxAgeSeconds: 60 * 60 * 24 * 365 },
            },
          },
          {
            urlPattern: /\/favicon\/.*/,
            handler: 'CacheFirst',
            options: {
              cacheName: 'favicons',
              expiration: { maxEntries: 20, maxAgeSeconds: 60 * 60 * 24 * 30 },
            },
          },
        ],
      },
    }),
  ],
})
