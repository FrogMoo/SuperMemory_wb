#!/usr/bin/env node
/**
 * Assemble the self-contained WorkBuddy plugin directory at `dist/workbuddy-plugin/`.
 *
 * Expected to run right after `tsdown -c tsdown.workbuddy.config.ts`.
 * Copies static plugin manifests/skills from `workbuddy-plugin/`, copies WebUI
 * assets from `src/web/` into `dist/workbuddy-plugin/web/`, syncs the version
 * from `package.json`, and asserts the final plugin tree is complete.
 */
import { copyFileSync, cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = dirname(fileURLToPath(import.meta.url))
const ROOT = resolve(__dirname, '..')
const TEMPLATE_DIR = join(ROOT, 'workbuddy-plugin')
const OUT_DIR = join(ROOT, 'dist', 'workbuddy-plugin')
const WEB_SRC_DIR = join(ROOT, 'src', 'web')
const WEB_OUT_DIR = join(OUT_DIR, 'web')

const pkg = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8'))
const version = String(pkg.version || '1.8.0')

mkdirSync(OUT_DIR, { recursive: true })
const outCommandsDir = join(OUT_DIR, 'commands')
if (existsSync(outCommandsDir)) {
  rmSync(outCommandsDir, { recursive: true, force: true })
}
cpSync(TEMPLATE_DIR, OUT_DIR, { recursive: true, force: true })

// Sync version in `.codebuddy-plugin/plugin.json` with package.json
const manifestPath = join(OUT_DIR, '.codebuddy-plugin', 'plugin.json')
const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'))
manifest.version = version
writeFileSync(manifestPath, JSON.stringify(manifest, null, 2) + '\n', 'utf8')

// Copy WebUI static assets (`index.html`, `app.js`, `style.css`)
mkdirSync(WEB_OUT_DIR, { recursive: true })
for (const asset of ['index.html', 'app.js', 'style.css']) {
  const src = join(WEB_SRC_DIR, asset)
  if (!existsSync(src)) {
    throw new Error(`Missing WebUI asset: ${src}`)
  }
  copyFileSync(src, join(WEB_OUT_DIR, asset))
}

const requiredFiles = [
  '.codebuddy-plugin/plugin.json',
  '.mcp.json',
  'hooks/hooks.json',
  'skills/supermemory/SKILL.md',
  'commands/memory-status.md',
  'commands/memory-switch.md',
  'commands/memory-doctor.md',
  'commands/memory-ui.md',
  'commands/memory-export.md',
  'commands/memory-organize.md',
  'commands/memory-tools.md',
  'commands/memory-merge.md',
  'commands/memory-reqs.md',
  'commands/memory-wrap.md',
  'commands/memory-new.md',
  'commands/memory-topicsets.md',
  'commands/memory-scan.md',
  'commands/memory-help.md',
  'agents/sm-executor.md',
  'agents/sm-reviewer.md',
  'lib/daemon.js',
  'lib/mcp-server.js',
  'lib/hook-cli.js',
  'web/index.html',
  'web/app.js',
  'web/style.css',
]

for (const rel of requiredFiles) {
  const full = join(OUT_DIR, rel)
  if (!existsSync(full)) {
    throw new Error(`WorkBuddy plugin assembly missing required file: ${rel}`)
  }
}

console.log(`WorkBuddy plugin assembled: ${OUT_DIR} (v${version}, ${requiredFiles.length} core files verified)`)
