import type { Environment } from 'vitest/environments'

// Node-Laufzeit, aber Vite-Transformation wie im Browser: Vue-SFCs werden fuer den Client-Renderer kompiliert
// (im Standard-Environment 'node' kompiliert Vite sie als SSR, dann gibt es weder render() noch onActivated).
export default {
  name: 'client-node',
  viteEnvironment: 'client',
  setup: () => ({ teardown: () => {} }),
} satisfies Environment
