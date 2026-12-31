<script setup lang="ts">
import type { FeatureCollection, Point, Polygon, MultiPolygon } from 'geojson'
import { type ExpressionSpecification, LngLatBounds, Map as MapLibre, NavigationControl, setWorkerUrl, type StyleSpecification } from 'maplibre-gl'
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url'
import { onBeforeUnmount, onMounted, ref, useTemplateRef, watch } from 'vue'
import { HEAT_COLORS, heatSteps, STEP_RATIO } from './heatScale.ts'
import type { HeatRow } from './types.ts'

setWorkerUrl(workerUrl)

const { selected, types } = defineProps<{ selected?: string; types: number[] }>()
const emit = defineEmits<{ pick: [zip: string] }>()

type Zips = FeatureCollection<Polygon | MultiPolygon, { zip: string }>
const NYC: [number, number, number, number] = [-74.26, 40.495, -73.7, 40.915]
const BASEMAP = 'https://tiles.openfreemap.org/styles/positron'
const BLANK: StyleSpecification = {
  version: 8, sources: {}, layers: [{ id: 'background', type: 'background', paint: { 'background-color': '#eceeef' } }],
}

const el = useTemplateRef('el')
const status = ref<'loading' | 'ready' | 'failed'>('loading')
let map: MapLibre | undefined
let zips: Zips | undefined
let gone = false

async function getJson<T>(url: string): Promise<T> {
  const r = await fetch(url)
  if (!r.ok) throw new Error(`${url}: ${r.status}`)
  return r.json()
}

const duration = () => (matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 900)

/** Adds up the weights of the permit types that are switched on. */
const heatWeight = (): ExpressionSpecification => ['+', 0, ...types.map((i): ExpressionSpecification => ['get', `w${i}`])]

function showSelected() {
  if (!map || !zips || status.value !== 'ready') return
  map.setFilter('zip-selected-line', ['==', ['get', 'zip'], selected ?? ''])
  map.setFilter('zip-others', ['!=', ['get', 'zip'], selected ?? ''])
  map.setLayoutProperty('zip-others', 'visibility', selected ? 'visible' : 'none')
  const area = zips.features.find((f) => f.properties.zip === selected)
  if (!area) return void map.fitBounds(NYC, { duration: duration() })
  const bounds = new LngLatBounds()
  const polygons = area.geometry.type === 'Polygon' ? [area.geometry.coordinates] : area.geometry.coordinates
  for (const p of polygons) for (const [lon, lat] of p[0]) bounds.extend([lon, lat])
  map.fitBounds(bounds, { padding: 70, maxZoom: 14.5, duration: duration() })
}

onMounted(async () => {
  try {
    const [style, zipData, heatRows] = await Promise.all([
      // The heat map still works without the street basemap.
      getJson<StyleSpecification>(BASEMAP).catch(() => BLANK),
      getJson<Zips>(`${import.meta.env.BASE_URL}data/zips.json`),
      getJson<HeatRow[]>(`${import.meta.env.BASE_URL}data/heat.json`),
    ])
    if (gone) return
    zips = zipData
    const heat: FeatureCollection<Point> = {
      type: 'FeatureCollection',
      features: heatRows.map(([lon, lat, ...weights]) => ({
        type: 'Feature', properties: Object.fromEntries(weights.map((w, i) => [`w${i}`, w])), geometry: { type: 'Point', coordinates: [lon, lat] },
      })),
    }
    map = new MapLibre({
      container: el.value!, style, bounds: NYC, minZoom: 8.5, maxZoom: 17,
      dragRotate: false, pitchWithRotate: false,
      cooperativeGestures: matchMedia('(max-width: 800px)').matches,
    })
    map.touchZoomRotate.disableRotation()
    map.addControl(new NavigationControl({ showCompass: false }), 'top-right')
    // Not 'load', which waits for every basemap tile.
    map.once('style.load', () => addLayers(heat))
  } catch {
    status.value = 'failed'
  }
})

function addLayers(heat: FeatureCollection<Point>) {
  const m = map!
  // Keep street and place names readable on top of the heat.
  const labels = m.getStyle().layers.filter((l) => l.type === 'symbol')
  const firstLabel = labels[0]?.id
  for (const { id } of labels.filter((l) => l.id.startsWith('highway-name'))) {
    m.setPaintProperty(id, 'text-color', '#2b2a26')
    m.setPaintProperty(id, 'text-halo-color', 'rgba(255,255,255,0.9)')
    m.setPaintProperty(id, 'text-halo-width', 1.6)
  }
  m.addSource('zips', { type: 'geojson', data: zips! })
  m.addSource('heat', { type: 'geojson', data: heat })
  m.addLayer({ id: 'zip-hit', type: 'fill', source: 'zips', paint: { 'fill-opacity': 0 } }, firstLabel)
  m.addLayer({
    id: 'heat', type: 'heatmap', source: 'heat',
    paint: {
      'heatmap-weight': heatWeight(),
      'heatmap-radius': ['interpolate', ['exponential', 2], ['zoom'], 9, 7, 12, 16, 15, 42, 17, 110],
      'heatmap-intensity': ['interpolate', ['exponential', 2], ['zoom'], 9, 0.01, 12, 0.07, 15, 0.45, 17, 0.9],
      'heatmap-color': ['step', ['heatmap-density'], 'rgba(0,0,0,0)', ...heatSteps] as ExpressionSpecification,
      'heatmap-opacity': 0.85,
    },
  }, firstLabel)
  // Fade everything outside the selected zip; tinting the zip itself would shift its heat colors.
  m.addLayer({
    id: 'zip-others', type: 'fill', source: 'zips', layout: { visibility: 'none' },
    paint: { 'fill-color': '#f2f3f0', 'fill-opacity': 0.6, 'fill-antialias': false },
  }, firstLabel)
  m.addLayer({
    id: 'zip-lines', type: 'line', source: 'zips',
    paint: { 'line-color': '#17150c', 'line-opacity': 0.22, 'line-width': 0.75 },
  }, firstLabel)
  m.addLayer({
    id: 'zip-selected-line', type: 'line', source: 'zips', filter: ['==', ['get', 'zip'], ''],
    layout: { 'line-join': 'round' }, paint: { 'line-color': '#17150c', 'line-width': 3 },
  }, firstLabel)

  m.on('click', 'zip-hit', (e) => {
    const zip = e.features?.[0]?.properties.zip
    if (zip) emit('pick', String(zip))
  })
  m.on('mouseenter', 'zip-hit', () => { m.getCanvas().style.cursor = 'pointer' })
  m.on('mouseleave', 'zip-hit', () => { m.getCanvas().style.cursor = '' })
  status.value = 'ready'
  if (selected) showSelected()
}

watch(() => selected, showSelected)
watch(() => types, () => { if (status.value === 'ready') map?.setPaintProperty('heat', 'heatmap-weight', heatWeight()) })
onBeforeUnmount(() => { gone = true; map?.remove() })
</script>

<template>
  <section class="wrap" aria-label="Heat map of film permits in New York City">
    <div ref="el" class="canvas" />
    <p v-if="status === 'loading'" class="message">Loading map…</p>
    <p v-else-if="status === 'failed'" class="message" role="alert">The map didn't load. Reload the page to try again.</p>
    <div v-else class="legend">
      <span>Fewer permits</span>
      <span class="steps" aria-hidden="true"><i v-for="c in HEAT_COLORS" :key="c" :style="{ background: c }" /></span>
      <span>More</span>
      <span class="scale">Each step is about {{ STEP_RATIO }}× the one before</span>
    </div>
  </section>
</template>

<style scoped>
.wrap { position: relative; background: #eceeef; }
.canvas { position: absolute; inset: 0; }
.message { position: absolute; inset: 0; display: grid; place-content: center; padding: 24px; text-align: center; }
.legend {
  position: absolute; top: 12px; left: 12px; display: grid; grid-template-columns: repeat(3, auto); align-items: center; gap: 2px 8px; padding: 8px 12px 6px;
  border-radius: 4px; background: var(--paper); font-size: 0.875rem;
}
.steps { display: flex; margin-top: -2px; }
.steps i { width: 20px; height: 12px; }
.scale { grid-column: 1 / -1; color: #55534a; font-size: 0.8125rem; }
</style>
