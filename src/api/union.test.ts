import { AIMessage, BaseMessage, HumanMessage } from '@langchain/core/messages'
import { describe, expect, it, vi } from 'vitest'
import { ref } from 'vue'

import { buildChatMessages } from '@/utils/chatMessages'

import { getAgentResponse, getChatResponse } from './union'

// Ollama-Provider durch ein Fake-Modell ersetzen, das jede Eingabe aufzeichnet.
const aufnahme = vi.hoisted(() => ({ calls: [] as unknown[][] }))
vi.mock('@langchain/ollama', async () => {
  const { FakeListChatModel } = await import('@langchain/core/utils/testing')
  class RecordingModel extends FakeListChatModel {
    constructor() {
      super({ responses: ['Antwort'] })
    }
    async _generate(messages: never, ...rest: never[]) {
      aufnahme.calls.push(messages)
      return (super._generate as any)(messages, ...rest)
    }
    async *_streamResponseChunks(messages: never, ...rest: never[]) {
      aufnahme.calls.push(messages)
      yield* (super._streamResponseChunks as any)(messages, ...rest)
    }
    bindTools() {
      return this
    }
  }
  return { ChatOllama: RecordingModel }
})

type Runner = typeof getChatResponse | typeof getAgentResponse

// Bildet processChat (HomePage.vue) nach: Nutzer-Nachricht in den Verlauf, Nachrichten bauen, Antwort anhaengen.
async function zweiRunden(run: Runner) {
  const history: BaseMessage[] = []
  const threadId = `t-${Math.random()}`
  for (const frage of ['Frage eins', 'Frage zwei']) {
    history.push(new HumanMessage(frage))
    const messages = buildChatMessages('SYSTEM', history)
    history.push(new AIMessage(''))
    await run({
      provider: 'ollama',
      ollamaModel: 'fake',
      messages,
      tools: [],
      threadId,
      result: ref(''),
      errorIssue: ref(false),
      loading: ref(true),
      onStream: (text: string) => {
        history[history.length - 1] = new AIMessage(text)
      },
    } as never)
  }
  return aufnahme.calls.at(-1)!.map(m => `${(m as BaseMessage).getType()}:${(m as BaseMessage).content}`)
}

describe('Verlauf und Systemnachricht (Upstream #126)', () => {
  it('Chat-Modus: zweite Runde schickt System zuerst und den ganzen Verlauf', async () => {
    expect(await zweiRunden(getChatResponse)).toEqual([
      'system:SYSTEM',
      'human:Frage eins',
      'ai:Antwort',
      'human:Frage zwei',
    ])
  })

  it('Agent-Modus: genau eine Systemnachricht, zuerst, kein doppelter Verlauf', async () => {
    expect(await zweiRunden(getAgentResponse)).toEqual([
      'system:SYSTEM',
      'human:Frage eins',
      'ai:Antwort',
      'human:Frage zwei',
    ])
  })

  it('buildChatMessages laesst alte Systemnachrichten und leere Antworten weg', () => {
    const msgs = buildChatMessages('NEU', [new HumanMessage('a'), new AIMessage(''), new HumanMessage('b')])
    expect(msgs.map(m => `${m.getType()}:${m.content}`)).toEqual(['system:NEU', 'human:a', 'human:b'])
  })
})
