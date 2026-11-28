import react from '@vitejs/plugin-react';
import { loadEnv, type Plugin } from 'vite';
import { defineConfig } from 'vitest/config';

/**
 * Adds a strict Content-Security-Policy to the production build: scripts and styles only from the
 * panel itself, network only to the Supabase project. `frame-ancestors` cannot be set in a meta tag;
 * the host must send it as a header (see README).
 */
function contentSecurityPolicy(supabaseUrl: string | undefined): Plugin {
  const api = supabaseUrl ? new URL(supabaseUrl) : null;
  const connect = api ? `'self' ${api.origin} wss://${api.host}` : "'self'";
  // Photos under review load from short-lived signed Storage URLs.
  const images = api ? `'self' data: ${api.origin}` : "'self' data:";
  const policy = [
    "default-src 'none'",
    "script-src 'self'",
    "style-src 'self'",
    `img-src ${images}`,
    `connect-src ${connect}`,
    "base-uri 'none'",
    "form-action 'none'",
    "object-src 'none'",
  ].join('; ');
  return {
    name: 'content-security-policy',
    apply: 'build',
    transformIndexHtml: () => [{ tag: 'meta', attrs: { 'http-equiv': 'Content-Security-Policy', content: policy }, injectTo: 'head-prepend' }],
  };
}

export default defineConfig(({ mode }) => ({
  plugins: [react(), contentSecurityPolicy(loadEnv(mode, '.', 'VITE_').VITE_SUPABASE_URL)],
  test: {
    environment: 'jsdom',
    globals: true,
    setupFiles: ['./test/setup.ts'],
    include: ['src/**/*.test.{ts,tsx}', 'test/**/*.test.{ts,tsx}'],
    coverage: {
      provider: 'v8',
      include: ['src/**/*.{ts,tsx}'],
      // The composition root and the env-reading client factory only wire things together.
      exclude: ['src/**/*.test.{ts,tsx}', 'src/main.tsx', 'src/infrastructure/supabaseClient.ts'],
      reporter: ['text', 'text-summary', 'lcov'],
      thresholds: { statements: 80, branches: 80, functions: 80, lines: 80 },
    },
  },
}));
