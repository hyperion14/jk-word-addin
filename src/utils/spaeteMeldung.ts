import { logDiagnostic } from './diagnostics'

/**
 * Zeigt eine i18n-Meldung und laedt '@/i18n' und './message' erst bei Bedarf: '@/i18n' liest beim Import
 * localStorage, './message' zieht eine Vue-Komponente. Statisch importiert braeuchte jede Datei, die das Modul
 * laedt (auch Node-Tests), beides. Scheitert die Anzeige, wird nur ohne Inhalt protokolliert.
 */
export async function spaeteMeldung(art: 'error' | 'warning', schluessel: string, dauer?: number): Promise<void> {
  try {
    const [{ i18n }, { message }] = await Promise.all([import('@/i18n'), import('./message')])
    const text = i18n.global.t(schluessel)
    if (dauer === undefined) message[art](text)
    else message[art](text, dauer)
  } catch (error) {
    logDiagnostic('warn', '[UI] Meldung nicht anzeigbar', { error, schluessel })
  }
}
