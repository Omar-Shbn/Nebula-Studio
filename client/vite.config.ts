import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// Defaults are for running `npm run dev` on your machine. Docker Compose sets
// these to point at the backend container and to poll for file changes.
const apiTarget = process.env.API_PROXY_TARGET ?? 'http://127.0.0.1:8000'
const usePolling = process.env.VITE_USE_POLLING === 'true'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    // Windows bind mounts don't send file-change events into Linux containers.
    watch: usePolling ? { usePolling: true, interval: 300 } : undefined,
    proxy: {
      // The browser calls /api/... on this dev server (same origin, so no CORS);
      // Vite forwards it to the FastAPI backend. Streams pass through as they arrive.
      '/api': apiTarget,
    },
  },
})
