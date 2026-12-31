<script setup lang="ts">
import { computed, defineAsyncComponent, nextTick, ref, shallowRef, useTemplateRef } from 'vue'
import CityFacts from './CityFacts.vue'
import { asShown, count, oneDecimal } from './format.ts'
import { typeInfo } from './permitTypes.ts'
import { summarize } from './stats.ts'
import TypeFilter from './TypeFilter.vue'
import type { Dataset } from './types.ts'
import { cleanZip, compareToCity, findZip } from './zip.ts'
import ZipFacts from './ZipFacts.vue'

const ShootMap = defineAsyncComponent(() => import('./ShootMap.vue'))

const data = shallowRef<Dataset>()
const types = ref<number[]>([])
const failed = ref(false)
const input = ref('')
const error = ref('')
const selected = ref<{ zip: string; entered: string }>()
const panel = useTemplateRef('panel')
const zipField = useTemplateRef('zipField')

const stats = computed(() => data.value && summarize(data.value, new Set(types.value)))
const zipStats = computed(() => selected.value && stats.value?.zips[selected.value.zip])

/** One sentence for screen readers when the numbers change, instead of reading out the whole panel. */
const announcement = computed(() => {
  if (!stats.value || !types.value.length || error.value) return ''
  if (!selected.value || !zipStats.value) {
    return `Showing all of New York City: ${stats.value.mapped.toLocaleString()} film shoots on the map.`
  }
  const { perYear, cityPerYear } = compareToCity(zipStats.value, stats.value)
  const difference = asShown(perYear) - asShown(cityPerYear)
  const versus = count(Math.abs(difference)) === '0'
    ? 'the same as the median zip code'
    : `${count(Math.abs(difference))} ${difference > 0 ? 'more' : 'fewer'} than the median zip code`
  return `${selected.value.entered}, ${zipStats.value.borough}: about ${count(perYear)} film shoots per year, `
    + `${versus}. Rank ${zipStats.value.rank} of ${Object.keys(stats.value.zips).length}.`
})

/** The map's main message in words, for people who can't see it. */
const mapSummary = computed(() => {
  if (!stats.value || !types.value.length) return ''
  const busiest = Object.entries(stats.value.zips).sort(([, a], [, b]) => b.total - a.total).slice(0, 5)
  const list = busiest.map(([zip, z]) => `${zip} in ${z.borough} with ${oneDecimal(z.total)}`)
  return `The busiest zip codes are ${list.slice(0, -1).join(', ')} and ${list.at(-1)} film shoots. `
    + 'Enter a zip code in the zip code field to hear its numbers.'
})

fetch(`${import.meta.env.BASE_URL}data/permits.json`)
  .then((r) => (r.ok ? r.json() : Promise.reject(r.status)))
  .then((d: Dataset) => {
    types.value = d.types.map((_, i) => i)
    data.value = d
  })
  .catch(() => (failed.value = true))

function onInput(e: Event) {
  const field = e.target as HTMLInputElement
  // Set the field directly too: Vue won't re-render if only a rejected character changed.
  field.value = input.value = cleanZip(field.value)
}

function lookUp() {
  if (!data.value) return
  const found = findZip(input.value, data.value)
  // Clear any earlier result, so a mistyped zip never sits above another zip's numbers.
  selected.value = 'zip' in found ? found : undefined
  error.value = 'error' in found ? found.error : ''
  if (error.value) zipField.value?.focus()
}

async function pickFromMap(zip: string) {
  input.value = zip
  lookUp()
  await nextTick()
  // On phones the panel sits above the map, so bring the answer into view.
  if (matchMedia('(max-width: 800px)').matches) panel.value?.scrollIntoView({
      behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth',
    })
}

function clear() {
  selected.value = undefined
  input.value = ''
  error.value = ''
  // The Clear button is about to disappear, so give keyboard focus somewhere to go.
  zipField.value?.focus()
}
</script>

<template>
  <div class="layout">
    <main ref="panel" class="panel">
      <h1>How often does your neighborhood get filmed?</h1>

      <form novalidate @submit.prevent="lookUp">
        <label for="zip">Your zip code</label>
        <div class="field">
          <input
            id="zip" ref="zipField" :value="input" inputmode="numeric" autocomplete="postal-code" @input="onInput"
            :aria-invalid="!!error" :aria-describedby="error ? 'zip-error' : undefined"
          />
          <button type="submit" :disabled="!data">Look up</button>
        </div>
        <p id="zip-error" class="error" role="alert">{{ error }}</p>
      </form>

      <p v-if="failed" role="alert">The permit numbers didn't load. Reload the page to try again.</p>
      <p class="sr-only" role="status">{{ announcement }}</p>
      <TypeFilter v-if="data" v-model="types" :data="data" />
      <p v-if="data && !types.length" class="empty">Choose at least one permit type to see its numbers.</p>
      <div v-else-if="stats">
        <ZipFacts
          v-if="selected && zipStats" :key="selected.entered" :zip="selected.zip" :entered="selected.entered"
          :data="zipStats" :stats="stats" @clear="clear"
        />
        <CityFacts v-else :stats="stats" />
      </div>

      <details v-if="stats" class="method">
        <summary>How this is counted</summary>
        <p>
          The numbers come from
          <a href="https://data.cityofnewyork.us/City-Government/Film-Permits/tg4x-b46p">NYC's film permit records</a>.
          Each permit counts as one shoot. Theater load-ins are left out, since nothing is being filmed.
          A permit that covers several zip codes counts once in each, unless its streets are all over a mile from
          that zip.
        </p>
        <ul>
          <li v-for="type in data!.types" :key="type">
            <b>{{ typeInfo(type).label }}:</b> {{ typeInfo(type).description }}
          </li>
        </ul>
        <p>
          We compare with the median, the middle value when everything is lined up in order, because a few extremes
          distort an average. A handful of zip codes get hundreds of shoots a year while most get only a few, so an
          average would make most neighborhoods look quiet. Lengths work the same way: a few permits run for
          a week or more, but most last less than a day. The median zip is the middle one of all
          {{ Object.keys(stats.zips).length }} zip code areas.
        </p>
        <p>
          Length runs from a permit's start time to its end time, which includes setup and cleanup.
          Permits with missing or impossible times are left out of it.
        </p>
        <p>
          The map spreads each permit evenly over the blocks where it held parking.
          {{ (stats.permits - stats.mapped).toLocaleString() }} of {{ stats.permits.toLocaleString() }}
          permits couldn't be matched to a street, so they aren't on the map.
        </p>
      </details>
    </main>
    <ShootMap class="map" :selected="selected?.zip" :types="types" :summary="mapSummary" @pick="pickFromMap" />
  </div>
</template>

<style scoped>
.layout { display: grid; grid-template-columns: minmax(360px, 420px) minmax(0, 1fr); height: 100dvh; }
.panel { overflow-y: auto; padding: 28px 28px 32px; background: var(--notice); }
h1 { font-size: 2rem; font-weight: 900; line-height: 1.05; letter-spacing: -0.02em; text-wrap: balance; }
form { margin-top: 24px; }
label { display: block; margin-bottom: 6px; font-weight: 700; }
.field { display: flex; gap: 8px; }
input {
  flex: 1; min-width: 0; height: 48px; padding: 4px 12px 0; border: 2px solid var(--ink); border-radius: 4px;
  background: var(--paper); font-size: 1.25rem; font-weight: 700; font-variant-numeric: tabular-nums;
}
button[type='submit'] {
  height: 48px; padding: 3px 20px 0; border: 0; border-radius: 4px; background: var(--ink); color: var(--notice);
  font-weight: 800; cursor: pointer;
}
button[type='submit']:hover { background: #3a3617; }
button[type='submit']:disabled { opacity: 0.6; cursor: default; }
.error { font-weight: 700; }
.error:not(:empty) { margin-top: 8px; }
.empty { margin-top: 24px; font-size: 1.125rem; }
.method { margin-top: 28px; padding-top: 14px; border-top: 1px solid var(--notice-rule); font-size: 0.9375rem; }
.method summary { padding: 4px 0; font-weight: 700; cursor: pointer; }
.method p { margin-top: 10px; }
.method ul { display: grid; gap: 4px; margin: 10px 0 0; padding-left: 18px; }
.method a { color: inherit; }
@media (max-width: 800px) {
  .layout { display: block; height: auto; }
  .panel { padding: 24px 20px; overflow: visible; }
  .map { height: 80svh; }
}
</style>
