<template>
  <div id="app">
    <!-- Upstream #146: HomePage beim Wechsel in die Einstellungen nicht zerstoeren (Chatverlauf bleibt).
         include muss den Komponentennamen treffen; bei <script setup> ist das der Dateiname. -->
    <router-view v-slot="{ Component }">
      <keep-alive include="HomePage">
        <component :is="Component" />
      </keep-alive>
    </router-view>
  </div>
</template>

<script lang="ts" setup></script>

<style>
#app {
  font-family: 'Segoe UI', Helvetica, Arial, sans-serif;
  -webkit-font-smoothing: antialiased;
  -moz-osx-font-smoothing: grayscale;
  text-align: center;
  color: #2c3e50;
}
</style>
