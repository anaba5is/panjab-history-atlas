import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: './tests',
  outputDir: '.playwright/results',
  ...(process.env.CI ? { timeout: 60_000, expect: { timeout: 15_000 } } : {}),
  use: {
    baseURL: 'http://127.0.0.1:8042',
    browserName: 'chromium',
    channel: process.env.ATLAS_CHROMIUM_CHANNEL || undefined,
    launchOptions: { args: ['--enable-unsafe-swiftshader'] },
    contextOptions: { reducedMotion: 'reduce' },
  },
  webServer: {
    command: 'python3 tests/serve.py',
    url: 'http://127.0.0.1:8042/',
  },
  projects: [
    { name: 'desktop', use: { viewport: { width: 1440, height: 900 } } },
    { name: 'tablet', use: { viewport: { width: 1024, height: 768 } } },
    { name: 'phone', use: { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true } },
    { name: 'phone-landscape', use: { viewport: { width: 844, height: 390 }, isMobile: true, hasTouch: true } },
  ],
});
