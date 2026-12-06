/// <reference types="vitest/config" />
import { defineConfig } from 'vite'
import preact from '@preact/preset-vite'
import { VitePWA } from 'vite-plugin-pwa'
import pkg from './package.json'

const BASE = '/riddles/'

export default defineConfig({
  base: BASE,
  test: {
    environment: 'node',
    include: ['test/**/*.test.ts'],
    // Generator tests run batches of seeds and share the CPU with other test files.
    testTimeout: 30_000,
  },
  define: {
    __APP_VERSION__: JSON.stringify(pkg.version),
    __BUILD_TIME__: JSON.stringify(new Date().toISOString()),
  },
  plugins: [
    preact(),
    VitePWA({
      registerType: 'prompt',
      includeAssets: ['icon-192.png', 'icon-512.png', 'icon-maskable-512.png'],
      manifest: {
        name: 'Riddles',
        short_name: 'Riddles',
        description: 'Generated puzzles, solved like on paper.',
        start_url: BASE,
        scope: BASE,
        display: 'standalone',
        orientation: 'portrait',
        // The dark paper colour: the splash screen does not flash white.
        background_color: '#1f1c18',
        theme_color: '#1f1c18',
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
          {
            src: 'icon-maskable-512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'maskable',
          },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,png,svg,webmanifest,woff2,txt}'],
        navigateFallback: `${BASE}index.html`,
      },
    }),
  ],
})
