/**
 * Settings Form - Provides a reactive settings object initialized from localStorage
 */

import { Ref, ref, watch } from 'vue'

import { leseOwuiToken, owuiSitzungZaehler } from '@/api/openwebuiAuth'

import { localStorageKey } from './enum'
import { Setting_Names, SettingNames, settingPreset } from './settingPreset'

type SettingForm = {
  [K in SettingNames]: (typeof settingPreset)[K]['defaultValue']
}

type SettingValue = string | number | string[]

const VOREINSTELLUNG_KEY = 'voreinstellungStand'

/**
 * Bis 30.12.2026 waren OpenAI und http://localhost:3010 voreingestellt, ohne im Speicher zu stehen. Wer damit schon einen
 * Key hinterlegt hat, behaelt dieses Ziel: Key und Dokumenttext duerfen nicht still an die neue Voreinstellung gehen.
 * Laeuft einmal beim ersten Laden; spaeter eingetragene Keys gehoeren zur neuen Voreinstellung.
 */
function alteVoreinstellungFestschreiben(): void {
  if (localStorage.getItem(VOREINSTELLUNG_KEY)) return
  const hat = (key: string) => !!localStorage.getItem(key)
  if (hat(localStorageKey.apiKey) && !hat(localStorageKey.api)) {
    localStorage.setItem(localStorageKey.api, 'official')
  }
  if (
    (hat(localStorageKey.openwebuiAPIKey) || hat(localStorageKey.openwebuiJWTToken)) &&
    !hat(localStorageKey.openwebuiURL)
  ) {
    localStorage.setItem(localStorageKey.openwebuiURL, 'http://localhost:3010')
  }
  localStorage.setItem(VOREINSTELLUNG_KEY, '2')
}

function initializeSettings(): Record<string, SettingValue> {
  alteVoreinstellungFestschreiben()
  const settings: Record<string, SettingValue> = {}

  for (const key of Setting_Names) {
    const preset = settingPreset[key]

    if (preset.getFunc) {
      settings[key] = preset.getFunc()
    } else {
      const storageKey = preset.saveKey || key
      const storedValue = localStorage.getItem(storageKey)
      settings[key] = storedValue ?? preset.defaultValue
    }
  }

  return settings
}

/** Liest alle Einstellungen frisch aus localStorage (ohne Effekte; auch fuer das Neuladen bei keep-alive). */
export function leseSettingForm(): SettingForm {
  return initializeSettings() as SettingForm
}

/**
 * Returns a reactive ref containing all settings, initialized from localStorage.
 * Nur im setup aufrufen (legt einen watch an); zum Neuladen leseSettingForm() nutzen.
 */
function useSettingForm() {
  const form = ref(leseSettingForm()) as Ref<SettingForm>
  // Anmelden, Abmelden und abgelaufene Sitzung aendern das Token in localStorage; jede Seite haelt eine eigene Kopie
  // (HomePage liegt unter keep-alive) und zieht es hier nach. Der Watcher schreibt in form.value, also auch in ein
  // spaeter per form.value = leseSettingForm() eingesetztes Objekt.
  watch(owuiSitzungZaehler, () => {
    form.value.openwebuiAPIKey = leseOwuiToken()
  })
  return form
}

export default useSettingForm
