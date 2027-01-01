<script setup lang="ts">
import { computed, defineAsyncComponent, nextTick, ref, shallowRef, useTemplateRef } from 'vue'
import CityFacts from './CityFacts.vue'
import { asShown, count, oneDecimal } from './format.ts'
import { typeInfo } from './permitTypes.ts'
import { summarize } from './stats.ts'
import NightToggle from './NightToggle.vue'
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
const zipField = useTemplateRef('zipField')
const map = useTemplateRef<{ showSelected: () => void }>('map')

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

/** Film shoots a year in each zip, for shading the map. */
const rates = computed(() => Object.fromEntries(Object.entries(stats.value?.zips ?? {})
  .map(([zip, z]) => [zip, (z.total / stats.value!.months.length) * 12])))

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

function submit() {
  const before = selected.value?.zip
  lookUp()
  // The map moves by itself to a new zip. For the same one, go back in case it was moved or zoomed.
  if (before && selected.value?.zip === before) map.value?.showSelected()
}

async function pickFromMap(zip: string) {
  const mapTop = () => document.querySelector('.map')!.getBoundingClientRect().top
  const before = mapTop()
  input.value = zip
  lookUp()
  await nextTick()
  // On phones the panel above the map changes height. Scroll by the same amount so the map stays put.
  scrollBy({ top: mapTop() - before, behavior: 'instant' })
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
    <main class="panel">
      <header>
        <h1>How often does your NYC neighborhood get filmed?</h1>
        <NightToggle />
      </header>

      <form novalidate @submit.prevent="submit">
        <label for="zip">Your NYC zip code</label>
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
          Each permit counts as one film shoot in every zip code it covers. Theater load-ins are left out.
        </p>
        <ul>
          <li v-for="type in data!.types" :key="type">
            <b>{{ typeInfo(type).label }}:</b> {{ typeInfo(type).description }}
          </li>
        </ul>
        <p>We compare with the median because a few very busy zip codes would inflate an average.</p>
        <p>Length includes setup and cleanup. Permits with missing or impossible times are left out.</p>
        <p>
          The map spreads each permit evenly over the blocks where it held parking.
          <template v-if="stats.permits > stats.mapped">
            It leaves out {{ (stats.permits - stats.mapped).toLocaleString() }} of
            {{ stats.permits.toLocaleString() }} permits that couldn't be matched to a street.
          </template>
        </p>
      </details>
    </main>
    <ShootMap ref="map" class="map" :selected="selected?.zip" :types="types" :rates="rates" :summary="mapSummary" @pick="pickFromMap" />
  </div>
</template>

<style scoped>
.layout { display: grid; grid-template-columns: minmax(360px, 420px) minmax(0, 1fr); height: 100dvh; }
.panel { overflow-y: auto; padding: 28px 28px 32px; background: var(--notice); }
header { display: flex; justify-content: space-between; gap: 8px; }
h1 { color: var(--headline); font-size: 2rem; font-weight: 900; line-height: 1.05; letter-spacing: -0.02em; text-wrap: balance; }
form { margin-top: 24px; }
label { display: block; margin-bottom: 6px; font-weight: 700; }
.field { display: flex; gap: 8px; }
input {
  flex: 1; min-width: 0; height: 48px; padding: 4px 12px 0; border: 2px solid var(--ink); border-radius: 4px;
  background: var(--paper); font-size: 1.25rem; font-weight: 700; font-variant-numeric: tabular-nums;
}
button[type='submit'] {
  height: 48px; padding: 3px 20px 0; border: 0; border-radius: 4px; background: var(--button); color: var(--button-text);
  font-weight: 800; cursor: pointer;
}
button[type='submit']:hover { background: var(--button-hover); }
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
  /* pickFromMap keeps the map in place itself; not every browser does this, and doing it twice would jump. */
  .layout { display: block; height: auto; overflow-anchor: none; }
  .panel { padding: 24px 20px; overflow: visible; }
  .map { height: 80svh; }
}
</style>
