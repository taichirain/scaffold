import { build } from 'esbuild'
import path from 'path'
import fs from 'fs'
import { fileURLToPath } from 'url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const srcDir = path.resolve(__dirname, 'src')
const outDir = path.resolve(__dirname, 'dist')

// Clean dist
fs.rmSync(outDir, { recursive: true, force: true })

// Collect all .ts files
const entryPoints = []
function collectFiles(dir) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const fullPath = path.join(dir, entry.name)
    if (entry.isDirectory()) {
      collectFiles(fullPath)
    } else if (entry.name.endsWith('.ts') && !entry.name.endsWith('.d.ts')) {
      entryPoints.push(fullPath)
    }
  }
}
collectFiles(srcDir)

build({
  entryPoints,
  outdir: outDir,
  outbase: srcDir,
  format: 'esm',
  platform: 'node',
  target: 'node20',
  packages: 'external',
  sourcemap: false,
  logLevel: 'info',
}).catch(() => process.exit(1))
