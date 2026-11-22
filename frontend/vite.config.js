import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    proxy: { '/api': 'http://localhost:4000', '/uploads': 'http://localhost:4000' },
  },
  build: { sourcemap: true, chunkSizeWarningLimit: 700, assetsInlineLimit: 0 }, // every image keeps a URL → stable editor asset ids
  css: { modules: { localsConvention: 'camelCaseOnly' } },
});
