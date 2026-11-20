import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'
import path from 'path'

export default defineConfig({
  plugins: [react()],
  test: {
    globals: true,
    environment: 'jsdom',
    setupFiles: ['./src/__tests__/setup.ts'],
    include: ['src/**/*.{test,spec}.{ts,tsx}', 'supabase/functions/**/*.{test,spec}.ts'],
    // Load headroom for timer-sensitive component tests (see setup.ts).
    testTimeout: 30_000,
    coverage: {
      provider: 'v8',
      reporter: ['text', 'lcov', 'html'],
      include: [
        'src/services/**',
        'src/hooks/**',
        'src/lib/validation/**',
        'src/components/**',
      ],
      exclude: [
        'src/**/*.test.{ts,tsx}',
        'src/**/*.spec.{ts,tsx}',
        'src/__tests__/**',
      ],
      thresholds: {
        lines: 0,
        functions: 0,
        branches: 0,
        statements: 0,
      },
    },
  },
  resolve: {
    alias: [
      // The two social Edge Functions import supabase-js by URL (the Deno convention). vitest
      // cannot resolve that specifier, so it is aliased to an in-memory double: the S1
      // integration test then drives the REAL handler source with no network and no database
      // (owner batch 12). Only this exact specifier is redirected.
      {
        find: /^https:\/\/esm\.sh\/@supabase\/supabase-js@2$/,
        replacement: path.resolve(__dirname, './src/__tests__/mocks/supabaseJsEdge.ts'),
      },
      { find: '@', replacement: path.resolve(__dirname, './src') },
    ],
  },
})
