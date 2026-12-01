import { defineConfig } from 'vite';

// base: './' is load-bearing — the bundle must run unmodified under /g/acornworks/
// on the site as well as at the root in dev (design doc §12).
export default defineConfig({
  base: './',
  server: {
    port: 5177,
    host: true,
  },
  build: {
    target: 'es2020',
    // Phaser is ~1.3 MiB minified; the 5 MiB budget is the real gate, not this warning.
    chunkSizeWarningLimit: 2500,
  },
});