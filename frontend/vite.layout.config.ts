import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// A separate fixture entrypoint never loads the project's real Supabase settings.
export default defineConfig({
  plugins: [react()],
  envDir: fileURLToPath(new URL('./layout-tests', import.meta.url)),
  resolve: {
    alias: [
      {
        find: /^(?:\.\.\/|\.\/)+lib\/supabase$/,
        replacement: fileURLToPath(new URL('./layout-tests/fixtureClient.ts', import.meta.url)),
      },
    ],
  },
  server: { host: '127.0.0.1', port: 4179, strictPort: true },
})
