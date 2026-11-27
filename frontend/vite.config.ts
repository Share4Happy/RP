import { defineConfig } from 'vite'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'

// https://vite.dev/config/
export default defineConfig({
  plugins: [
    tailwindcss(),
    react(),
  ],
  server: {
    host: true,
    allowedHosts: ['dms.share4happy.com', 'dms.talab.io.vn', 'dms.s4h.edu.vn'],
    // HMR: Dùng wss:443 khi chạy sau nginx reverse proxy (nếu có VITE_HMR_WSS=true),
    // mặc định khi dev local sẽ tự động dùng ws://localhost:5173
    hmr: process.env.VITE_HMR_WSS === 'true' ? {
      clientPort: 443,
      protocol: 'wss',
    } : undefined,
    proxy: {
      '/s4h-auth': {
        target: 'https://api-auth.s4h.edu.vn',
        changeOrigin: true,
        secure: false,
        rewrite: (path) => path.replace(/^\/s4h-auth/, ''),
      },
      '/api': {
        target: 'http://localhost:8000',
        changeOrigin: true,
      },
    }
  },
  base: '/',
})