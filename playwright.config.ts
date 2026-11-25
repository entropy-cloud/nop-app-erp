import { defineConfig, devices } from '@playwright/test';
import * as path from 'path';
import * as fs from 'fs';

const port = parseInt(process.env.PLAYWRIGHT_PORT || '8011', 10);
const baseUrl = `http://127.0.0.1:${port}`;
const repoRoot = path.resolve(__dirname);

const skipWebServer = !!process.env.SKIP_WEBSERVER || !!process.env.BASE_URL;
const effectiveBaseUrl = process.env.BASE_URL || baseUrl;

const useChromeChannel = !fs.existsSync(
  path.join(process.env.HOME || '', 'Library/Caches/ms-playwright/chromium_headless_shell-1228')
);

const webServerConfig = skipWebServer ? undefined : {
  command: `bash scripts/start-e2e-server.sh start`,
  url: effectiveBaseUrl,
  reuseExistingServer: true,
  timeout: 120_000,
  cwd: repoRoot,
};

const authFile = path.join(repoRoot, '_tmp/e2e-auth-state.json');

export default defineConfig({
  testDir: './tests/e2e',
  // E2E 门禁范围：_exploration/ 下为一次性截图采集/可行性探针，runbook 明确其
  // AMIS 时代基线为预存红灯、不属于 4 个官方像素套件的通过集。
  testIgnore: ['**/_exploration/**'],
  globalSetup: './tests/e2e/global-setup.ts',
  timeout: 45_000,
  fullyParallel: false,
  forbidOnly: !!process.env.CI,
  workers: 1,
  retries: 0,
  reporter: 'list',
  expect: {
    // Pixel-snapshot layer defaults (plan 2026-07-17-2010-2 Phase 1).
    // Phase 1 measured 0 cross-run diff with maxDiffPixels: 0 on macOS +
    // Chrome; 1% ratio is a generous CI-environment drift absorber and is
    // still far tighter than any real layout regression. Individual
    // assertions can override via assertSnapshot options.
    toHaveScreenshot: {
      maxDiffPixelRatio: 0.01,
    },
  },
  use: {
    baseURL: effectiveBaseUrl,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    actionTimeout: 15_000,
    navigationTimeout: 30_000,
    ...(useChromeChannel ? { channel: 'chrome' } : {}),
  },
  projects: [
    {
      name: 'chromium',
      use: {
        ...devices['Desktop Chrome'],
        ...(useChromeChannel ? { channel: 'chrome' } : {}),
      },
    },
  ],
  ...(webServerConfig ? { webServer: webServerConfig } : {}),
});
