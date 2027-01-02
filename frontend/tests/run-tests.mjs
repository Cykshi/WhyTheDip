/**
 * Zero-dependency frontend unit test runner using Vite's bundled esbuild + Node's built-in `node:test`.
 * Bundles `frontend/tests/*.test.ts` into a temporary directory in `os.tmpdir()`, executes `node --test`,
 * and removes the temp directory automatically on exit.
 */

import { spawnSync } from 'node:child_process'
import { mkdtempSync, readdirSync, rmSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { build } from 'esbuild'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const frontendDir = path.resolve(__dirname, '..')
const testFiles = readdirSync(__dirname)
  .filter((f) => f.endsWith('.test.ts'))
  .sort()
  .map((f) => path.join(__dirname, f))

if (testFiles.length === 0) {
  console.error('No *.test.ts files found in frontend/tests/')
  process.exit(1)
}

const tempOutDir = mkdtempSync(path.join(os.tmpdir(), 'whythedip-fe-tests-'))

try {
  await build({
    entryPoints: testFiles,
    outdir: tempOutDir,
    bundle: true,
    platform: 'node',
    format: 'esm',
    target: 'node20',
    jsx: 'automatic',
    sourcemap: 'inline',
    logLevel: 'silent',
    // Provide Vite `import.meta.env` stub so modules importing api/client.ts evaluate cleanly in Node
    define: {
      'import.meta.env': JSON.stringify({}),
      'import.meta.env.VITE_API_BASE_URL': '""',
      'import.meta.env.VITE_API_BASE': '""',
    },
    outExtension: { '.js': '.mjs' },
  })

  const bundledEntries = readdirSync(tempOutDir)
    .filter((f) => f.endsWith('.mjs'))
    .sort()
    .map((f) => path.join(tempOutDir, f))

  const result = spawnSync(process.execPath, ['--test', ...bundledEntries], {
    cwd: frontendDir,
    stdio: 'inherit',
  })

  process.exitCode = result.status ?? 1
} finally {
  rmSync(tempOutDir, { recursive: true, force: true })
}
