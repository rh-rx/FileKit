import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'

export default defineConfig({
  plugins: [vue()],
  // The lazily loaded development worker must not trigger a hot reload on
  // first import: a reload discards the user's in-memory file references.
  optimizeDeps: {
    include: [
      'mediabunny',
      '@mediabunny/aac-encoder',
      '@mediabunny/mp3-encoder',
      'gifenc',
      'tesseract.js',
    ],
  },
  base: './',
  build: {
    target: 'es2020',
    assetsInlineLimit: 100000,
    cssCodeSplit: false,
    chunkSizeWarningLimit: 1800,
  },
})
