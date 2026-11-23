import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

// The backend listens on 127.0.0.1 only (spec 4.2). Pointing the proxy at the IPv4 address,
// not "localhost", avoids machines where localhost resolves to ::1 first.
const apiPort = process.env.ACCOUNTABLE_API_PORT ?? '8000';
const webPort = Number(process.env.ACCOUNTABLE_WEB_PORT ?? '5173');

export default defineConfig({
  plugins: [react()],
  server: {
    host: 'localhost',
    port: webPort,
    strictPort: true,
    proxy: {
      '/api': `http://127.0.0.1:${apiPort}`,
    },
  },
  test: {
    environment: 'jsdom',
    setupFiles: ['./src/test/setup.ts'],
    css: false,
    restoreMocks: true,
  },
});
