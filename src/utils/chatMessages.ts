import { BaseMessage, SystemMessage } from '@langchain/core/messages'

/**
 * Nachrichten fuer einen Modellaufruf (Upstream #126): genau eine Systemnachricht zuerst, danach der ganze
 * Verlauf. Alte Systemnachrichten und leere Antworten (abgebrochene/fehlgeschlagene Laeufe) fallen weg, weil
 * manche Anbieter leere Assistant-Nachrichten ablehnen.
 */
export function buildChatMessages(systemPrompt: string, history: BaseMessage[]): BaseMessage[] {
  const verlauf = history.filter(m => m.getType() !== 'system' && !(m.getType() === 'ai' && m.content === ''))
  return [new SystemMessage(systemPrompt), ...verlauf]
}
