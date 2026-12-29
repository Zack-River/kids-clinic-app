import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

const proxy = { '/api': { target: process.env.API_URL ?? 'http://localhost:4000' } };

export default defineConfig({
  plugins: [react()],
  server: { proxy },
  preview: { proxy, allowedHosts: ['web-test'] },
});
