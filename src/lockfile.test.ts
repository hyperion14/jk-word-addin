import { existsSync, readFileSync } from 'node:fs'

import { describe, expect, it } from 'vitest'

// Genau ein Lockfile: das Container-Image baut reproduzierbar aus package-lock.json (npm ci).
describe('Lockfile und Dockerfile', () => {
  const dockerfile = readFileSync('Dockerfile', 'utf8')

  it('hat nur package-lock.json', () => {
    expect(existsSync('package-lock.json')).toBe(true)
    expect(existsSync('yarn.lock')).toBe(false)
  })

  it('installiert im Dockerfile per npm ci aus package-lock.json', () => {
    expect(dockerfile).toMatch(/^COPY package\.json package-lock\.json \.\/$/m)
    expect(dockerfile).toMatch(/^RUN npm ci$/m)
    expect(dockerfile).toMatch(/^RUN npm run build$/m)
    expect(dockerfile).not.toMatch(/yarn/)
  })

  it('kopiert kein lokales node_modules ueber die npm-ci-Installation', () => {
    const ignoriert = readFileSync('.dockerignore', 'utf8')
      .split('\n')
      .map(z => z.trim())
    expect(ignoriert).toEqual(expect.arrayContaining(['node_modules', 'dist', '.git']))
  })

  it('verlangt Node >= 22.12 (engines)', () => {
    const pkg = JSON.parse(readFileSync('package.json', 'utf8'))
    expect(pkg.engines?.node).toBe('>=22.12')
  })
})
