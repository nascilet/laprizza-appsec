import { defineConfig, devices } from '@playwright/test';

/**
 * E2E tests run the real SPA against the real back end, but the back end uses
 * a disposable local MongoDB (e2e/scripts/e2e-db.sh), never the database in
 * backend/.env. The bootstrap accounts are created there on first start, from
 * the BOOTSTRAP_* values in backend/.env.
 *
 * Stop any development back end (npm run dev) before running the tests:
 * port 3000 must be free so Playwright starts its own, pointed at the E2E database.
 */
const E2E_MONGODB_URI =
  process.env.E2E_MONGODB_URI ??
  `mongodb://127.0.0.1:${process.env.E2E_MONGO_PORT ?? '27018'}/laprizza-e2e?directConnection=true`;

const FRONTEND_URL = 'http://127.0.0.1:4200';

export default defineConfig({
  testDir: './e2e',

  // Evita que vários testes alterem os mesmos dados em simultâneo.
  fullyParallel: false,
  workers: 1,

  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,

  reporter: 'html',

  use: {
    baseURL: FRONTEND_URL,
    locale: 'en-GB',
    trace: 'on-first-retry',
    screenshot: 'only-on-failure',
  },

  projects: [
    // Logs in once per bootstrap role and saves the sessions.
    { name: 'setup', testMatch: /auth\.setup\.ts/ },
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'] },
      dependencies: ['setup'],
    },
  ],

  webServer: [
    {
      command: 'node src/server.js',
      cwd: '../backend',
      url: 'http://127.0.0.1:3000/api/health',
      // Never reuse a back end that is already running: it may be the
      // development server connected to the shared database (backend/.env),
      // and the tests would write their data there. If port 3000 is busy,
      // Playwright stops with an error; stop the other back end first.
      reuseExistingServer: false,
      timeout: 120_000,
      env: {
        MONGODB_URI: E2E_MONGODB_URI,
        PORT: '3000',
        FRONTEND_URL,
      },
    },
    {
      // Arranca automaticamente o servidor Angular. Reusing a running one is
      // safe: it only proxies /api to port 3000, which is always the E2E back end.
      command: 'npm run start -- --host 127.0.0.1',
      url: FRONTEND_URL,
      reuseExistingServer: !process.env.CI,
      timeout: 120_000,
    },
  ],
});
