import 'element-plus/dist/index.css'

import ElementUI from 'element-plus'
import { createApp } from 'vue'

import App from './App.vue'
import { i18n } from './i18n'
import router from './router'
import { logDiagnostic } from './utils/diagnostics'

window.Office.onReady(() => {
  const app = createApp(App)
  // Vues Standard-Handler gibt Komponenten-Zustand und SDK-Nutzlasten (Keys, Prompts) in die Konsole aus.
  app.config.errorHandler = error => logDiagnostic('error', '[App] Unhandled error', { error })
  const debounce = (fn: (...args: any[]) => void, delay?: number) => {
    let timer: number | null = null
    return function (this: unknown, ...args: any[]) {
      const context = this

      if (timer !== null) clearTimeout(timer)
      timer = window.setTimeout(() => {
        fn.apply(context, args)
      }, delay)
    }
  }

  const _ResizeObserver = window.ResizeObserver
  window.ResizeObserver = class ResizeObserver extends _ResizeObserver {
    constructor(callback: ResizeObserverCallback) {
      callback = debounce(callback, 16)
      super(callback)
    }
  }
  app.use(i18n)
  app.use(router)
  app.use(ElementUI)
  app.mount('#app')
})
