import { mkdtempSync, readdirSync, readFileSync, rmSync, statSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { build } from 'vite'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { LEGACY_SEARCH_HOST, LEGACY_WEB_TOOLS } from '@/test/legacy'

// Baut das Add-in in ein Wegwerf-Verzeichnis und prueft das Auslieferungs-Bundle.
let outDir = ''
let bundle = ''

function readAll(dir: string): string {
  return readdirSync(dir)
    .map(name => join(dir, name))
    .map(path => (statSync(path).isDirectory() ? readAll(path) : readFileSync(path, 'latin1')))
    .join('\n')
}

beforeAll(async () => {
  outDir = mkdtempSync(join(tmpdir(), 'word-dist-'))
  await build({ logLevel: 'silent', build: { outDir, emptyOutDir: true } })
  bundle = readAll(outDir)
}, 180_000)

afterAll(() => {
  if (outDir) rmSync(outDir, { recursive: true, force: true })
})

describe('gebautes dist/', () => {
  it('enthaelt keine Web-Werkzeuge und keinen fremden Suchdienst', () => {
    expect(bundle.length).toBeGreaterThan(100_000)
    const gefunden = [LEGACY_SEARCH_HOST, ...LEGACY_WEB_TOOLS].filter(wort => bundle.includes(wort))
    expect(gefunden).toEqual([])
  })
})
