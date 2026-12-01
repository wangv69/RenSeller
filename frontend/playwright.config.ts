import { defineConfig } from '@playwright/test'

export default defineConfig({
  testDir: './layout-tests',
  testMatch: '**/*.pw.ts',
  workers: 1,
  retries: 0,
  timeout: 20_000,
  outputDir: process.env.LAYOUT_ARTIFACTS ?? 'test-results',
  use: { baseURL: 'http://127.0.0.1:4179', browserName: 'chromium' },
  projects: [
    { name: 'desktop', use: { viewport: { width: 1280, height: 900 } } },
    { name: 'mobile', use: { viewport: { width: 390, height: 844 } } },
  ],
  webServer: {
    command: 'npm run test:layout:serve',
    url: 'http://127.0.0.1:4179/layout-tests/index.html',
    reuseExistingServer: false,
    timeout: 30_000,
  },
})
