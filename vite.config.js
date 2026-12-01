import { defineConfig } from 'vite';

export default defineConfig({
  base: './',
  publicDir: 'assets',
  build: { chunkSizeWarningLimit: 1600 },
  test: { include: ['tests/**/*.test.js'] },
});
