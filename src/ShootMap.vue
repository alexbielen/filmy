<script setup lang="ts">
import type { FeatureCollection, Point, Polygon, MultiPolygon } from 'geojson'
import { type ExpressionSpecification, LngLatBounds, Map as MapLibre, NavigationControl, setWorkerUrl, type StyleSpecification } from 'maplibre-gl'
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url'
import { computed, onBeforeUnmount, onMounted, ref, useTemplateRef, watch } from 'vue'
import { anchors, DAY, legend, type Look, NIGHT, tuneBasemap } from './mapLooks.ts'
import { night } from './theme.ts'
import type { HeatRow } from './types.ts'

setWorkerUrl(workerUrl)

const { selected, types } = defineProps<{ selected?: string; types: number[]; summary: string }>()
const emit = defineEmits<{ pick: [zip: string] }>()

type Zips = FeatureCollection<Polygon | MultiPolygon, { zip: string }>
const NYC: [number, number, number, number] = [-74.26, 40.495, -73.7, 40.915]

const el = useTemplateRef('el')
const status = ref<'loading' | 'ready' | 'failed'>('loading')
let map: MapLibre | undefined
let zips: Zips | undefined
let heat: FeatureCollection<Point> | undefined
let gone = false

async function getJson<T>(url: string): Promise<T> {
  const r = await fetch(url)
  if (!r.ok) throw new Error(`${url}: ${r.status}`)
  return r.json()
}

const look = computed(() => (night.value ? NIGHT : DAY))

/** The map still works without the street basemap. */
const loadStyle = async (l: Look): Promise<StyleSpecification> =>
  getJson<StyleSpecification>(l.basemap).then((s) => tuneBasemap(s, l)).catch(() => ({
    version: 8, sources: {}, layers: [{ id: 'background', type: 'background', paint: { 'background-color': l.background } }],
  }))

const duration = () => (matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 900)

/** Adds up the weights of the permit types that are switched on. */
const heatWeight = (): ExpressionSpecification => ['+', 0, ...types.map((i): ExpressionSpecification => ['get', `w${i}`])]

function outlineSelected() {
  map!.setFilter('zip-selected-line', ['==', ['get', 'zip'], selected ?? ''])
  map!.setFilter('zip-others', ['!=', ['get', 'zip'], selected ?? ''])
  map!.setLayoutProperty('zip-others', 'visibility', selected ? 'visible' : 'none')
}

function showSelected() {
  if (!map || !zips || status.value !== 'ready') return
  // While the style is being swapped there are no layers yet; addLayers outlines the zip when they arrive.
  if (map.getLayer('zip-others')) outlineSelected()
  const area = zips.features.find((f) => f.properties.zip === selected)
  if (!area) return void map.fitBounds(NYC, { duration: duration() })
  const bounds = new LngLatBounds()
  const polygons = area.geometry.type === 'Polygon' ? [area.geometry.coordinates] : area.geometry.coordinates
  for (const p of polygons) for (const [lon, lat] of p[0]) bounds.extend([lon, lat])
  map.fitBounds(bounds, { padding: 70, maxZoom: 14.5, duration: duration() })
}

onMounted(async () => {
  const first = look.value
  try {
    const [style, zipData, heatRows] = await Promise.all([
      loadStyle(first),
      getJson<Zips>(`${import.meta.env.BASE_URL}data/zips.json`),
      getJson<HeatRow[]>(`${import.meta.env.BASE_URL}data/heat.json`),
    ])
    if (gone) return
    // Day and night swapped while loading: start over with the right one.
    const current = look.value === first ? style : await loadStyle(look.value)
    if (gone) return
    zips = zipData
    heat = {
      type: 'FeatureCollection',
      features: heatRows.map(([lon, lat, ...weights]) => ({
        type: 'Feature', properties: Object.fromEntries(weights.map((w, i) => [`w${i}`, w])), geometry: { type: 'Point', coordinates: [lon, lat] },
      })),
    }
    map = new MapLibre({
      container: el.value!, style: current, bounds: NYC, minZoom: 8.5, maxZoom: 17,
      locale: { 'Map.Title': 'Interactive map. Arrow keys move it, plus and minus zoom.' },
      dragRotate: false, pitchWithRotate: false,
      cooperativeGestures: matchMedia('(max-width: 800px)').matches,
    })
    map.touchZoomRotate.disableRotation()
    map.addControl(new NavigationControl({ showCompass: false }), 'top-right')
    // Not 'load', which waits for every basemap tile.
    map.on('style.load', addLayers)
    map.on('click', 'zip-hit', (e) => {
      const zip = e.features?.[0]?.properties.zip
      if (zip) emit('pick', String(zip))
    })
    map.on('mouseenter', 'zip-hit', () => { map!.getCanvas().style.cursor = 'pointer' })
    map.on('mouseleave', 'zip-hit', () => { map!.getCanvas().style.cursor = '' })
  } catch {
    status.value = 'failed'
  }
})

/** Runs for the first style and again whenever day and night swap. */
function addLayers() {
  const m = map!
  const l = look.value
  const below = anchors(m.getStyle(), l)
  m.addSource('zips', { type: 'geojson', data: zips! })
  m.addSource('heat', { type: 'geojson', data: heat! })
  m.addLayer({ id: 'zip-hit', type: 'fill', source: 'zips', paint: { 'fill-opacity': 0 } }, below.names)
  m.addLayer({
    id: 'heat', type: 'heatmap', source: 'heat',
    paint: {
      'heatmap-weight': heatWeight(),
      'heatmap-radius': ['interpolate', ['exponential', 2], ['zoom'], 9, 7, 12, 16, 15, 42, 17, 110],
      'heatmap-intensity': ['interpolate', ['exponential', 2], ['zoom'], 9, 0.01, 12, 0.07, 15, 0.45, 17, 0.9],
      'heatmap-color': ['interpolate', ['linear'], ['heatmap-density'], ...l.heat.flat()],
    },
  }, below.heat)
  // Fade everything outside the selected zip; tinting the zip itself would shift its heat colors.
  m.addLayer({
    id: 'zip-others', type: 'fill', source: 'zips', layout: { visibility: 'none' },
    paint: { 'fill-color': l.fade, 'fill-opacity': 0.6, 'fill-antialias': false },
  }, below.names)
  m.addLayer({
    id: 'zip-lines', type: 'line', source: 'zips',
    paint: { 'line-color': l.outline, 'line-opacity': 0.22, 'line-width': 0.75 },
  }, below.names)
  m.addLayer({
    id: 'zip-selected-line', type: 'line', source: 'zips', filter: ['==', ['get', 'zip'], ''],
    layout: { 'line-join': 'round' }, paint: { 'line-color': l.outline, 'line-width': 3 },
  }, below.names)

  outlineSelected()
  if (status.value === 'ready') return
  status.value = 'ready'
  if (selected) showSelected()
}

watch(() => selected, showSelected)
watch(() => types, () => { if (map?.getLayer('heat')) map.setPaintProperty('heat', 'heatmap-weight', heatWeight()) })
watch(look, async (l) => {
  const style = await loadStyle(l)
  // Skip a style that arrives after another toggle. The map keeps its position.
  if (!gone && look.value === l) map?.setStyle(style, { diff: false })
})
onBeforeUnmount(() => { gone = true; map?.remove() })
</script>

<template>
  <section class="wrap" aria-label="Heat map of film shoots in New York City">
    <p class="sr-only">{{ summary }}</p>
    <div ref="el" class="canvas" />
    <p v-if="status === 'loading'" class="message">Loading map…</p>
    <p v-else-if="status === 'failed'" class="message" role="alert">The map didn't load. Reload the page to try again.</p>
    <div v-else class="legend">
      <span>Fewer film shoots</span><i aria-hidden="true" :style="{ background: legend(look) }" /><span>More</span>
    </div>
  </section>
</template>

<style scoped>
.wrap { position: relative; background: v-bind('look.background'); }
.canvas { position: absolute; inset: 0; }
.message { position: absolute; inset: 0; display: grid; place-content: center; padding: 24px; text-align: center; }
.legend {
  position: absolute; top: 12px; left: 12px; display: flex; align-items: center; gap: 8px; padding: 8px 12px 6px;
  border-radius: 4px; background: var(--paper); font-size: 0.875rem;
}
.legend i {
  width: 96px; height: 10px; margin-top: -2px; border-radius: 2px;
}
/* Inside the edge, or the ring would be clipped. */
.canvas :deep(canvas:focus-visible) { outline-offset: -4px; }
[data-theme='dark'] .canvas :deep(.maplibregl-ctrl-group) { background: var(--paper); }
[data-theme='dark'] .canvas :deep(.maplibregl-ctrl-group button + button) { border-color: var(--notice-rule); }
[data-theme='dark'] .canvas :deep(.maplibregl-ctrl-icon) { filter: invert(1); }
[data-theme='dark'] .canvas :deep(.maplibregl-ctrl-attrib) { background: var(--paper); color: var(--ink); }
[data-theme='dark'] .canvas :deep(.maplibregl-ctrl-attrib a) { color: var(--ink); }
[data-theme='dark'] .canvas :deep(.maplibregl-ctrl-attrib-button) { filter: invert(1); }
</style>
