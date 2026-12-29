import { defineConfig } from 'vitest/config';

export default defineConfig({
  resolve: { tsconfigPaths: true },
  test: {
    globals: true,
    include: ['{src,test}/**/*.spec.ts'],
    globalSetup: './test/database.setup.ts',
    env: { DATABASE_URL: process.env.TEST_DATABASE_URL ?? '' },
    fileParallelism: false,
  },
});
