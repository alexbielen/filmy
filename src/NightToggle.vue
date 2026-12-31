<script setup lang="ts">
import { night, toggleNight } from './theme.ts'
</script>

<template>
  <button type="button" role="switch" :aria-checked="night" aria-label="Night mode" title="Night mode" @click="toggleNight">
    <svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true">
      <g v-if="night" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round">
        <circle cx="12" cy="12" r="4" fill="currentColor" />
        <path d="M12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M5.3 18.7l1.4-1.4M17.3 6.7l1.4-1.4" />
      </g>
      <path v-else fill="currentColor" d="M20.5 14.6A8.8 8.8 0 0 1 9.4 3.5a8.8 8.8 0 1 0 11.1 11.1z" />
    </svg>
  </button>
</template>

<style scoped>
button {
  display: grid; flex: none; place-items: center; width: 44px; height: 44px; margin: -6px -10px 0 0; padding: 0;
  border: 0; border-radius: 50%; background: none; color: var(--ink); cursor: pointer;
}
button:hover { background: var(--hover); }
</style>
