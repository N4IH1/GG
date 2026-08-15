import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

// This is a fully separate application from the FrameBoost customer app.
// It is meant to be built and deployed to its own domain (not a subdomain
// of the main site) with its own hosting, e.g. a hidden/unlisted
// admin-only domain, ideally also placed behind IP allowlisting or a VPN
// at the infrastructure level in production.
export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    port: 5174,
    proxy: {
      '/api': {
        target: 'http://localhost:8000',
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/api/, ''),
      },
    },
  },
})
