<script setup lang="ts">
import type { FeatureCollection, Point, Polygon, MultiPolygon } from 'geojson'
import { type ExpressionSpecification, type GeoJSONSource, LngLatBounds, Map as MapLibre, NavigationControl, setWorkerUrl, type StyleSpecification } from 'maplibre-gl'
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url'
import { computed, onBeforeUnmount, onMounted, ref, useTemplateRef, watch } from 'vue'
import { anchors, DAY, legend, type Look, NIGHT, tuneBasemap } from './mapLooks.ts'
import { night } from './theme.ts'
import type { HeatRow } from './types.ts'
import { isInOrBeside, peakIntensity, type WeightedPoint } from './zipHeat.ts'

setWorkerUrl(workerUrl)

const { selected, types, rates } = defineProps<{ selected?: string; types: number[]; rates: Record<string, number>; summary: string }>()
const emit = defineEmits<{ pick: [zip: string] }>()

type Zips = FeatureCollection<Polygon | MultiPolygon, { zip: string }>
const NYC: [number, number, number, number] = [-74.26, 40.495, -73.7, 40.915]

const el = useTemplateRef('el')
const status = ref<'loading' | 'ready' | 'failed'>('loading')
let map: MapLibre | undefined
let zips: Zips | undefined
let heatRows: HeatRow[] = []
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

const toPoints = (rows: HeatRow[]): FeatureCollection<Point> => ({
  type: 'FeatureCollection',
  features: rows.map(([lon, lat, ...weights]) => ({
    type: 'Feature', properties: Object.fromEntries(weights.map((w, i) => [`w${i}`, w])), geometry: { type: 'Point', coordinates: [lon, lat] },
  })),
})

const duration = () => (matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 900)

/** Adds up the weights of the permit types that are switched on. */
const heatWeight = (): ExpressionSpecification => ['+', 0, ...types.map((i): ExpressionSpecification => ['get', `w${i}`])]

const FIT = { padding: 70, maxZoom: 14.5 }

function selectedArea() {
  const area = zips?.features.find((f) => f.properties.zip === selected)
  if (!area) return
  const polygons = area.geometry.type === 'Polygon' ? [area.geometry.coordinates] : area.geometry.coordinates
  const bounds = new LngLatBounds()
  for (const p of polygons) for (const [lon, lat] of p[0]) bounds.extend([lon, lat])
  return { polygons, bounds }
}

/** Zips with no film shoots stay blank. */
const shade = (steps: [number, string][]): ExpressionSpecification => {
  const rate = ['coalesce', ['get', ['get', 'zip'], ['literal', rates]], 0]
  return ['step', rate, 'rgba(0,0,0,0)', ...steps.flatMap(([min, color]) => [min || 1e-6, color])] as unknown as ExpressionSpecification
}

/** Heat for the whole city, or scaled to the selected zip where zips are shaded. */
function paintHeat() {
  const m = map!
  m.setPaintProperty('heat', 'heatmap-weight', heatWeight())
  const { zipShades } = look.value
  if (!zipShades) return
  m.setPaintProperty('zip-shades', 'fill-color', shade(zipShades))
  const area = selectedArea()
  const zoom = area && m.cameraForBounds(area.bounds, FIT)?.zoom
  m.setLayoutProperty('heat', 'visibility', zoom ? 'visible' : 'none')
  if (!area || !zoom) return
  const radius = 38
  const rows = heatRows.filter((p) => area.bounds.contains([p[0], p[1]]) && isInOrBeside([p[0], p[1]], area.polygons))
  m.getSource<GeoJSONSource>('heat')!.setData(toPoints(rows))
  const points = rows.map(([lon, lat, ...w]): WeightedPoint => [lon, lat, types.reduce((sum, i) => sum + (w[i] ?? 0), 0)])
  m.setPaintProperty('heat', 'heatmap-intensity', peakIntensity(points, zoom, radius))
  // Grows with the map, so zooming in magnifies the picture instead of redrawing it on a new scale.
  m.setPaintProperty('heat', 'heatmap-radius', ['interpolate', ['exponential', 2], ['zoom'], zoom - 6, radius / 64, zoom + 6, radius * 64])
}

function outlineSelected() {
  paintHeat()
  // Shading the other zips also hides heat that spills over the edge of this one.
  if (look.value.zipShades) map!.setFilter('zip-shades', ['!=', ['get', 'zip'], selected ?? ''])
  map!.setFilter('zip-selected-line', ['==', ['get', 'zip'], selected ?? ''])
  map!.setFilter('zip-others', ['!=', ['get', 'zip'], selected ?? ''])
  map!.setLayoutProperty('zip-others', 'visibility', selected ? 'visible' : 'none')
}

function showSelected() {
  if (!map || !zips || status.value !== 'ready') return
  // While the style is being swapped there are no layers yet; addLayers outlines the zip when they arrive.
  if (map.getLayer('zip-others')) outlineSelected()
  const area = selectedArea()
  if (!area) return void map.fitBounds(NYC, { duration: duration() })
  map.fitBounds(area.bounds, { ...FIT, duration: duration() })
}

onMounted(async () => {
  const first = look.value
  try {
    const [style, zipData, rows] = await Promise.all([
      loadStyle(first),
      getJson<Zips>(`${import.meta.env.BASE_URL}data/zips.json`),
      getJson<HeatRow[]>(`${import.meta.env.BASE_URL}data/heat.json`),
    ])
    if (gone) return
    // Day and night swapped while loading: start over with the right one.
    const current = look.value === first ? style : await loadStyle(look.value)
    if (gone) return
    zips = zipData
    heatRows = rows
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
  m.addSource('heat', { type: 'geojson', data: toPoints(l.zipShades ? [] : heatRows) })
  // Water on top trims heat and shading at the shoreline.
  if (l.zipShades && m.getLayer('water')) m.moveLayer('water', below.heat)
  const underWater = l.zipShades && m.getLayer('water') ? 'water' : below.heat
  m.addLayer({ id: 'zip-hit', type: 'fill', source: 'zips', paint: { 'fill-opacity': 0 } }, below.names)
  m.addLayer({
    id: 'heat', type: 'heatmap', source: 'heat',
    paint: {
      'heatmap-weight': heatWeight(),
      'heatmap-radius': ['interpolate', ['exponential', 2], ['zoom'], 9, 7, 12, 16, 15, 42, 17, 110],
      'heatmap-intensity': ['interpolate', ['exponential', 2], ['zoom'], 9, 0.01, 12, 0.07, 15, 0.45, 17, 0.9],
      'heatmap-color': ['interpolate', ['linear'], ['heatmap-density'], ...l.heat.flat()],
    },
  }, underWater)
  if (l.zipShades) m.addLayer({ id: 'zip-shades', type: 'fill', source: 'zips', paint: { 'fill-color': shade(l.zipShades), 'fill-antialias': false } }, underWater)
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

defineExpose({ showSelected })

watch(() => selected, showSelected)
watch([() => types, () => rates], () => { if (map?.getLayer('heat')) paintHeat() })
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
    <div v-else-if="look.zipShades && !selected" class="legend">
      <p>Film shoots a year</p>
      <ol>
        <li v-for="([min, color], i) in look.zipShades" :key="min">
          <i aria-hidden="true" :style="{ background: color }" />
          {{ i === 0 ? `Under ${look.zipShades[1][0]}` : `${min}+` }}
        </li>
      </ol>
    </div>
    <div v-else class="legend">
      <p v-if="look.zipShades">Within {{ selected }}</p>
      <div class="ramp">
        <span>Fewer film shoots</span><i aria-hidden="true" :style="{ background: legend(look) }" /><span>More</span>
      </div>
    </div>
  </section>
</template>

<style scoped>
.wrap { position: relative; background: v-bind('look.background'); }
.canvas { position: absolute; inset: 0; }
.message { position: absolute; inset: 0; display: grid; place-content: center; padding: 24px; text-align: center; }
.legend {
  position: absolute; top: 12px; left: 12px; padding: 8px 12px 6px; border-radius: 4px; background: var(--paper);
  font-size: 0.875rem;
}
.legend p { margin: 0 0 4px; font-weight: 700; }
.legend ol { display: flex; margin: 0; padding: 0; list-style: none; }
.legend li { min-width: 42px; font-variant-numeric: tabular-nums; white-space: nowrap; }
.legend li i { display: block; height: 10px; margin-bottom: 2px; }
.legend li:first-child { min-width: 62px; }
.ramp { display: flex; align-items: center; gap: 8px; }
.ramp i { width: 96px; height: 10px; margin-top: -2px; border-radius: 2px; }
@media (max-width: 360px) {
  .legend li { min-width: 36px; font-size: 0.75rem; }
  .legend li:first-child { min-width: 50px; }
  .ramp i { width: 64px; }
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
