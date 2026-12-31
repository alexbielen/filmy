<script setup lang="ts">
import { computed, ref } from 'vue'
import { monthName, oneDecimal } from './format.ts'

const { months, values, average, noun } = defineProps<{ months: string[]; values: number[]; average: number; noun: string }>()

const title = computed(() => `${noun[0].toUpperCase()}${noun.slice(1)}s each month`)

const W = 364
const H = 132
const LEFT = 28
const TOP = 8
const BASE = 110

const top = computed(() => {
  const max = Math.max(...values, 1)
  const unit = 10 ** Math.floor(Math.log10(max))
  return [1, 2, 3, 4, 5, 6, 8, 10].map((m) => m * unit).find((n) => n >= max)!
})
const slot = computed(() => (W - LEFT) / months.length)
const y = (v: number) => BASE - (v / top.value) * (BASE - TOP)
/** Column with a rounded top and a square foot. */
function column(i: number, v: number) {
  const w = Math.min(24, slot.value - 2)
  const x = LEFT + i * slot.value + 1
  const r = Math.min(4, w / 2, BASE - y(v))
  return `M${x} ${BASE}V${y(v) + r}q0 ${-r} ${r} ${-r}h${w - 2 * r}q${r} 0 ${r} ${r}V${BASE}z`
}
const years = computed(() => months.flatMap((m, i) => (m.endsWith('-01') ? [{ year: m.slice(0, 4), x: LEFT + i * slot.value + 1 }] : [])))

const active = ref<number>()
function onKey(e: KeyboardEvent) {
  const step = { ArrowLeft: -1, ArrowRight: 1 }[e.key]
  if (!step) return
  e.preventDefault()
  active.value = Math.min(months.length - 1, Math.max(0, (active.value ?? (step > 0 ? -1 : months.length)) + step))
}
const readout = computed(() => {
  const i = active.value
  return i === undefined ? '' : `${values[i]} in ${monthName(months[i])}`
})
</script>

<template>
  <figure>
    <figcaption>
      <span class="title">{{ title }}</span>
      <span class="readout" aria-live="polite">
        <template v-if="readout">{{ readout }}</template>
        <template v-else><span class="dash" aria-hidden="true" /> average {{ oneDecimal(average) }}</template>
      </span>
    </figcaption>
    <svg
      :viewBox="`0 0 ${W} ${H}`" role="img" tabindex="0"
      :aria-label="`Column chart of ${noun}s each month from ${monthName(months[0])} to ${monthName(months.at(-1)!)}. Use the arrow keys to read each month.`"
      @keydown="onKey" @pointerleave="active = undefined" @blur="active = undefined"
    >
      <g class="grid">
        <line :x1="LEFT" :x2="W" :y1="TOP" :y2="TOP" />
        <text :x="LEFT - 6" :y="TOP + 4" text-anchor="end">{{ top }}</text>
        <text :x="LEFT - 6" :y="BASE + 1" text-anchor="end">0</text>
        <text v-for="t in years" :key="t.year" :x="t.x" :y="H - 6">{{ t.year }}</text>
      </g>
      <template v-for="(v, i) in values" :key="months[i]">
        <path v-if="v" :d="column(i, v)" :class="{ active: i === active }" />
        <rect
          :x="LEFT + i * slot" y="0" :width="slot" :height="BASE" fill="transparent"
          @pointerenter="active = i" @pointerdown="active = i"
        />
      </template>
      <line class="base" :x1="LEFT" :x2="W" :y1="BASE" :y2="BASE" />
      <line class="average" :x1="LEFT" :x2="W" :y1="y(average)" :y2="y(average)" />
    </svg>
    <details>
      <summary>Show as a table</summary>
      <div class="scroll" tabindex="0" role="region" :aria-label="title">
        <table>
          <thead><tr><th scope="col">Month</th><th scope="col">Number</th></tr></thead>
          <tbody>
            <tr v-for="(v, i) in values" :key="months[i]"><th scope="row">{{ monthName(months[i]) }}</th><td>{{ v }}</td></tr>
          </tbody>
        </table>
      </div>
    </details>
  </figure>
</template>

<style scoped>
figure { margin: 4px 0 0; }
figcaption { display: flex; justify-content: space-between; margin-bottom: 8px; font-size: 0.875rem; }
.title { font-weight: 700; }
.dash { display: inline-block; width: 18px; margin-right: 4px; border-top: 1.5px dashed var(--hot); vertical-align: middle; }
svg { display: block; width: 100%; }
text { font-size: 12px; fill: var(--ink-soft); font-variant-numeric: tabular-nums; }
path { fill: var(--ink); }
path.active { fill: var(--hot); }
.grid line { stroke: var(--notice-rule); }
.base { stroke: var(--ink); }
.average { stroke: var(--hot); stroke-width: 1.5; stroke-dasharray: 6 4; pointer-events: none; }
rect { touch-action: pan-y; }
details { margin-top: 8px; font-size: 0.875rem; }
summary { cursor: pointer; }
.scroll { max-height: 220px; margin-top: 8px; overflow-y: auto; }
table { width: 100%; border-collapse: collapse; }
th, td { padding: 4px 0; border-bottom: 1px solid var(--notice-rule); text-align: left; font-weight: 400; }
td, th:last-child:not([scope='row']) { text-align: right; font-variant-numeric: tabular-nums; }
thead th { font-weight: 700; }
</style>
