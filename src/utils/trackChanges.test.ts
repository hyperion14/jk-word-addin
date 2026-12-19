import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const einstellung = vi.hoisted(() => ({ trackAiChanges: true }))
const warnung = vi.hoisted(() => vi.fn())
const diagnose = vi.hoisted(() => vi.fn())

vi.mock('@/settings/useSettings', () => ({ getCurrentSettings: () => einstellung }))
vi.mock('@/utils/message', () => ({ message: { warning: warnung } }))
vi.mock('@/i18n', () => ({ i18n: { global: { t: (schluessel: string) => schluessel } } }))
vi.mock('@/utils/diagnostics', () => ({ logDiagnostic: diagnose }))

import {
  mitAenderungsverfolgung,
  resetHinweisFuerTests,
  WORD_SCHREIBEN_ZEITGRENZE_MS,
  wordSchreiben,
  WordSchreibenBlockiert,
  WordSchreibZeitueberschreitung,
} from './trackChanges'

function fakeKontext(startModus = 'Off', { zurueckstellenScheitert = false } = {}) {
  const modi: string[] = []
  const document = {
    _modus: startModus,
    _synchronisiert: startModus,
    get changeTrackingMode() {
      return this._modus
    },
    set changeTrackingMode(wert: string) {
      modi.push(wert)
      this._modus = wert
    },
    load: vi.fn(),
  }
  // Wie Word: ein gesetzter Modus gilt erst nach sync(). Optional scheitert nur der sync, der TrackAll wieder verlaesst.
  const sync = vi.fn(async () => {
    if (zurueckstellenScheitert && document._synchronisiert === 'TrackAll' && document._modus !== 'TrackAll') {
      throw new Error('sync beim Zurueckstellen kaputt')
    }
    document._synchronisiert = document._modus
  })
  return { context: { document, sync } as unknown as Word.RequestContext, document, modi }
}

function stubOffice(unterstuetzt: boolean) {
  vi.stubGlobal('Office', { context: { requirements: { isSetSupported: () => unterstuetzt } } })
}

beforeEach(() => {
  einstellung.trackAiChanges = true
  warnung.mockClear()
  diagnose.mockClear()
  resetHinweisFuerTests()
})

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('mitAenderungsverfolgung', () => {
  it('schaltet waehrend des Schreibens auf TrackAll und stellt den alten Modus wieder her', async () => {
    stubOffice(true)
    const { context, document } = fakeKontext('Off')
    let waehrend = ''
    const ergebnis = await mitAenderungsverfolgung(context, async () => {
      waehrend = document.changeTrackingMode
      return 42
    })
    expect(ergebnis).toBe(42)
    expect(waehrend).toBe('TrackAll')
    expect(document.changeTrackingMode).toBe('Off')
    expect(warnung).not.toHaveBeenCalled()
  })

  it('stellt den alten Modus auch wieder her, wenn das Schreiben wirft', async () => {
    stubOffice(true)
    const { context, document } = fakeKontext('TrackMineOnly')
    await expect(
      mitAenderungsverfolgung(context, async () => {
        throw new Error('kaputt')
      }),
    ).rejects.toThrow('kaputt')
    expect(document.changeTrackingMode).toBe('TrackMineOnly')
  })

  it('hat TrackAll schon beim ersten Schreibaufruf mit Word synchronisiert', async () => {
    stubOffice(true)
    const { context, document } = fakeKontext('Off')
    let synchronisiert = ''
    await mitAenderungsverfolgung(context, async () => {
      synchronisiert = document._synchronisiert
    })
    expect(synchronisiert).toBe('TrackAll')
  })

  it('bleibt erfolgreich, wenn nur das Zurueckstellen scheitert, meldet es und warnt einmal', async () => {
    stubOffice(true)
    const erster = fakeKontext('Off', { zurueckstellenScheitert: true })
    const zweiter = fakeKontext('Off', { zurueckstellenScheitert: true })
    expect(await mitAenderungsverfolgung(erster.context, async () => 'geschrieben')).toBe('geschrieben')
    expect(await mitAenderungsverfolgung(zweiter.context, async () => 'nochmal')).toBe('nochmal')
    expect(diagnose).toHaveBeenCalledTimes(2)
    expect(diagnose).toHaveBeenCalledWith('warn', expect.stringContaining('zurueckgestellt'), {
      error: expect.any(Error),
    })
    await vi.waitFor(() => expect(warnung).toHaveBeenCalledWith('trackChangesRestoreFailed', expect.any(Number)))
    await new Promise(resolve => setTimeout(resolve, 10))
    expect(warnung).toHaveBeenCalledTimes(1)
  })

  it('reicht den Schreibfehler weiter, auch wenn das Zurueckstellen ebenfalls scheitert', async () => {
    stubOffice(true)
    const { context } = fakeKontext('Off', { zurueckstellenScheitert: true })
    await expect(
      mitAenderungsverfolgung(context, async () => {
        throw new Error('schreiben kaputt')
      }),
    ).rejects.toThrow('schreiben kaputt')
    await vi.waitFor(() => expect(warnung).toHaveBeenCalledWith('trackChangesRestoreFailed', expect.any(Number)))
  })

  it('fasst den Modus bei ausgeschalteter Einstellung nie an', async () => {
    stubOffice(true)
    einstellung.trackAiChanges = false
    const { context, document, modi } = fakeKontext('Off')
    const ergebnis = await mitAenderungsverfolgung(context, async () => 'ok')
    expect(ergebnis).toBe('ok')
    expect(modi).toEqual([])
    expect(document.load).not.toHaveBeenCalled()
    expect(warnung).not.toHaveBeenCalled()
  })

  it('schreibt ohne Verfolgung und warnt genau einmal, wenn WordApi 1.4 fehlt', async () => {
    stubOffice(false)
    const { context, modi } = fakeKontext('Off')
    const schreiben = vi.fn(async () => 'geschrieben')
    expect(await mitAenderungsverfolgung(context, schreiben)).toBe('geschrieben')
    expect(await mitAenderungsverfolgung(context, schreiben)).toBe('geschrieben')
    expect(schreiben).toHaveBeenCalledTimes(2)
    expect(modi).toEqual([])
    await vi.waitFor(() => expect(warnung).toHaveBeenCalledTimes(1))
  })

  it('schreibt auch ohne Office-Objekt, ohne Verfolgung', async () => {
    const { context, modi } = fakeKontext('Off')
    expect(await mitAenderungsverfolgung(context, async () => 'ok')).toBe('ok')
    expect(modi).toEqual([])
  })
})

describe('wordSchreiben', () => {
  it('fuehrt Word.run mit Aenderungsverfolgung um das Schreiben aus', async () => {
    stubOffice(true)
    const { context, document } = fakeKontext('Off')
    vi.stubGlobal('Word', { run: (fn: (c: Word.RequestContext) => Promise<unknown>) => fn(context) })
    let waehrend = ''
    await wordSchreiben(async ctx => {
      expect(ctx).toBe(context)
      waehrend = document.changeTrackingMode
    })
    expect(waehrend).toBe('TrackAll')
    expect(document.changeTrackingMode).toBe('Off')
  })

  describe('Serialisierung', () => {
    function geteilterLauf() {
      stubOffice(true)
      const { context, document, modi } = fakeKontext('Off')
      vi.stubGlobal('Word', { run: vi.fn((fn: (c: Word.RequestContext) => Promise<unknown>) => fn(context)) })
      return Object.assign(document, { _protokoll: modi })
    }

    it('startet den zweiten Schreibblock erst nach Ende des ersten, beide mit TrackAll', async () => {
      const document = geteilterLauf()
      let freigeben: () => void = () => {}
      const haengt = new Promise<void>(resolve => {
        freigeben = resolve
      })
      const ereignisse: string[] = []
      const modi: string[] = []
      const erster = wordSchreiben(async () => {
        ereignisse.push('A-start')
        modi.push(document.changeTrackingMode)
        await haengt
        ereignisse.push('A-ende')
      })
      const zweiter = wordSchreiben(async () => {
        ereignisse.push('B-start')
        modi.push(document.changeTrackingMode)
      })
      await new Promise(resolve => setTimeout(resolve, 10))
      expect(ereignisse).toEqual(['A-start'])
      freigeben()
      await Promise.all([erster, zweiter])
      expect(ereignisse).toEqual(['A-start', 'A-ende', 'B-start'])
      expect(modi).toEqual(['TrackAll', 'TrackAll'])
      expect(document.changeTrackingMode).toBe('Off')
    })

    describe('Zeitgrenze', () => {
      const offene: (() => void)[] = []

      afterEach(async () => {
        // Haengende Auftraege beenden: der Zustand der Warteschlange gilt modulweit und darf nicht in den naechsten Test wirken.
        offene.splice(0).forEach(beenden => beenden())
        await vi.advanceTimersByTimeAsync(10)
        vi.useRealTimers()
      })

      const TEXT_ZEIT =
        'Word write timed out after 60 s. The change may still be applied later: check the document before retrying and do not repeat the same write.'
      const TEXT_BLOCKIERT = 'A previous Word write is still pending. No change was made; try again later.'

      function fehlerVon(p: Promise<unknown>) {
        return p.then(
          () => null,
          (e: Error) => e,
        )
      }

      function haengenderAuftrag(document: { changeTrackingMode: string }) {
        let beenden: () => void = () => {}
        const ende = new Promise<void>(resolve => {
          beenden = resolve
        })
        offene.push(beenden)
        const protokoll: string[] = []
        const auftrag = wordSchreiben(async () => {
          protokoll.push(`A schreibt (${document.changeTrackingMode})`)
          await ende
        })
        return { auftrag, beenden, protokoll }
      }

      it('gibt dem Aufrufer nach 60 s einen Fehler, lehnt den Folgeaufruf danach sofort ab und startet kein zweites Word.run', async () => {
        vi.useFakeTimers()
        const document = geteilterLauf()
        const run = vi.mocked(Word.run as unknown as ReturnType<typeof vi.fn>, true)
        expect(WORD_SCHREIBEN_ZEITGRENZE_MS).toBe(60_000)
        const { auftrag } = haengenderAuftrag(document)
        const fehler = fehlerVon(auftrag)
        await vi.advanceTimersByTimeAsync(WORD_SCHREIBEN_ZEITGRENZE_MS - 1)
        expect(await Promise.race([fehler, Promise.resolve('offen')])).toBe('offen')
        await vi.advanceTimersByTimeAsync(1)
        const f = await fehler
        expect(f).toBeInstanceOf(WordSchreibZeitueberschreitung)
        expect(f?.name).toBe('WordSchreibZeitueberschreitung')
        expect(f?.message).toBe(TEXT_ZEIT)
        expect(run).toHaveBeenCalledTimes(1)
        const b = await fehlerVon(wordSchreiben(async () => 'b'))
        expect(b).toBeInstanceOf(WordSchreibenBlockiert)
        expect(b?.name).toBe('WordSchreibenBlockiert')
        expect(b?.message).toBe(TEXT_BLOCKIERT)
        expect(run).toHaveBeenCalledTimes(1)
      })

      it('lehnt einen schon wartenden Auftrag bei der Zeitueberschreitung ab und fuehrt ihn nie aus', async () => {
        vi.useFakeTimers()
        const document = geteilterLauf()
        const { auftrag, beenden } = haengenderAuftrag(document)
        const fehlerA = fehlerVon(auftrag)
        let bGelaufen = false
        const fehlerB = fehlerVon(
          wordSchreiben(async () => {
            bGelaufen = true
          }),
        )
        await vi.advanceTimersByTimeAsync(WORD_SCHREIBEN_ZEITGRENZE_MS)
        expect(await fehlerA).toBeInstanceOf(WordSchreibZeitueberschreitung)
        expect(await fehlerB).toBeInstanceOf(WordSchreibenBlockiert)
        beenden()
        await vi.advanceTimersByTimeAsync(10)
        await expect(wordSchreiben(async () => 'c')).resolves.toBe('c')
        expect(bGelaufen).toBe(false)
      })

      it('nimmt neue Auftraege wieder an, wenn der haengende Auftrag endet', async () => {
        vi.useFakeTimers()
        const document = geteilterLauf()
        const { auftrag, beenden } = haengenderAuftrag(document)
        const fehlerA = fehlerVon(auftrag)
        await vi.advanceTimersByTimeAsync(WORD_SCHREIBEN_ZEITGRENZE_MS)
        expect(await fehlerA).toBeInstanceOf(WordSchreibZeitueberschreitung)
        await expect(wordSchreiben(async () => 'b')).rejects.toBeInstanceOf(WordSchreibenBlockiert)
        beenden()
        await vi.advanceTimersByTimeAsync(10)
        let waehrend = ''
        await expect(
          wordSchreiben(async () => {
            waehrend = document.changeTrackingMode
            return 'c'
          }),
        ).resolves.toBe('c')
        expect(waehrend).toBe('TrackAll')
        expect(document.changeTrackingMode).toBe('Off')
      })

      it('nimmt auch nach einem spaeter scheiternden haengenden Auftrag wieder Auftraege an', async () => {
        vi.useFakeTimers()
        geteilterLauf()
        let scheitern: () => void = () => {}
        offene.push(() => scheitern())
        const fehlerA = fehlerVon(
          wordSchreiben(
            () =>
              new Promise<void>((_, reject) => {
                scheitern = () => reject(new Error('spaet kaputt'))
              }),
          ),
        )
        await vi.advanceTimersByTimeAsync(WORD_SCHREIBEN_ZEITGRENZE_MS)
        expect(await fehlerA).toBeInstanceOf(WordSchreibZeitueberschreitung)
        scheitern()
        await vi.advanceTimersByTimeAsync(10)
        await expect(wordSchreiben(async () => 'c')).resolves.toBe('c')
      })

      it('verschraenkt die Moduswechsel nie: erst nach dem Ende von A setzt ein neuer Auftrag den Modus', async () => {
        vi.useFakeTimers()
        const document = geteilterLauf()
        const { auftrag, beenden } = haengenderAuftrag(document)
        const fehlerA = fehlerVon(auftrag)
        const fehlerB = fehlerVon(wordSchreiben(async () => 'b'))
        await vi.advanceTimersByTimeAsync(WORD_SCHREIBEN_ZEITGRENZE_MS)
        await fehlerA
        await fehlerB
        await fehlerVon(wordSchreiben(async () => 'b2'))
        // Bisher hat nur A den Modus gesetzt (TrackAll), sonst niemand.
        expect(document.changeTrackingMode).toBe('TrackAll')
        beenden()
        await vi.advanceTimersByTimeAsync(10)
        expect(document.changeTrackingMode).toBe('Off')
        await wordSchreiben(async () => 'c')
        expect(document.changeTrackingMode).toBe('Off')
        expect(document._protokoll).toEqual(['TrackAll', 'Off', 'TrackAll', 'Off'])
      })

      it('raeumt den Timer nach Erfolg und nach Fehler auf', async () => {
        vi.useFakeTimers()
        geteilterLauf()
        await expect(wordSchreiben(async () => 'ok')).resolves.toBe('ok')
        await expect(
          wordSchreiben(async () => {
            throw new Error('kaputt')
          }),
        ).rejects.toThrow('kaputt')
        expect(vi.getTimerCount()).toBe(0)
      })

      it('zaehlt die Zeit erst ab Start des Auftrags, nicht ab Einreihen', async () => {
        vi.useFakeTimers()
        geteilterLauf()
        const erster = wordSchreiben(() => new Promise<string>(resolve => setTimeout(() => resolve('a'), 40_000)))
        const zweiter = wordSchreiben(() => new Promise<string>(resolve => setTimeout(() => resolve('b'), 40_000)))
        await vi.advanceTimersByTimeAsync(80_000)
        expect(await erster).toBe('a')
        expect(await zweiter).toBe('b')
      })
    })

    it('laeuft nach einem Fehler weiter und reicht den Fehler an den eigenen Aufrufer', async () => {
      const document = geteilterLauf()
      const erster = wordSchreiben(async () => {
        throw new Error('kaputt')
      })
      let waehrend = ''
      const zweiter = wordSchreiben(async () => {
        waehrend = document.changeTrackingMode
        return 'ok'
      })
      await expect(erster).rejects.toThrow('kaputt')
      expect(await zweiter).toBe('ok')
      expect(waehrend).toBe('TrackAll')
      expect(document.changeTrackingMode).toBe('Off')
    })
  })
})
