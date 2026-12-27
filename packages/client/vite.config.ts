import react from '@vitejs/plugin-react';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';

const here = dirname(fileURLToPath(import.meta.url));

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      '@zb/engine': resolve(here, '../engine/src/index.ts'),
    },
  },
  server: {
    host: '127.0.0.1',
    port: 5175,
    proxy: {
      '/api': 'http://127.0.0.1:3015',
      '/games': 'http://127.0.0.1:3015',
      '/platform': 'http://127.0.0.1:3015',
      '/health': 'http://127.0.0.1:3015',
      '/ws': {
        target: 'ws://127.0.0.1:3015',
        ws: true,
      },
    },
  },
});
