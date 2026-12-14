import { defineConfig, devices } from '@playwright/test';

/**
 * Testes de ponta a ponta contra o build de produção (com Service Worker).
 *
 * - "iphone-chromium": viewport, toque e user agent de iPhone emulados no Chromium.
 *   NÃO equivale ao Safari/WebKit real.
 * - "iphone-webkit": motor WebKit do Playwright (mais próximo do Safari). Só é
 *   incluído com PW_WEBKIT=1, pois exige `npx playwright install webkit`.
 */
const iphone = devices['iPhone 13'];
const projects = [
  { name: 'iphone-chromium', use: { ...iphone, browserName: 'chromium' as const, defaultBrowserType: 'chromium' as const } },
];
if (process.env.PW_WEBKIT === '1') projects.push({ name: 'iphone-webkit', use: { ...iphone } as never });

export default defineConfig({
  testDir: 'tests/e2e',
  timeout: 60_000,
  expect: { timeout: 10_000 },
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: [['list']],
  use: {
    baseURL: 'http://localhost:4173',
    locale: 'pt-BR',
    timezoneId: 'America/Sao_Paulo',
    serviceWorkers: 'allow',
    trace: 'off',
  },
  projects,
  webServer: {
    command: 'npm run build && npm run preview',
    url: 'http://localhost:4173',
    reuseExistingServer: !process.env.CI,
    timeout: 180_000,
  },
});
