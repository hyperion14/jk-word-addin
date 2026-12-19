/* eslint-disable vue/one-component-per-file -- Test-Wurzel und Platzhalter-Seite gehoeren zum Aufbau */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { type Component, createRenderer, defineComponent, h, KeepAlive, nextTick, ref } from 'vue'
import { routerKey } from 'vue-router'

// HomePage liegt in App.vue unter <keep-alive>. Nach dem Ruecksprung aus den Einstellungen muss die Modell-Liste
// den neuen Stand aus localStorage zeigen (abgerufene OWUI-Modelle, eigene Modelle), ohne Provider-Wechsel.
// Kein jsdom im Projekt: ein kleiner Renderer baut den Baum als einfache Objekte.

interface Knoten {
  tag: string
  text: string
  kinder: Knoten[]
  eltern: Knoten | null
  props: Record<string, unknown>
  value?: unknown
  _value?: unknown
  readonly options: Knoten[]
  addEventListener: () => void
  removeEventListener: () => void
}

function knoten(tag: string, text = ''): Knoten {
  return {
    tag,
    text,
    kinder: [],
    eltern: null,
    props: {},
    get options() {
      return alle(this, 'option')
    },
    addEventListener() {},
    removeEventListener() {},
  }
}

function entfernen(k: Knoten) {
  if (!k.eltern) return
  k.eltern.kinder.splice(k.eltern.kinder.indexOf(k), 1)
  k.eltern = null
}

function alle(wurzel: Knoten, tag: string): Knoten[] {
  return wurzel.kinder.flatMap(k => [...(k.tag === tag ? [k] : []), ...alle(k, tag)])
}

function text(k: Knoten): string {
  return k.tag === '#text' ? k.text : k.kinder.map(text).join('')
}

const { createApp } = createRenderer<Knoten, Knoten>({
  createElement: tag => knoten(tag),
  createText: t => knoten('#text', t),
  createComment: t => knoten('#comment', t),
  setText: (k, t) => {
    k.text = t
  },
  setElementText: (k, t) => {
    k.kinder.forEach(c => (c.eltern = null))
    k.kinder = []
    if (t) {
      const neu = knoten('#text', t)
      neu.eltern = k
      k.kinder.push(neu)
    }
  },
  insert: (kind, eltern, anker) => {
    entfernen(kind)
    const i = anker ? eltern.kinder.indexOf(anker) : -1
    eltern.kinder.splice(i < 0 ? eltern.kinder.length : i, 0, kind)
    kind.eltern = eltern
  },
  remove: entfernen,
  parentNode: k => k.eltern,
  nextSibling: k => (k.eltern ? (k.eltern.kinder[k.eltern.kinder.indexOf(k) + 1] ?? null) : null),
  patchProp: (k, key, _alt, neu) => {
    k.props[key] = neu
    if (key === 'value') k._value = k.value = neu
  },
})

let data: Map<string, string>

beforeEach(() => {
  data = new Map()
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => data.set(k, String(v)),
    removeItem: (k: string) => data.delete(k),
  })
})

afterEach(() => {
  vi.unstubAllGlobals()
})

async function ruhe() {
  for (let i = 0; i < 3; i++) await nextTick()
}

describe('HomePage unter keep-alive: Modell-Liste nach Rueckkehr aus den Einstellungen', () => {
  it('zeigt bei der Aktivierung die neu gespeicherten OWUI- und eigenen Modelle', async () => {
    data.set('api', 'openwebui')
    data.set('localLanguage', 'en')
    data.set('openwebuiFetchedModels', JSON.stringify(['alt-modell']))

    const { default: HomePage } = (await import('@/pages/HomePage.vue')) as { default: Component }
    const { i18n } = await import('@/i18n')

    const homeSichtbar = ref(true)
    const Einstellungen = defineComponent({ name: 'SettingsPage', render: () => h('div', 'Einstellungen') })
    const Wurzel = defineComponent({
      render: () => h(KeepAlive, { include: 'HomePage' }, [homeSichtbar.value ? h(HomePage) : h(Einstellungen)]),
    })

    const wurzel = knoten('root')
    const app = createApp(Wurzel)
    app.use(i18n)
    app.provide(routerKey, { push: () => {} } as never)
    app.mount(wurzel)
    await ruhe()

    // Letztes <select> der Seite ist die Modell-Auswahl (vor ihr: Prompt- und Provider-Auswahl).
    const modellListe = () => alle(alle(wurzel, 'select').at(-1)!, 'option').map(o => text(o).trim())
    const instanz = () => (alle(wurzel, 'div')[0] as unknown as { __vueParentComponent: unknown }).__vueParentComponent

    expect(modellListe()).toEqual(['alt-modell'])
    const ersteInstanz = instanz()
    expect(ersteInstanz).toBeDefined()

    // In die Einstellungen: dort Modelle abrufen und ein eigenes Modell anlegen.
    homeSichtbar.value = false
    await ruhe()
    expect(text(wurzel)).toBe('Einstellungen')
    data.set('openwebuiFetchedModels', JSON.stringify(['neu-1', 'neu-2']))
    data.set('openwebuiCustomModels', JSON.stringify(['eigenes']))

    // Zurueck: dieselbe Instanz wird aktiviert (keep-alive), die Liste muss den neuen Stand zeigen.
    homeSichtbar.value = true
    await ruhe()
    expect(instanz()).toBe(ersteInstanz)
    expect(modellListe()).toEqual(['neu-1', 'neu-2', 'eigenes'])

    app.unmount()
  })

  // Bisher legte reloadSettings (useSettingForm) bei jeder Aktivierung einen neuen watch im Scope der Seite an.
  it('mehrfaches Aktivieren haelt die Zahl der Effekte; Abmelden leert das Token der aktuellen Kopie', async () => {
    data.set('api', 'openwebui')
    data.set('localLanguage', 'en')
    data.set('openwebuiAPIKey', 'jwt-alt')

    const { default: HomePage } = (await import('@/pages/HomePage.vue')) as { default: Component }
    const { i18n } = await import('@/i18n')
    const { abmelden } = await import('@/api/openwebuiAuth')

    const homeSichtbar = ref(true)
    const Einstellungen = defineComponent({ name: 'SettingsPage', render: () => h('div', 'Einstellungen') })
    const Wurzel = defineComponent({
      render: () => h(KeepAlive, { include: 'HomePage' }, [homeSichtbar.value ? h(HomePage) : h(Einstellungen)]),
    })
    const wurzel = knoten('root')
    const app = createApp(Wurzel)
    app.use(i18n)
    app.provide(routerKey, { push: () => {} } as never)
    app.mount(wurzel)
    await ruhe()

    const instanz = (alle(wurzel, 'div')[0] as unknown as { __vueParentComponent: any }).__vueParentComponent
    const effekte = () => instanz.scope.effects.length
    const token = () => instanz.setupState.settingForm.openwebuiAPIKey
    expect(token()).toBe('jwt-alt')
    const anfang = effekte()

    for (let i = 0; i < 4; i++) {
      homeSichtbar.value = false
      await ruhe()
      homeSichtbar.value = true
      await ruhe()
    }
    expect(effekte()).toBe(anfang)

    // Nach dem Ruecksprung (neue Kopie) zieht der eine watch das leere Token nach.
    data.delete('openwebuiAPIKey')
    abmelden()
    await ruhe()
    expect(token()).toBe('')

    app.unmount()
  })
})
