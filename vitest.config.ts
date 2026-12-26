import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    environment: 'jsdom',
    include: ['src/**/*.test.{ts,tsx}', 'server/**/*.test.ts'],
    exclude: ['.amplify/**', 'dist/**', 'dist-server/**', 'node_modules/**'],
  },
})
