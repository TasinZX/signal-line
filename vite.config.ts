import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'

export default defineConfig({
  base: './',
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      injectRegister: null, // registered in main.tsx (skipped inside the Android app)
      includeAssets: ['icon.svg', 'icons/*.png'],
      manifest: {
        id: './',
        name: 'Signal Line',
        short_name: 'Signal Line',
        description: 'Know where your train is, even with no internet.',
        start_url: './',
        scope: './',
        display: 'standalone',
        orientation: 'any',
        theme_color: '#0E0F0D',
        background_color: '#0E0F0D',
        lang: 'en',
        categories: ['travel', 'navigation'],
        icons: [
          { src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icons/maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        // everything, including the 3D view and both fonts, so the app works fully offline after install
        globPatterns: ['**/*.{js,css,html,svg,png,woff2}'],
        maximumFileSizeToCacheInBytes: 6 * 1024 * 1024,
        navigateFallback: 'index.html',
        // the sharing relay is live data: never cache it
        navigateFallbackDenylist: [/^\/api/],
      },
    }),
  ],
  build: {
    target: 'es2020',
    chunkSizeWarningLimit: 1600,
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes('vite/preload-helper')) return 'helpers'
          if (!id.includes('node_modules')) return undefined
          if (/node_modules\/(react|react-dom|scheduler|zustand|use-sync-external-store)\//.test(id)) return 'vendor'
          if (/node_modules\/three\//.test(id)) return 'three'
          if (/node_modules\/(@react-three|three-stdlib|camera-controls|troika|maath|its-fine|react-reconciler|suspend-react|@use-gesture|@monogrid|stats-gl|meshline)/.test(id)) return 'r3f'
          if (/node_modules\/jsqr/.test(id)) return 'jsqr'
          return undefined
        },
      },
    },
  },
  test: { environment: 'node', include: ['src/**/*.test.ts'] },
})
