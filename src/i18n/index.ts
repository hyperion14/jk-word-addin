import { createI18n } from 'vue-i18n'

import { localStorageKey } from '@/utils/enum'

import de from './locales/de.json'
import en from './locales/en.json'
import zhCn from './locales/zh-cn.json'

const messages = {
  de,
  en,
  'zh-cn': zhCn,
}

export const i18n = createI18n({
  legacy: false,
  locale: localStorage.getItem(localStorageKey.localLanguage) || 'en',
  fallbackLocale: { de: ['en'], default: ['zh-cn'] },
  messages,
})
