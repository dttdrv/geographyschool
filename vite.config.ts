import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  // maplibre-gl 6 is ES2022, and its worker is an ES module
  build: { target: 'es2022' },
  worker: { format: 'es' },
})
