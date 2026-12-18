import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  // Relative base: the built files work from any folder, including VS Code Live Server.
  base: './',
  plugins: [react()],
  server: { host: '127.0.0.1', port: 5183, headers: { 'X-Frame-Options': 'DENY', 'X-Content-Type-Options': 'nosniff' } },
  preview: { host: '127.0.0.1', port: 5183, headers: { 'X-Frame-Options': 'DENY', 'X-Content-Type-Options': 'nosniff' } },
})
