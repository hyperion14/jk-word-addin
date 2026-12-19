import { fileURLToPath, URL } from 'node:url'

import vue from '@vitejs/plugin-vue'
import { defineConfig } from 'vite'
import json5Plugin from 'vite-plugin-json5'

// https://vitejs.dev/config/
export default defineConfig({
  plugins: [vue(), json5Plugin()],
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
      async_hook: fileURLToPath(new URL('./async_hook.js', import.meta.url)),
      'node:async_hooks': fileURLToPath(new URL('./async_hook.js', import.meta.url)),
    },
  },
  test: {
    projects: [
      {
        extends: true,
        test: {
          name: 'node',
          include: ['src/**/*.test.ts'],
          exclude: ['src/**/*.client.test.ts'],
          environment: 'node',
        },
      },
      // Komponenten-Tests: Vue-SFCs fuer den Client-Renderer kompiliert (im Environment 'node' waeren sie SSR).
      {
        extends: true,
        test: { name: 'client', include: ['src/**/*.client.test.ts'], environment: './src/test/clientEnvironment.ts' },
      },
    ],
  },
})
