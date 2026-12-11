import { defineConfig } from 'vite';
import { cpSync, existsSync } from 'node:fs';

// The video pack lives in public/utin_video (copied in as one folder). publicDir is assets/, so serve the
// pack at /utin_video in dev (Vite's static server handles byte ranges, which video seeking needs) and copy
// what the game plays into dist/ on build. hud_reference/ and the heavy title.png are not shipped.
function videoPack() {
  const SKIP = ['hud_reference', 'title.png', 'README.md'];
  return {
    name: 'utin-video-pack',
    configureServer(server) {
      server.middlewares.use((req, _res, next) => {
        if (req.url?.startsWith('/utin_video/')) req.url = `/public${req.url}`;
        next();
      });
    },
    closeBundle() {
      if (!existsSync('dist')) return;
      cpSync('public/utin_video', 'dist/utin_video', {
        recursive: true,
        filter: (src) => !SKIP.some((s) => src.endsWith(`/${s}`)),
      });
    },
  };
}

export default defineConfig({
  base: './',
  publicDir: 'assets',
  plugins: [videoPack()],
  build: { chunkSizeWarningLimit: 1600, rollupOptions: { input: { main: 'index.html', world: 'world.html' } } },
  test: { include: ['tests/**/*.test.js'] },
});
