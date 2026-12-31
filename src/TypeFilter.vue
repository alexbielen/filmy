<script setup lang="ts">
import { computed } from 'vue'
import { typeLabel } from './permitTypes.ts'
import type { Dataset } from './types.ts'

const { data } = defineProps<{ data: Dataset }>()
const selected = defineModel<number[]>({ required: true })

const counts = computed(() => {
  const n = data.types.map(() => 0)
  for (const [type] of data.permits) n[type]++
  return n
})
</script>

<template>
  <fieldset>
    <legend>Permit types</legend>
    <label v-for="(type, i) in data.types" :key="type">
      <input v-model="selected" type="checkbox" :value="i" />
      <span>{{ typeLabel(type) }}</span>
      <span class="count">{{ counts[i].toLocaleString() }}</span>
    </label>
  </fieldset>
</template>

<style scoped>
fieldset { display: grid; grid-template-columns: 1fr 1fr; gap: 0 16px; margin: 20px 0 0; padding: 0; border: 0; }
legend { margin-bottom: 2px; padding: 0; font-weight: 700; }
label { display: flex; align-items: center; gap: 8px; min-height: 36px; font-size: 0.9375rem; cursor: pointer; }
input { flex: none; width: 18px; height: 18px; margin: -2px 0 0; accent-color: var(--ink); }
.count { margin-left: auto; color: var(--ink-soft); font-size: 0.875rem; font-variant-numeric: tabular-nums; }
</style>
