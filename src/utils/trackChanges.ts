import { getCurrentSettings } from '@/settings/useSettings'

import { logDiagnostic } from './diagnostics'
import { spaeteMeldung } from './spaeteMeldung'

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
  await spaeteMeldung('warning', schluessel, 6000)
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
let kette: Promise<void> = Promise.resolve()

/** Wahr, solange ein Auftrag nach Zeitueberschreitung noch laeuft (sein Word.run ist nicht zu Ende). */
let haengenderAuftrag = false

/** Eingereihte, noch nicht gestartete Auftraege: Ablehnen-Funktionen, damit sie bei einer Zeitueberschreitung frei kommen. */
const wartende = new Set<() => void>()

/** Zeitgrenze je Schreibauftrag: der Aufrufer bekommt nach dieser Zeit einen Fehler, auch wenn Word noch arbeitet. */
export const WORD_SCHREIBEN_ZEITGRENZE_MS = 60_000

/** Zeitgrenze gerissen: der Auftrag laeuft noch und kann spaeter schreiben, darum nicht wiederholen. */
export class WordSchreibZeitueberschreitung extends Error {
  constructor() {
    super(
      `Word write timed out after ${WORD_SCHREIBEN_ZEITGRENZE_MS / 1000} s. The change may still be applied later: ` +
        'check the document before retrying and do not repeat the same write.',
    )
    this.name = 'WordSchreibZeitueberschreitung'
  }
}

/** Ein frueherer Auftrag haengt noch: dieser wurde nicht ausgefuehrt, es wurde nichts geschrieben. */
export class WordSchreibenBlockiert extends Error {
  constructor() {
    super('A previous Word write is still pending. No change was made; try again later.')
    this.name = 'WordSchreibenBlockiert'
  }
}

/**
 * Der eine Weg fuer schreibende Word-Zugriffe der KI.
 * Nicht verschachtelt aufrufen: Der innere Aufruf wartet auf den aeusseren und blockiert sich selbst.
 * Es laeuft nie mehr als ein Word.run gleichzeitig: Die Kette gibt erst nach dem echten Ende des Word.run frei.
 * Laeuft ein Auftrag laenger als WORD_SCHREIBEN_ZEITGRENZE_MS, bekommt sein Aufrufer WordSchreibZeitueberschreitung
 * (der Text kann noch erscheinen). Solange dieser Auftrag danach noch laeuft, lehnt wordSchreiben neue Aufrufe sofort
 * mit WordSchreibenBlockiert ab, ohne Word.run; bereits wartende, noch nicht gestartete Auftraege werden bei der
 * Zeitueberschreitung ebenso abgelehnt und nie ausgefuehrt. Endet der haengende Auftrag, gilt wieder der Normalbetrieb.
 */
export function wordSchreiben<T>(schreiben: (context: Word.RequestContext) => Promise<T>): Promise<T> {
  if (haengenderAuftrag) return Promise.reject(new WordSchreibenBlockiert())
  return new Promise<T>((resolve, reject) => {
    let abgelehnt = false
    const ablehnen = () => {
      abgelehnt = true
      wartende.delete(ablehnen)
      reject(new WordSchreibenBlockiert())
    }
    wartende.add(ablehnen)
    kette = kette.then(
      () =>
        new Promise<void>(frei => {
          wartende.delete(ablehnen)
          if (abgelehnt) return frei()
          let zeitueberschritten = false
          const timer = setTimeout(() => {
            zeitueberschritten = true
            haengenderAuftrag = true
            reject(new WordSchreibZeitueberschreitung())
            for (const lehneAb of [...wartende]) lehneAb()
          }, WORD_SCHREIBEN_ZEITGRENZE_MS)
          const ende = () => {
            clearTimeout(timer)
            if (zeitueberschritten) haengenderAuftrag = false
            frei()
          }
          new Promise<T>(res => res(Word.run(context => mitAenderungsverfolgung(context, () => schreiben(context)))))
            .then(
              wert => {
                if (!zeitueberschritten) resolve(wert)
              },
              fehler => {
                if (!zeitueberschritten) reject(fehler)
              },
            )
            .finally(ende)
        }),
    )
  })
}
