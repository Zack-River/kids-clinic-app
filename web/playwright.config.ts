import { defineConfig, devices } from '@playwright/test';

/** The second run, after the test clinic has grown into a hospital. */
const isHospital = Boolean(process.env.HOSPITAL);

export default defineConfig({
  testDir: isHospital ? './e2e/hospital' : './e2e',
  testIgnore: isHospital ? undefined : 'hospital/**',
  globalSetup: './e2e/setup.ts',
  // What a failed test saw stays here, outside git, until the next run.
  outputDir: isHospital ? 'shots/failed-hospital' : 'shots/failed-clinic',
  // The story moves one clinic through one day, so its file runs in order. The others only read.
  // Two at a time: three fill a computer with 4 GB. The hospital's pages are larger, so one.
  workers: isHospital ? 1 : 2,
  timeout: 60_000,
  expect: { timeout: 10_000 },
  reporter: [['line'], ['json', { outputFile: isHospital ? 'results-hospital.json' : 'results.json' }]],
  use: {
    baseURL: process.env.SCREENS_URL ?? 'http://web-test:8080',
    locale: 'ar-EG',
    timezoneId: 'Africa/Cairo',
    trace: 'retain-on-failure',
  },
  projects: [
    { name: 'desktop', use: { ...devices['Desktop Chrome'], viewport: { width: 1280, height: 900 } } },
    // The hospital pages are looked at in every size by their own test.
    ...(isHospital
      ? []
      : [{ name: 'phone', use: devices['Pixel 7'], testMatch: ['pages.spec.ts', 'ahead.spec.ts', 'gate.spec.ts'] }]),
  ],
});
