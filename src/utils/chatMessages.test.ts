import { AIMessage, HumanMessage, SystemMessage, ToolMessage } from '@langchain/core/messages'
import { describe, expect, it } from 'vitest'

import { buildChatMessages, MAX_VERLAUF_NACHRICHTEN, MAX_VERLAUF_ZEICHEN } from './chatMessages'

function paare(anzahl: number, text = 'x') {
  return Array.from({ length: anzahl }, (_, i) => (i % 2 === 0 ? new HumanMessage(text) : new AIMessage(text)))
}

describe('buildChatMessages Begrenzung', () => {
  it('laesst einen kurzen Verlauf unveraendert', () => {
    const history = paare(5)
    const msgs = buildChatMessages('SYS', history)
    expect(msgs).toHaveLength(6)
    expect(msgs[0]).toBeInstanceOf(SystemMessage)
    expect(msgs.slice(1)).toEqual(history)
  })

  it('kuerzt auf die letzten Nachrichten, beginnt mit human und behaelt die neueste', () => {
    // 45 Nachrichten (human, ai, ..., human): die letzten 40 beginnen mit ai -> human-Anfang erzwingt 39.
    const history = paare(45).map((_m, i) => (i % 2 === 0 ? new HumanMessage(`h${i}`) : new AIMessage(`a${i}`)))
    const msgs = buildChatMessages('SYS', history)
    const verlauf = msgs.slice(1)
    expect(verlauf.length).toBeLessThanOrEqual(MAX_VERLAUF_NACHRICHTEN)
    expect(verlauf[0].getType()).toBe('human')
    expect(verlauf[verlauf.length - 1].content).toBe('h44')
    expect(msgs[0]).toBeInstanceOf(SystemMessage)
  })

  it('kuerzt nach Zeichen, aelteste zuerst', () => {
    const gross = 'y'.repeat(20_000)
    const history = [
      new HumanMessage('alt'),
      new AIMessage(gross),
      new HumanMessage(gross),
      new AIMessage(gross),
      new HumanMessage(gross),
    ]
    const verlauf = buildChatMessages('SYS', history).slice(1)
    const summe = verlauf.reduce((n, m) => n + (m.content as string).length, 0)
    expect(summe).toBeLessThanOrEqual(MAX_VERLAUF_ZEICHEN)
    expect(verlauf[0].getType()).toBe('human')
    expect(verlauf[verlauf.length - 1]).toBe(history[4])
    expect(verlauf).not.toContain(history[0])
  })

  it('behaelt die neueste Nachricht, auch wenn sie allein die Zeichengrenze reisst', () => {
    const history = [
      new HumanMessage('alt'),
      new AIMessage('antwort'),
      new HumanMessage('z'.repeat(MAX_VERLAUF_ZEICHEN + 1)),
    ]
    const verlauf = buildChatMessages('SYS', history).slice(1)
    expect(verlauf).toEqual([history[2]])
  })

  it('wirft verwaiste fuehrende Assistant- und Tool-Nachrichten nach dem Kuerzen weg', () => {
    const history = [
      new HumanMessage('a'.repeat(MAX_VERLAUF_ZEICHEN)),
      new AIMessage('b'),
      new ToolMessage({ content: 'c', tool_call_id: '1' }),
      new HumanMessage('frage'),
    ]
    const verlauf = buildChatMessages('SYS', history).slice(1)
    expect(verlauf.map(m => m.getType())).toEqual(['human'])
    expect(verlauf[0].content).toBe('frage')
  })

  it('ermittelt die Laenge bei Content-Parts (Array) robust', () => {
    const teile = [
      { type: 'text', text: 'w'.repeat(40_000) },
      { type: 'image_url', image_url: { url: 'data:x' } },
    ]
    const history = [
      new HumanMessage({ content: teile as never }),
      new AIMessage({ content: [{ type: 'text', text: 'v'.repeat(30_000) }] as never }),
      new HumanMessage('neu'),
    ]
    const verlauf = buildChatMessages('SYS', history).slice(1)
    expect(verlauf).toEqual([history[2]])
  })

  it('entfernt weiter alte Systemnachrichten und leere Antworten vor dem Kuerzen', () => {
    const history = [new SystemMessage('alt'), new HumanMessage('a'), new AIMessage(''), new HumanMessage('b')]
    const msgs = buildChatMessages('NEU', history)
    expect(msgs.map(m => m.content)).toEqual(['NEU', 'a', 'b'])
  })
})
