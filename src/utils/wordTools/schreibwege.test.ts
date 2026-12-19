import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@/settings/useSettings', () => ({ getCurrentSettings: () => ({ trackAiChanges: true }) }))
const warnung = vi.hoisted(() => vi.fn())
const diagnose = vi.hoisted(() => vi.fn())
vi.mock('@/utils/message', () => ({ message: { warning: warnung } }))
vi.mock('@/i18n', () => ({ i18n: { global: { t: (schluessel: string) => schluessel } } }))
vi.mock('@/utils/diagnostics', () => ({ logDiagnostic: diagnose }))

import { insertFormattedResult, insertResult } from '@/api/common'
import { resetHinweisFuerTests } from '@/utils/trackChanges'
import { WordFormatter } from '@/utils/wordFormatter'

import { createWordTools, wordToolDefinitions } from './index'
import type { ToolProperty } from './types'

// Nur diese Werkzeuge lesen; alles andere muss den Schreibtest bestehen.
const LESE_WERKZEUGE = [
  'getSelectedText',
  'getDocumentContent',
  'getDocumentProperties',
  'getRangeInfo',
  'selectText',
  'findText',
  'goToBookmark',
  'readComments',
]

const NEUTRAL = new Set(['load', 'sync', 'getSelection', 'getRange', 'search', 'select', 'toString'])

interface Eintrag {
  op: string
  modus: string
  /** Der Modus, den Word zuletzt per sync() bekommen hat. */
  synchronisiert: string
}

function fakeKontext({ zurueckstellenScheitert = false } = {}) {
  const schreibzugriffe: Eintrag[] = []
  const moduswechsel: string[] = []
  let modus = 'Off'
  let synchronisiert = 'Off'

  function knoten(pfad: string): any {
    const kinder = new Map<string | symbol, any>()
    return new Proxy(function () {}, {
      get(_ziel, eigenschaft) {
        if (eigenschaft === 'then') return undefined
        if (eigenschaft === 'items') return [knoten(`${pfad}.items[0]`)]
        if (typeof eigenschaft === 'symbol') return undefined
        if (!kinder.has(eigenschaft)) kinder.set(eigenschaft, knoten(`${pfad}.${eigenschaft}`))
        return kinder.get(eigenschaft)
      },
      set(_ziel, eigenschaft, wert) {
        schreibzugriffe.push({ op: `set ${pfad}.${String(eigenschaft)}=${String(wert)}`, modus, synchronisiert })
        return true
      },
      apply(_ziel, _dies, argumente) {
        const name = pfad.split('.').pop() ?? ''
        if (!NEUTRAL.has(name)) schreibzugriffe.push({ op: `${pfad}(${argumente.join(',')})`, modus, synchronisiert })
        return knoten(`${pfad}()`)
      },
    })
  }

  const body = knoten('body')
  const selection = knoten('selection')
  const dokument = {
    get changeTrackingMode() {
      return modus
    },
    set changeTrackingMode(wert: string) {
      moduswechsel.push(wert)
      modus = wert
    },
    load: () => {},
    body,
    getSelection: () => selection,
    bookmarks: knoten('bookmarks'),
    properties: knoten('properties'),
  }
  const sync = async () => {
    // Optional scheitert nur der sync, der TrackAll wieder verlaesst (Zurueckstellen nach erfolgreichem Schreiben).
    if (zurueckstellenScheitert && synchronisiert === 'TrackAll' && modus !== 'TrackAll') {
      throw new Error('sync beim Zurueckstellen kaputt')
    }
    synchronisiert = modus
  }
  const context = { document: dokument, sync }
  return { context, schreibzugriffe, moduswechsel, aktuellerModus: () => modus }
}

function beispielwert(eigenschaft: ToolProperty): unknown {
  if (eigenschaft.enum?.length) return eigenschaft.enum[0]
  switch (eigenschaft.type) {
    case 'number':
      return 2
    case 'boolean':
      return true
    case 'array':
      return ['Eins', 'Zwei']
    default:
      return 'Beispiel'
  }
}

function beispielargumente(name: string): Record<string, unknown> {
  const schema = wordToolDefinitions[name as keyof typeof wordToolDefinitions].inputSchema
  return Object.fromEntries(Object.entries(schema.properties).map(([k, v]) => [k, beispielwert(v)]))
}

let kontext: ReturnType<typeof fakeKontext>

function neuerKontext(optionen: Parameters<typeof fakeKontext>[0] = {}) {
  kontext = fakeKontext(optionen)
  vi.stubGlobal('Word', { run: (fn: (c: unknown) => Promise<unknown>) => fn(kontext.context) })
}

beforeEach(() => {
  neuerKontext()
  vi.stubGlobal('Office', { context: { requirements: { isSetSupported: () => true } } })
  warnung.mockClear()
  diagnose.mockClear()
  resetHinweisFuerTests()
})

afterEach(() => {
  vi.unstubAllGlobals()
})

function erwarteVerfolgtesSchreiben() {
  expect(kontext.schreibzugriffe.length).toBeGreaterThan(0)
  for (const eintrag of kontext.schreibzugriffe) {
    expect(eintrag, eintrag.op).toMatchObject({ modus: 'TrackAll', synchronisiert: 'TrackAll' })
  }
  expect(kontext.moduswechsel).toEqual(['TrackAll', 'Off'])
  expect(kontext.aktuellerModus()).toBe('Off')
}

const schreibWerkzeuge = Object.keys(wordToolDefinitions).filter(name => !LESE_WERKZEUGE.includes(name))

describe('Schreibwerkzeuge laufen unter Aenderungsverfolgung', () => {
  it('kennt alle Lese-Werkzeuge der Liste', () => {
    for (const name of LESE_WERKZEUGE) expect(wordToolDefinitions).toHaveProperty(name)
    expect(schreibWerkzeuge.length).toBeGreaterThan(0)
  })

  for (const name of schreibWerkzeuge) {
    it(`${name} schreibt nur mit TrackAll und stellt den Modus zurueck`, async () => {
      await wordToolDefinitions[name as keyof typeof wordToolDefinitions].execute(beispielargumente(name))
      erwarteVerfolgtesSchreiben()
    })
  }
})

describe('Lese-Werkzeuge fassen die Aenderungsverfolgung nicht an', () => {
  for (const name of LESE_WERKZEUGE) {
    it(`${name} setzt den Modus nie`, async () => {
      await wordToolDefinitions[name as keyof typeof wordToolDefinitions].execute(beispielargumente(name))
      expect(kontext.moduswechsel).toEqual([])
    })
  }
})

describe('Einfuegen von KI-Ergebnissen', () => {
  for (const art of ['replace', 'append', 'newLine']) {
    it(`insertResult (${art}) schreibt unter TrackAll`, async () => {
      insertResult('Erste Zeile\nZweite Zeile', { value: art } as any)
      await vi.waitFor(() => expect(kontext.moduswechsel).toEqual(['TrackAll', 'Off']))
      erwarteVerfolgtesSchreiben()
    })

    it(`insertFormattedResult (${art}) schreibt unter TrackAll`, async () => {
      await WordFormatter.insertFormattedResult('# Titel\n- Punkt\n**fett** Text', { value: art } as any)
      erwarteVerfolgtesSchreiben()
    })
  }
})

describe('Zurueckstellen des Modus scheitert nach erfolgreichem Schreiben', () => {
  beforeEach(() => neuerKontext({ zurueckstellenScheitert: true }))

  const titelZugriffe = () => kontext.schreibzugriffe.filter(e => e.op.includes('Titel'))

  for (const art of ['replace', 'append', 'newLine']) {
    it(`insertFormattedResult (${art}) schreibt genau einmal, ohne Rueckfall auf insertResult`, async () => {
      await insertFormattedResult('# Titel\n- Punkt', { value: art } as any)
      await new Promise(resolve => setTimeout(resolve, 20))
      expect(titelZugriffe()).toHaveLength(1)
      expect(kontext.moduswechsel).toEqual(['TrackAll', 'Off'])
      expect(diagnose).not.toHaveBeenCalledWith('warn', expect.stringContaining('falling back'), expect.anything())
      await vi.waitFor(() => expect(warnung).toHaveBeenCalledWith('trackChangesRestoreFailed', expect.any(Number)))
    })
  }

  it('ein Agent-Werkzeug meldet Erfolg statt Error', async () => {
    const werkzeug = createWordTools().find(t => t.name === 'insertText')!
    const antwort = await werkzeug.invoke({ text: 'Hallo', location: 'End' })
    expect(antwort).toBe('Successfully inserted text at End')
    expect(kontext.schreibzugriffe.map(e => e.op)).toEqual(['selection.insertText(Hallo,End)'])
  })
})

describe('insertResult: Einfuegeorte unveraendert', () => {
  const ERWARTET: Record<string, string[]> = {
    replace: [
      'selection.insertText(Eins,Replace)',
      'selection.insertParagraph(Drei,After)',
      'selection.insertParagraph(Zwei,After)',
    ],
    append: [
      'selection.insertText(Eins,End)',
      'selection.insertParagraph(Drei,After)',
      'selection.insertParagraph(Zwei,After)',
    ],
    newLine: [
      'selection.insertParagraph(Drei,After)',
      'selection.insertParagraph(Zwei,After)',
      'selection.insertParagraph(Eins,After)',
    ],
  }
  for (const [art, ops] of Object.entries(ERWARTET)) {
    it(`${art}: Reihenfolge und Orte wie bisher, Leerzeilen zusammengefasst`, async () => {
      insertResult('Eins\r\n\nZwei\rDrei', { value: art } as any)
      await vi.waitFor(() => expect(kontext.moduswechsel).toEqual(['TrackAll', 'Off']))
      expect(kontext.schreibzugriffe.map(e => e.op)).toEqual(ops)
    })
  }

  it('NoAction und unbekannte Arten schreiben nichts', async () => {
    insertResult('Eins', { value: 'NoAction' } as any)
    insertResult('Eins', { value: 'unbekannt' } as any)
    await new Promise(r => setTimeout(r, 0))
    expect(kontext.schreibzugriffe).toEqual([])
    expect(kontext.moduswechsel).toEqual([])
  })
})

describe('Struktur: schreibendes Word.run nur in trackChanges.ts', () => {
  // Lesende Stellen: Datei -> erwartete Anzahl von Word.run(
  const LESENDE_STELLEN: Record<string, number> = {
    'src/pages/HomePage.vue': 2,
    'src/utils/wordTools/comment-tools.ts': 1,
    'src/utils/wordTools/document-tools.ts': 4,
    'src/utils/wordTools/navigation-tools.ts': 1,
    'src/utils/wordTools/text-tools.ts': 2,
  }

  function dateien(ordner: string): string[] {
    return readdirSync(ordner).flatMap(eintrag => {
      const pfad = join(ordner, eintrag)
      if (statSync(pfad).isDirectory()) return dateien(pfad)
      return /\.(ts|vue)$/.test(pfad) && !/\.test\.ts$/.test(pfad) ? [pfad] : []
    })
  }

  it('findet Word.run( nur in trackChanges.ts und den bekannten lesenden Stellen', () => {
    const gefunden: Record<string, number> = {}
    for (const datei of dateien(join(process.cwd(), 'src'))) {
      const anzahl = readFileSync(datei, 'utf8').split('Word.run(').length - 1
      if (anzahl > 0) gefunden[datei.slice(process.cwd().length + 1)] = anzahl
    }
    expect(gefunden).toEqual({ ...LESENDE_STELLEN, 'src/utils/trackChanges.ts': 1 })
  })
})
