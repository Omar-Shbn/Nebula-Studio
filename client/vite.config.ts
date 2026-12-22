import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    proxy: {
      // The browser calls /api/... on this dev server (same origin, so no CORS);
      // Vite forwards it to the FastAPI backend. Streams pass through as they arrive.
      '/api': 'http://127.0.0.1:8000',
    },
  },
})
