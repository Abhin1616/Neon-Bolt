import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  server: {
    // local development: the API runs on :5000, but the browser only ever talks to :5173
    proxy: { '/api': 'http://localhost:5000' },
  },
})
