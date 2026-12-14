import { defineConfig } from 'tsdown'

// Standalone WorkBuddy plugin runtime build (zero node_modules at runtime).
// Bundles `zod` and all shared core domain engines directly into
// `dist/workbuddy-plugin/lib/`, leaving only Node built-ins external.
export default defineConfig({
  entry: {
    daemon: 'src/adapters/workbuddy/daemon.ts',
    'mcp-server': 'src/adapters/workbuddy/mcp-server.ts',
    'hook-cli': 'src/adapters/workbuddy/hook-cli.ts',
  },
  outDir: 'dist/workbuddy-plugin/lib',
  format: 'esm',
  platform: 'node',
  target: 'node22',
  shims: false,
  clean: true,
  outExtensions: () => ({ js: '.js' }),
  deps: {
    alwaysBundle: ['zod'],
    onlyBundle: ['zod'],
    neverBundle: ['@deepseek-ai/*'],
  },
})
