import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// Everything runs in the page; there is no backend. A shared link carries the
// scenario in the URL fragment.
export default defineConfig({
  plugins: [react()],
  server: { port: 5290, watch: { ignored: ['!**/core/src/**'] }, fs: { allow: ['..'] } },
  // Fonts must come from the site itself: the CSP allows font-src 'self' only, not data: URIs.
  build: { outDir: 'dist', emptyOutDir: true, sourcemap: false, assetsInlineLimit: 0 },
  test: { environment: 'node', include: ['test/**/*.test.ts'] },
})
