import { fileURLToPath } from 'node:url'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vitest/config'

// The dashboard gives the app `@kirocrew/app-sdk` at run time. Tests get a small stand-in.
const host = fileURLToPath(new URL('./test/host.tsx', import.meta.url))

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: [
      { find: /^@kirocrew\/app-sdk\/ui$/, replacement: host },
      { find: /^@kirocrew\/app-sdk$/, replacement: host },
    ],
  },
  test: {
    environment: 'jsdom',
    include: ['test/**/*.test.{ts,tsx}'],
    restoreMocks: true,
  },
})
