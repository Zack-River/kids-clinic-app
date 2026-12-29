import { defineConfig } from 'vitest/config';

export default defineConfig({
  resolve: { tsconfigPaths: true },
  test: {
    globals: true,
    include: ['{src,test}/**/*.spec.ts'],
    globalSetup: './test/database.setup.ts',
    env: {
      DATABASE_URL: process.env.TEST_DATABASE_URL ?? '',
      REDIS_URL: process.env.TEST_REDIS_URL ?? '',
      FILES_PATH: '/tmp/clinic-files',
      BACKUPS_PATH: '/tmp/clinic-backups',
      DEMO_MODE: 'false',
      MESSAGES: 'demo',
      RUN_JOBS: 'false',
      COOKIE_SECURE: 'true',
    },
    // One database, so one file at a time.
    fileParallelism: false,
    testTimeout: 15_000,
    hookTimeout: 30_000,
    coverage: { include: ['src/**'], exclude: ['src/generated/**', 'src/main.ts'] },
  },
});
