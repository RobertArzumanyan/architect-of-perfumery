// End-to-end tests against a running stack: API on :4000 (migrated + `npm run seed:demo`) and the web app.
//   E2E_BASE_URL=http://localhost:5173 npx playwright test        (default base URL shown)
// Admin specs need an administrator: E2E_ADMIN_EMAIL / E2E_ADMIN_PASSWORD (skipped when unset).
import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: './e2e',
  timeout: 60_000,
  fullyParallel: false,
  workers: 1, // the specs share one database; keep them serial
  reporter: [['list']],
  use: { baseURL: process.env.E2E_BASE_URL || 'http://localhost:5173', trace: 'retain-on-failure' },
  projects: [
    { name: 'desktop', use: { ...devices['Desktop Chrome'], viewport: { width: 1440, height: 900 } } },
    { name: 'mobile', use: { ...devices['Pixel 7'], viewport: { width: 390, height: 844 } } },
  ],
});
