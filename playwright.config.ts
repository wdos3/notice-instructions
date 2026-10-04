import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: './tests/e2e',
  fullyParallel: false,
  workers: 1,
  reporter: 'list',
  use: { baseURL: 'http://127.0.0.1:3019', trace: 'retain-on-failure' },
  projects: [
    { name: 'desktop', use: { ...devices['Desktop Chrome'] } },
    {
      name: 'mobile',
      use: { ...devices['iPhone 13'], defaultBrowserType: 'chromium' },
    },
  ],
  webServer: {
    command: 'npm run start',
    url: 'http://127.0.0.1:3019/api/config',
    env: {
      PORT: '3019',
      NODE_ENV: 'production',
      OPENAI_API_KEY: '',
      OPENAI_MODEL: '',
      DEBUG_PANEL_ENABLED: 'false',
      MODEL_COMPARISON_ENABLED: 'false',
    },
    reuseExistingServer: false,
    timeout: 30000,
  },
});
