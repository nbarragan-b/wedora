import { defineConfig } from '@playwright/test';

// Tests de punta a punta contra el build web (npm run build:e2e) con Supabase simulado (e2e/support/backend.ts).
export default defineConfig({
  testDir: './e2e',
  outputDir: './test-results',
  timeout: 60_000,
  expect: { timeout: 10_000 },
  fullyParallel: true,
  workers: 2,
  reporter: [['list']],
  use: {
    baseURL: 'http://localhost:4173',
    // El Chrome instalado en la compu: no hace falta descargar navegadores. En CI: `npx playwright install chrome`.
    channel: 'chrome',
    viewport: { width: 390, height: 844 },
    locale: 'es-UY',
    timezoneId: 'America/Montevideo',
    trace: 'retain-on-failure',
  },
  webServer: {
    command: 'node e2e/support/server.mjs',
    url: 'http://localhost:4173',
    reuseExistingServer: !process.env.CI,
  },
});
