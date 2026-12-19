<template>
  <div>
    <!-- Token vorhanden, aber nicht per Anmeldung (von Hand unter "Erweitert" eingetragen). Das Formular bleibt darunter
         sichtbar, damit man sich stattdessen anmelden kann; die Anmeldung ersetzt das Token. -->
    <template v-if="manuell">
      <div class="setting-item">
        <div class="setting-info">
          <label class="setting-label">{{ $t('owuiManualAccess') }}</label>
        </div>
        <div class="setting-control">
          <button class="add-button" style="white-space: nowrap" type="button" @click="abmelden">
            {{ $t('owuiRemove') }}
          </button>
        </div>
      </div>
      <div class="setting-divider" />
    </template>

    <!-- Nicht angemeldet: E-Mail und Passwort. Das Passwort bleibt ein lokales ref, nie in settingForm. -->
    <template v-if="!anzeige">
      <div class="setting-item">
        <div class="setting-info">
          <label class="setting-label">{{ $t('owuiEmailLabel') }}</label>
        </div>
        <div class="setting-control full-width">
          <input v-model="email" class="text-input" type="text" autocomplete="username" @keyup.enter="anmelden" />
        </div>
      </div>
      <div class="setting-divider" />
      <div class="setting-item">
        <div class="setting-info">
          <label class="setting-label">{{ $t('owuiPasswordLabel') }}</label>
        </div>
        <div class="setting-control full-width">
          <input
            v-model="passwort"
            class="text-input"
            type="password"
            autocomplete="current-password"
            @keyup.enter="anmelden"
          />
        </div>
      </div>
      <div class="setting-divider" />
      <div class="setting-item">
        <div class="setting-info">
          <small v-if="fehler" class="setting-hint" style="color: #cf222e">{{ $t(fehler) }}</small>
        </div>
        <div class="setting-control">
          <button
            class="add-button"
            style="white-space: nowrap"
            type="button"
            :disabled="laeuft || !email || !passwort"
            @click="anmelden"
          >
            {{ $t('owuiSignIn') }}
          </button>
        </div>
      </div>
    </template>

    <!-- Angemeldet -->
    <div v-else class="setting-item">
      <div class="setting-info">
        <label class="setting-label">{{ $t('owuiSignedInAs', { name: anzeige }) }}</label>
      </div>
      <div class="setting-control">
        <button class="add-button" style="white-space: nowrap" type="button" @click="abmelden">
          {{ $t('owuiSignOut') }}
        </button>
      </div>
    </div>
    <div class="setting-divider" />

    <details>
      <summary class="setting-label" style="cursor: pointer">{{ $t('owuiAdvanced') }}</summary>
      <slot name="advanced" :verwerfen="verwerfen" />
    </details>
    <div class="setting-divider" />
  </div>
</template>

<script setup lang="ts">
import { computed, ref, toRef, watch } from 'vue'

import {
  abmelden,
  anzeigeVerwerfen,
  bindungPruefen,
  leseOwuiAnzeige,
  owuiSitzungZaehler,
  useOwuiAnmeldung,
} from '@/api/openwebuiAuth'

// token: das Token-Feld der Seite (settingForm.openwebuiAPIKey), damit die Maske Eintippen und Loeschen unter
// "Erweitert" mitbekommt.
const props = defineProps<{ openwebuiUrl: string; token: string }>()

const { email, passwort, fehler, laeuft, anmelden } = useOwuiAnmeldung(toRef(props, 'openwebuiUrl'))

// Anderes Ziel als bei der Anmeldung: sofort still abmelden, bevor ein Timer das Token an die neue URL schickt.
watch(
  () => props.openwebuiUrl,
  url => void bindungPruefen(url),
)

const anzeige = ref(leseOwuiAnzeige())
watch(owuiSitzungZaehler, () => {
  anzeige.value = leseOwuiAnzeige()
})

const manuell = computed(() => !!props.token && !anzeige.value)

/** Token von Hand geaendert: die Anzeige "Angemeldet als ..." waere falsch. */
function verwerfen() {
  anzeigeVerwerfen()
  anzeige.value = ''
}
</script>
