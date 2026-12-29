import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { build } from 'vite'
import { expect, it } from 'vitest'

const root = fileURLToPath(new URL('..', import.meta.url))

it('precaches only files the build really writes', async () => {
  const outDir = mkdtempSync(join(tmpdir(), 'pantry-build-'))
  try {
    await build({ root, logLevel: 'silent', build: { outDir, emptyOutDir: true } })
    const files: string[] = JSON.parse(readFileSync(join(outDir, 'sw.js'), 'utf8').match(/const FILES = (\[.*\])/)![1])
    expect(files).toContain('/')
    expect(files.filter((f) => !existsSync(join(outDir, f === '/' ? 'index.html' : f)))).toEqual([])
    expect(files.filter((f) => f.endsWith('.map'))).toEqual([])
  } finally {
    rmSync(outDir, { recursive: true, force: true })
  }
}, 60_000)
