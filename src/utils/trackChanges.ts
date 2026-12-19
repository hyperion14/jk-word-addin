import { getCurrentSettings } from '@/settings/useSettings'

import { logDiagnostic } from './diagnostics'

const hinweiseGezeigt = new Set<string>()

/** Nur fuer Tests: die einmaligen Sitzungshinweise zuruecksetzen. */
export function resetHinweisFuerTests(): void {
  hinweiseGezeigt.clear()
}

/** Ob Word die Kommentar- und Verfolgungs-API (WordApi 1.4) kennt. */
export function wordApi14Unterstuetzt(): boolean {
  try {
    return Office.context.requirements.isSetSupported('WordApi', '1.4') === true
  } catch {
    return false
  }
}

/** Zeigt einen Warnhinweis hoechstens einmal pro Sitzung. */
async function hinweisEinmal(schluessel: 'trackChangesUnsupported' | 'trackChangesRestoreFailed'): Promise<void> {
  if (hinweiseGezeigt.has(schluessel)) return
  hinweiseGezeigt.add(schluessel)
  try {
    // Erst bei Bedarf laden: '@/i18n' liest beim Import localStorage, './message' zieht eine Vue-Komponente.
    // Statisch importiert braeuchte jede Datei, die Word-Werkzeuge laedt (auch Node-Tests), beides.
    const [{ i18n }, { message }] = await Promise.all([import('@/i18n'), import('./message')])
    message.warning(i18n.global.t(schluessel), 6000)
  } catch (error) {
    logDiagnostic('warn', '[Word] Hinweis zur Aenderungsverfolgung nicht anzeigbar', { error })
  }
}

/**
 * Stellt den alten Modus wieder her. Ein Fehler dabei ersetzt nie das Schreibergebnis: Der Text steht schon im
 * Dokument, ein Wiederholen schriebe ihn doppelt. Er wird nur gemeldet (ohne Inhalte) und einmal angezeigt.
 */
async function modusZurueckstellen(
  context: Word.RequestContext,
  dokument: Word.Document,
  alterModus: Word.Document['changeTrackingMode'],
): Promise<void> {
  try {
    dokument.changeTrackingMode = alterModus
    await context.sync()
  } catch (error) {
    logDiagnostic('warn', '[Word] Aenderungsverfolgung konnte nicht zurueckgestellt werden', { error })
    void hinweisEinmal('trackChangesRestoreFailed')
  }
}

/**
 * Fuehrt eine Schreiboperation mit eingeschalteter Ueberarbeitung aus und stellt den alten Modus danach wieder her.
 * Ist die Einstellung aus oder Word zu alt, wird ohne Verfolgung geschrieben.
 */
export async function mitAenderungsverfolgung<T>(
  context: Word.RequestContext,
  schreiben: () => Promise<T>,
): Promise<T> {
  if (!getCurrentSettings().trackAiChanges) return schreiben()

  if (!wordApi14Unterstuetzt()) {
    void hinweisEinmal('trackChangesUnsupported')
    return schreiben()
  }

  const dokument = context.document
  dokument.load('changeTrackingMode')
  await context.sync()
  const alterModus = dokument.changeTrackingMode
  dokument.changeTrackingMode = 'TrackAll' as Word.ChangeTrackingMode
  try {
    // Erst den Modus bei Word wirksam machen, dann schreiben; sonst haengt es am ersten sync im Schreibblock.
    await context.sync()
    return await schreiben()
  } finally {
    // Scheitert das Schreiben, bleibt dessen Fehler massgeblich; ein Fehler hier wird nur gemeldet.
    await modusZurueckstellen(context, dokument, alterModus)
  }
}

/** Schreibzugriffe laufen nacheinander: der Modus gilt fuer das ganze Dokument und darf sich nicht ueberlappen. */
let letzterSchreibzugriff: Promise<unknown> = Promise.resolve()

/**
 * Der eine Weg fuer schreibende Word-Zugriffe der KI.
 * Nicht verschachtelt aufrufen: Der innere Aufruf wartet auf den aeusseren und blockiert sich selbst.
 */
export function wordSchreiben<T>(schreiben: (context: Word.RequestContext) => Promise<T>): Promise<T> {
  const lauf = letzterSchreibzugriff.then(() =>
    Word.run(context => mitAenderungsverfolgung(context, () => schreiben(context))),
  )
  // Ein Fehler geht nur an den eigenen Aufrufer, die Kette laeuft weiter.
  letzterSchreibzugriff = lauf.catch(() => {})
  return lauf
}
