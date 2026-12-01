import react from '@vitejs/plugin-react'
import { defineConfig, loadEnv } from 'vite'

// https://vite.dev/config/
export default defineConfig(({ mode }) => {
  const { DEV_API_PROXY_TARGET } = loadEnv(mode, process.cwd(), 'DEV_API_PROXY_TARGET')
  return {
    plugins: [react()],
    server: {
      proxy: {
        '/api/': {
          target: DEV_API_PROXY_TARGET?.trim() || 'http://127.0.0.1:8000',
          rewrite: (path) => path.replace(/^\/api/, ''),
        },
      },
    },
  }
})
