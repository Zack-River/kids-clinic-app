import { defineConfig, devices } from '@playwright/test';

/** The second run, after the test clinic has grown into a hospital. */
const isHospital = Boolean(process.env.HOSPITAL);
/** The pictures of every page are taken by scripts/pictures.sh alone. They are no test. */
const isGallery = Boolean(process.env.GALLERY);

export default defineConfig({
  testDir: isGallery ? './e2e/gallery' : isHospital ? './e2e/hospital' : './e2e',
  testIgnore: isGallery || isHospital ? undefined : ['hospital/**', 'gallery/**'],
  globalSetup: './e2e/setup.ts',
  // What a failed test saw stays here, outside git, until the next run.
  outputDir: isHospital ? 'shots/failed-hospital' : 'shots/failed-clinic',
  // The story moves one clinic through one day, so its file runs in order. The others only read.
  // Two at a time: three fill a computer with 4 GB. The hospital's pages are larger, so one.
  workers: isHospital && !isGallery ? 1 : 2,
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
    ...(isHospital || isGallery
      ? []
      : [{ name: 'phone', use: devices['Pixel 7'], testMatch: ['pages.spec.ts', 'ahead.spec.ts', 'gate.spec.ts'] }]),
  ],
});
