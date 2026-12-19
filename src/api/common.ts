import { Ref } from 'vue'

import { logDiagnostic } from '@/utils/diagnostics'
import { wordSchreiben } from '@/utils/trackChanges'
import { WordFormatter } from '@/utils/wordFormatter'

const EINFUEGEARTEN = ['replace', 'append', 'newLine']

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
  }).catch(error => logDiagnostic('warn', '[Word] Einfuegen fehlgeschlagen', { error }))
}

export async function insertFormattedResult(result: string, insertType: Ref): Promise<void> {
  try {
    await WordFormatter.insertFormattedResult(result, insertType)
  } catch (error) {
    logDiagnostic('warn', '[Word] Formatted insertion failed, falling back to plain text', { error })
    insertResult(result, insertType)
  }
}
