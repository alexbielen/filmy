<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { typeInfo } from './permitTypes.ts'
import type { Dataset } from './types.ts'

const { data } = defineProps<{ data: Dataset }>()
const selected = defineModel<number[]>({ required: true })

const rows = computed(() => {
  const n = data.types.map(() => 0)
  for (const [type] of data.permits) n[type]++
  return data.types.map((type, i) => ({ type, count: n[i], ...typeInfo(type) }))
})

// Escape hides an open explanation until the pointer or focus moves to another row.
const dismissed = ref(false)
const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') dismissed.value = true }
onMounted(() => addEventListener('keydown', onKey))
onBeforeUnmount(() => removeEventListener('keydown', onKey))
</script>

<template>
  <fieldset :class="{ dismissed }">
    <legend>Permit types</legend>
    <div v-for="(row, i) in rows" :key="row.type" class="row"
      @pointerenter="dismissed = false" @focusin="dismissed = false"
    >
      <label>
        <input
          v-model="selected" type="checkbox" :value="i"
          :aria-describedby="row.description ? `type-${i}` : undefined"
        />
        <span>{{ row.label }}</span>
        <span class="count">{{ row.count.toLocaleString() }}<span class="sr-only"> permits</span></span>
      </label>
      <p v-if="row.description" :id="`type-${i}`" role="tooltip">{{ row.description }}</p>
    </div>
  </fieldset>
</template>

<style scoped>
fieldset { margin: 20px 0 0; padding: 0; border: 0; }
legend { margin-bottom: 2px; padding: 0; font-weight: 700; }
.row { position: relative; }
label { display: flex; align-items: center; gap: 8px; min-height: 32px; font-size: 0.9375rem; cursor: pointer; }
input { flex: none; width: 18px; height: 18px; margin: -2px 0 0; accent-color: var(--button); }
.count { margin-left: auto; color: var(--ink-soft); font-size: 0.875rem; font-variant-numeric: tabular-nums; }
[role='tooltip'] {
  position: absolute; z-index: 1; top: 100%; left: 26px; max-width: 280px; padding: 8px 12px 6px; border-radius: 4px;
  background: var(--ink); color: var(--paper); font-size: 0.875rem; line-height: 1.35; visibility: hidden;
}
.row:has(input:focus-visible) [role='tooltip'] { visibility: visible; }
/* Touch screens have no hover; the same explanations are under "How this is counted". */
@media (hover: hover) {
  .row:hover [role='tooltip'] { visibility: visible; transition: visibility 0s 0.25s; }
  /* Don't cover the next row's tooltip with the focused one's. */
  fieldset:hover .row:not(:hover) [role='tooltip'] { visibility: hidden; }
}
fieldset.dismissed .row [role='tooltip'] { visibility: hidden; }
</style>
