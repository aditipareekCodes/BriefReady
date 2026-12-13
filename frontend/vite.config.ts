import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

// https://vite.dev/config/
// BRIEFREADY_API_PROXY lets the dev server point at a backend on another port (default 127.0.0.1:8000).
const apiProxyTarget = process.env.BRIEFREADY_API_PROXY || 'http://127.0.0.1:8000';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    proxy: {
      '/api': {
        target: apiProxyTarget,
        changeOrigin: true,
      },
    },
  },
});
