<script setup lang="ts">
import { computed } from 'vue'
import { asShown, count, monthName, oneDecimal, ordinal } from './format.ts'
import MonthlyChart from './MonthlyChart.vue'
import type { Stats, ZipStats } from './types.ts'
import { compareToCity } from './zip.ts'

const { zip, entered, data, stats, noun } = defineProps<{ zip: string; entered: string; data: ZipStats; stats: Stats; noun: string }>()
defineEmits<{ clear: [] }>()

const c = computed(() => compareToCity(data, stats))
const difference = computed(() => asShown(c.value.perYear) - asShown(c.value.cityPerYear))
const plural = (n: string) => (n === '1' ? noun : `${noun}s`)
</script>

<template>
  <section class="facts">
    <div class="heading">
      <h2>{{ entered }}, {{ data.borough }}</h2>
      <button type="button" @click="$emit('clear')">Clear</button>
    </div>
    <p v-if="zip !== entered">Counted together with neighboring {{ zip }}.</p>

    <p v-if="count(Math.abs(difference)) === '0'" class="hero">
      <span class="number">{{ count(c.perYear) }}</span>
      {{ plural(count(c.perYear)) }} a year, the same as the median zip code
    </p>
    <p v-else class="hero">
      <span class="number">{{ count(Math.abs(difference)) }}</span>
      {{ difference > 0 ? 'more' : 'fewer' }} {{ plural(count(Math.abs(difference))) }} a year than the median zip code
    </p>

    <dl>
      <div>
        <dt>Per year</dt>
        <dd><b>{{ count(c.perYear) }}</b> {{ plural(count(c.perYear)) }}</dd>
        <dd class="note">Median zip {{ count(c.cityPerYear) }}</dd>
      </div>
      <div>
        <dt>Per month</dt>
        <dd><b>{{ oneDecimal(c.perMonth) }}</b> {{ plural(oneDecimal(c.perMonth)) }}</dd>
        <dd class="note">Median zip {{ oneDecimal(c.cityPerMonth) }}</dd>
      </div>
      <div>
        <dt>Median length</dt>
        <template v-if="data.medianHours !== null">
          <dd><b>{{ oneDecimal(data.medianHours) }}</b> hours</dd>
          <dd v-if="stats.city.medianHours !== null" class="note">City median {{ oneDecimal(stats.city.medianHours) }}</dd>
        </template>
        <dd v-else>No timed {{ noun }}s</dd>
      </div>
    </dl>

    <p v-if="data.total">
      {{ data.total.toLocaleString() }} {{ plural(String(data.total)) }} since {{ monthName(stats.months[0]) }}, the
      {{ data.rank === 1 ? 'most' : `${ordinal(data.rank)} most` }} of {{ Object.keys(stats.zips).length }} zip codes.
    </p>
    <p v-else>None since {{ monthName(stats.months[0]) }}.</p>

    <MonthlyChart v-if="data.total" :months="stats.months" :values="data.monthly" :average="c.perMonth" :noun="noun" />
  </section>
</template>

<style scoped>
.facts { display: grid; gap: 16px; margin-top: 24px; padding-top: 20px; border-top: 2px solid var(--ink); }
.heading { display: flex; align-items: baseline; justify-content: space-between; }
h2 { font-size: 1.125rem; font-weight: 700; }
.heading button {
  margin: -12px -8px; padding: 12px 8px; border: 0; background: none; text-decoration: underline; cursor: pointer;
}
.hero { font-size: 1.375rem; font-weight: 700; line-height: 1.2; text-wrap: balance; }
.number { display: block; font-size: 6rem; font-weight: 900; line-height: 0.95; letter-spacing: -0.04em; }
dl { display: grid; grid-template-columns: repeat(3, 1fr); gap: 12px; }
dt { font-size: 0.875rem; font-weight: 700; }
dd b { font-size: 1.5rem; font-weight: 800; }
.note { font-size: 0.875rem; color: var(--ink-soft); }
</style>
