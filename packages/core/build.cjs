const esbuild = require('esbuild')
const fs = require('fs')
const path = require('path')

const srcDir = path.resolve(__dirname, 'src')
const distDir = path.resolve(__dirname, 'dist')
fs.rmSync(distDir, { recursive: true, force: true })

const entryPoints = []
function walk(dir) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name)
    if (e.isDirectory()) walk(p)
    else if (e.name.endsWith('.ts') && !e.name.endsWith('.d.ts')) entryPoints.push(p)
  }
}
walk(srcDir)

console.log(`Building ${entryPoints.length} files...`)
esbuild.build({
  entryPoints,
  outdir: distDir,
  outbase: srcDir,
  format: 'esm',
  platform: 'node',
  target: 'node20',
  packages: 'external',
  logLevel: 'warning',
}).then(() => console.log('✅ Build complete')).catch(() => process.exit(1))
