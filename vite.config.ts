import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// Dev server only: VITE_PROXY_TARGET points the UI at another backend (e.g. the demo instance).
const backend = process.env.VITE_PROXY_TARGET || 'http://localhost:3000';

export default defineConfig({
  plugins: [react()],
  server: {
    port: Number(process.env.VITE_PORT || 5173),
    proxy: {
      // Matches the baseURL: '/api' in your apiClient.ts
      '/api': {
        target: backend,
        changeOrigin: true,
        secure: false,
        // Optional: Remove /api prefix before it hits your backend
        // rewrite: (path) => path.replace(/^\/api/, ''),
      },
      // Realtime channel (src/shared/realtime/wsClient.ts connects to /ws).
      // The backend authenticates the upgrade itself (src/main.ts).
      '/ws': {
        target: backend.replace(/^http/, 'ws'),
        ws: true,
        changeOrigin: true,
      },
    },
  },
  test: {
    environment: 'jsdom',
    setupFiles: './vitest.setup.ts',
    globals: true,
  },
});