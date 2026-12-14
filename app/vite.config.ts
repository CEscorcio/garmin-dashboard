import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import { createReadStream, existsSync } from 'node:fs';
import { resolve } from 'node:path';

// The CSV files live in ../data (the daily GitHub Action writes them there) and are
// fetched at runtime, so they are never bundled. In dev, serve them from that folder.
const DATA_DIR = resolve(__dirname, '../data');
function serveData(): Plugin {
  return {
    name: 'serve-data',
    configureServer(server) {
      server.middlewares.use('/data', (req, res, next) => {
        const file = resolve(DATA_DIR, '.' + decodeURIComponent((req.url || '').split('?')[0]));
        if (!file.startsWith(DATA_DIR) || !existsSync(file)) return next();
        res.setHeader('Content-Type', file.endsWith('.json') ? 'application/json' : 'text/csv; charset=utf-8');
        createReadStream(file).pipe(res);
      });
    },
  };
}

// Builds into app/dist; scripts/publish.mjs then copies it to the repository root,
// which GitHub Pages serves, next to data/.
export default defineConfig({
  base: './',
  plugins: [react(), serveData()],
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    chunkSizeWarningLimit: 900,
    rollupOptions: { output: { manualChunks: { vendor: ['react', 'react-dom', 'recharts'] } } },
  },
});
