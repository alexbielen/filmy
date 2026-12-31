<script setup lang="ts">
import { computed } from 'vue'
import { count, monthName, oneDecimal } from './format.ts'
import type { Stats } from './types.ts'

const { stats } = defineProps<{ stats: Stats; noun: string }>()
const perMonth = computed(() => stats.city.medianTotal / stats.months.length)
</script>

<template>
  <section class="city">
    <p>
      The median New York zip code gets <strong>{{ count(perMonth * 12) }} {{ noun }}s a year</strong>.
      <template v-if="stats.city.medianHours !== null">
        The median {{ noun }} lasts {{ oneDecimal(stats.city.medianHours) }} hours.
      </template>
    </p>
    <p>
      The map shows {{ stats.mapped.toLocaleString() }} permits from {{ monthName(stats.months[0]) }} to
      {{ monthName(stats.months.at(-1)!) }}. Click any zip code to see its numbers.
    </p>
  </section>
</template>

<style scoped>
.city { display: grid; gap: 12px; margin-top: 24px; font-size: 1.125rem; }
strong { font-weight: 800; }
</style>
