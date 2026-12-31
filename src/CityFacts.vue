<script setup lang="ts">
import { computed } from 'vue'
import { count, monthName, oneDecimal } from './format.ts'
import type { Stats } from './types.ts'

const { stats } = defineProps<{ stats: Stats }>()
const perMonth = computed(() => stats.city.medianTotal / stats.months.length)
</script>

<template>
  <section class="city">
    <p>
      The median New York zip code gets <strong>{{ count(perMonth * 12) }} film shoots a year</strong>.
      <template v-if="stats.city.medianHours !== null">
        The median film shoot lasts {{ oneDecimal(stats.city.medianHours) }} hours.
      </template>
    </p>
    <p>
      The map shows {{ stats.mapped.toLocaleString() }} film shoots from {{ monthName(stats.months[0]) }} to
      {{ monthName(stats.months.at(-1)!) }}. Enter a zip code or click one on the map to see its numbers.
    </p>
  </section>
</template>

<style scoped>
.city { display: grid; gap: 12px; margin-top: 24px; font-size: 1.125rem; }
strong { font-weight: 800; }
</style>
