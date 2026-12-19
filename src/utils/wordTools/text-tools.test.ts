import { afterEach, describe, expect, it, vi } from 'vitest'

import { textTools } from './text-tools'

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('insertParagraph (Upstream #128)', () => {
  it('fuegt hinter der Auswahl ein, nicht am Dokumentanfang oder -ende', async () => {
    const aufrufe: string[] = []
    const range = { insertParagraph: (text: string, ort: string) => aufrufe.push(`auswahl:${ort}:${text}`) }
    const body = { insertParagraph: (text: string, ort: string) => aufrufe.push(`body:${ort}:${text}`) }
    const context = { document: { getSelection: () => range, body }, sync: async () => {} }
    vi.stubGlobal('Word', { run: (fn: (ctx: typeof context) => Promise<unknown>) => fn(context) })

    await textTools.insertParagraph.execute({ text: 'Neuer Absatz' })
    expect(aufrufe).toEqual(['auswahl:After:Neuer Absatz'])
  })
})
