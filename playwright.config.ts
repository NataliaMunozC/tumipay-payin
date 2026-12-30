import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: './e2e',
  outputDir: './test-results/artifacts',
  // The tests share one database and one simulator.
  workers: 1,
  reporter: [
    ['list'],
    // Read by the `healer` agent.
    ['json', { outputFile: 'test-results/e2e-results.json' }],
  ],
  use: {
    baseURL: 'http://localhost:4200',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [
    { name: 'desktop', use: { ...devices['Desktop Chrome'] } },
    {
      name: 'mobile-320',
      use: { ...devices['Desktop Chrome'], viewport: { width: 320, height: 640 } },
    },
  ],
  webServer: {
    command: 'npm run dev',
    // Without a session it answers 401, which proves that the proxy and the BFF are both ready.
    url: 'http://localhost:4200/api/session',
    reuseExistingServer: true,
    // The first Maven build downloads its dependencies.
    timeout: 5 * 60 * 1000,
  },
});
