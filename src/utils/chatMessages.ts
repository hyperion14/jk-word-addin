import { BaseMessage, SystemMessage } from '@langchain/core/messages'

/** Obergrenze fuer den an das Modell geschickten Verlauf (ohne Systemnachricht); die Anzeige in der UI bleibt voll. */
export const MAX_VERLAUF_NACHRICHTEN = 40
export const MAX_VERLAUF_ZEICHEN = 60_000

/** Zeichenzahl der Textinhalte; Content kann ein String oder eine Liste von Teilen sein, Nicht-Text zaehlt 0. */
function textLaenge(nachricht: BaseMessage): number {
  const inhalt: unknown = nachricht.content
  if (typeof inhalt === 'string') return inhalt.length
  if (!Array.isArray(inhalt)) return 0
  return inhalt.reduce((summe: number, teil: unknown) => {
    if (typeof teil === 'string') return summe + teil.length
    const text = (teil as { text?: unknown } | null)?.text
    return summe + (typeof text === 'string' ? text.length : 0)
  }, 0)
}

/**
 * Nachrichten fuer einen Modellaufruf (Upstream #126): genau eine Systemnachricht zuerst, danach der Verlauf. Alte
 * Systemnachrichten und leere Antworten (abgebrochene/fehlgeschlagene Laeufe) fallen weg, weil manche Anbieter leere
 * Assistant-Nachrichten ablehnen. Der Verlauf ist auf MAX_VERLAUF_NACHRICHTEN und MAX_VERLAUF_ZEICHEN begrenzt
 * (aelteste zuerst weg). Die neueste Nachricht bleibt immer, und der Verlauf beginnt mit einer Nutzer-Nachricht, weil
 * manche Anbieter Assistant- oder Tool-Nachrichten am Anfang ablehnen.
 */
export function buildChatMessages(systemPrompt: string, history: BaseMessage[]): BaseMessage[] {
  const verlauf = history.filter(m => m.getType() !== 'system' && !(m.getType() === 'ai' && m.content === ''))
  let zeichen = verlauf.reduce((summe, m) => summe + textLaenge(m), 0)
  let start = 0
  const entfernen = () => {
    zeichen -= textLaenge(verlauf[start])
    start++
  }
  while (
    start < verlauf.length - 1 &&
    (verlauf.length - start > MAX_VERLAUF_NACHRICHTEN || zeichen > MAX_VERLAUF_ZEICHEN)
  ) {
    entfernen()
  }
  while (start > 0 && start < verlauf.length - 1 && verlauf[start].getType() !== 'human') entfernen()
  return [new SystemMessage(systemPrompt), ...verlauf.slice(start)]
}
