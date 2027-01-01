import { defineConfig, devices } from '@playwright/test'

export default defineConfig({
  testDir: 'a11y',
  testMatch: '*.pw.ts',
  fullyParallel: true,
  // Chrome sometimes hangs while opening more windows than this at once.
  workers: 3,
  // A hiccup on GitHub's side shouldn't block the daily data refresh.
  retries: process.env.CI ? 1 : 0,
  forbidOnly: !!process.env.CI,
  reporter: 'list',
  // Uses the Chrome that's already installed, on your machine and on GitHub's runners.
  use: { baseURL: 'http://localhost:4173', channel: 'chrome' },
  projects: [
    { name: 'desktop', use: { viewport: { width: 1280, height: 900 } } },
    { name: 'phone', use: { ...devices['Pixel 7'], channel: 'chrome' } },
    { name: 'desktop night', use: { viewport: { width: 1280, height: 900 }, colorScheme: 'dark' } },
    { name: 'phone night', use: { ...devices['Pixel 7'], channel: 'chrome', colorScheme: 'dark' } },
  ],
  webServer: { command: 'pnpm preview --port 4173 --strictPort', url: 'http://localhost:4173', reuseExistingServer: false },
})
