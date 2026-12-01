import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'

export default defineConfig({
  plugins: [react()],
  test: {
    // Bound concurrent jsdom instances on shared Windows/WSL/Docker runners.
    maxWorkers: 4,
    environment: 'jsdom',
    setupFiles: ['./src/test/setup.ts'],
    coverage: {
      provider: 'v8',
      include: ['src/**/*.{ts,tsx}'],
      exclude: ['src/**/*.test.*', 'src/test/**', 'src/main.tsx'],
      reporter: ['text', 'html', 'json-summary'],
      thresholds: { lines: 85, statements: 80, functions: 75, branches: 80 },
    },
  },
})
