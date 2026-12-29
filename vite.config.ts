import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import react from '@vitejs/plugin-react'
import { defineConfig, type Plugin } from 'vite'

/** Writes /sw.js with the built file list and a version, so every build replaces the old worker. */
function serviceWorker(): Plugin {
  return {
    name: 'pantry-sw',
    apply: 'build',
    // 'post': Vite drops the empty scripts of CSS-only imports in its own generateBundle, which must run first.
    generateBundle: { order: 'post', handler(_, bundle) {
      const files = Object.keys(bundle).filter((f) => !f.endsWith('.map') && f !== 'index.html').sort().map((f) => `/${f}`)
      const version = createHash('sha256').update(`${Date.now()}${files.join()}`).digest('hex').slice(0, 12)
      const template = readFileSync(new URL('./src/sw.template.js', import.meta.url), 'utf8')
      this.emitFile({
        type: 'asset',
        fileName: 'sw.js',
        source: template.replace('__VERSION__', JSON.stringify(version)).replace('__FILES__', JSON.stringify(['/', ...files])),
      })
    } },
  }
}

export default defineConfig({
  plugins: [react(), serviceWorker()],
  build: { assetsInlineLimit: 0 },
  server: { proxy: { '/api': 'http://localhost:3080' } },
})
