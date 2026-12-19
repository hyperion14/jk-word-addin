import { Ref } from 'vue'

import { logDiagnostic } from '@/utils/diagnostics'
import { spaeteMeldung } from '@/utils/spaeteMeldung'
import { wordSchreiben, WordSchreibenBlockiert, WordSchreibZeitueberschreitung } from '@/utils/trackChanges'
import { WordFormatter } from '@/utils/wordFormatter'

const EINFUEGEARTEN = ['replace', 'append', 'newLine']

/** Zeitueberschreitung und Blockade sind kein gewoehnlicher Fehlschlag: der Text kann noch kommen bzw. wurde nie gestartet. */
function meldungsSchluessel(error: unknown): 'insertUnclear' | 'wordWriteBusy' | 'insertFailed' {
  if (error instanceof WordSchreibZeitueberschreitung) return 'insertUnclear'
  if (error instanceof WordSchreibenBlockiert) return 'wordWriteBusy'
  return 'insertFailed'
}

export function insertResult(result: string, insertType: Ref): void {
  const art = insertType.value
  if (!EINFUEGEARTEN.includes(art)) return
  const paragraph = result
    .replace(/(\r\n|\n|\r)/g, '\n')
    .replace(/\n+/g, '\n')
    .split('\n')
  // replace/append: erste Zeile in bzw. hinter die Auswahl, die weiteren als Absaetze dahinter; newLine: alle als Absaetze.
  const ersterAbsatz = art === 'newLine' ? 0 : 1
  wordSchreiben(async context => {
    const range = context.document.getSelection()
    if (art !== 'newLine') range.insertText(paragraph[0], art === 'replace' ? 'Replace' : 'End')
    for (let i = paragraph.length - 1; i >= ersterAbsatz; i--) {
      range.insertParagraph(paragraph[i], 'After')
    }
    await context.sync()
  }).catch(error => {
    logDiagnostic('warn', '[Word] Einfuegen fehlgeschlagen', { error })
    // Der Nutzer soll nicht glauben, der Text stehe im Dokument; auch der Fallback von insertFormattedResult landet hier.
    void spaeteMeldung('error', meldungsSchluessel(error))
  })
}

export async function insertFormattedResult(result: string, insertType: Ref): Promise<void> {
  try {
    await WordFormatter.insertFormattedResult(result, insertType)
  } catch (error) {
    if (error instanceof WordSchreibZeitueberschreitung || error instanceof WordSchreibenBlockiert) {
      // Kein Fallback: der haengende Auftrag kann noch schreiben, der Text stuende sonst doppelt im Dokument.
      logDiagnostic('warn', '[Word] Formatted insertion timed out or blocked', { error })
      void spaeteMeldung('error', meldungsSchluessel(error))
      return
    }
    logDiagnostic('warn', '[Word] Formatted insertion failed, falling back to plain text', { error })
    insertResult(result, insertType)
  }
}
