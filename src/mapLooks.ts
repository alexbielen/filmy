import type { StyleSpecification } from 'maplibre-gl'

export type Look = {
  basemap: string
  /** Shown if the basemap can't be loaded. */
  background: string
  /** Shade whole zips by film shoots a year, and only show heat inside a selected zip, on that zip's own scale. */
  zipShades?: [atLeast: number, color: string][]
  /** Heat colors from no shoots to the most, by heat map density. */
  heat: [density: number, color: string][]
  /** Draw streets over the heat instead of under it. */
  streetsOnTop: boolean
  outline: string
  /** Laid over everything outside the selected zip. */
  fade: string
  streetName: string
  streetNameHalo: string
}

export const DAY: Look = {
  basemap: 'https://tiles.openfreemap.org/styles/positron',
  background: '#eceeef',
  zipShades: [[0, '#fff1ad'], [5, '#b5e0b3'], [15, '#55b7b3'], [50, '#2a7bab'], [150, '#27428a'], [300, '#141a4a']],
  // The same colors, for the heat inside a zip.
  heat: [
    [0, 'rgba(255,241,173,0)'], [0.01, 'rgba(255,236,150,0.85)'], [0.05, 'rgba(181,224,179,0.9)'], [0.13, 'rgba(85,183,179,0.92)'],
    [0.3, 'rgba(42,123,171,0.94)'], [0.6, 'rgba(39,66,138,0.96)'], [1, 'rgba(20,26,74,0.98)'],
  ],
  streetsOnTop: true,
  outline: '#17150c', fade: '#f2f3f0', streetName: '#2b2a26', streetNameHalo: 'rgba(255,255,255,0.9)',
}

export const NIGHT: Look = {
  basemap: 'https://tiles.openfreemap.org/styles/dark',
  background: '#0c0c0c',
  heat: [
    [0, 'rgba(120,60,0,0)'], [0.012, 'rgba(150,84,10,0.45)'], [0.1, 'rgba(226,140,20,0.75)'],
    [0.4, 'rgba(255,214,50,0.92)'], [1, 'rgba(255,250,220,1)'],
  ],
  streetsOnTop: true,
  outline: '#ffffff', fade: '#0c0c0c', streetName: '#f1efe6', streetNameHalo: 'rgba(0,0,0,0.9)',
}

export const legend = (look: Look) =>
  `linear-gradient(90deg, ${look.heat.slice(1).map(([, c]) => c).join(', ')}), ${look.background}`

/** The basemap with street names made readable over the heat, and the dark one's water and labels brightened. */
export function tuneBasemap(style: StyleSpecification, look: Look): StyleSpecification {
  const dark = look === NIGHT
  return {
    ...style,
    layers: style.layers.filter((l) => !(dark && l.id === 'highway_name_motorway')).map((l) => {
      if (dark && l.id === 'water' && l.type === 'fill') return { ...l, paint: { ...l.paint, 'fill-color': '#1c2733' } }
      // MapLibre paints solid fills first, under any heat map; a hair of transparency keeps water on top.
      if (look.zipShades && l.id === 'water' && l.type === 'fill') return { ...l, paint: { ...l.paint, 'fill-opacity': 0.999 } }
      // Thin out streets in the city view, where they'd bleach the shading.
      if (look.zipShades && l.type === 'line' && /^(tunnel|bridge|highway|road)/.test(l.id)) {
        return { ...l, paint: { ...l.paint, 'line-opacity': ['interpolate', ['linear'], ['zoom'], 10, 0.2, 13, 1] } }
      }
      if (l.type !== 'symbol') return l
      if (/^highway[-_]name/.test(l.id)) {
        return { ...l, paint: { ...l.paint, 'text-color': look.streetName, 'text-halo-color': look.streetNameHalo, 'text-halo-width': 1.6 } }
      }
      if (dark && l.id.startsWith('place')) return { ...l, paint: { ...l.paint, 'text-color': '#b9b7ad' } }
      if (dark && l.id.startsWith('water')) return { ...l, paint: { ...l.paint, 'text-color': '#8fa6bd', 'text-halo-color': '#1c2733' } }
      return l
    }),
  }
}

/** Layers to insert ours before: the heat, and the outlines that go over streets but under names. */
export function anchors(style: StyleSpecification, look: Look) {
  const names = style.layers.find((l) => l.type === 'symbol' && (!look.streetsOnTop || /^(highway[-_]name|place)/.test(l.id)))?.id
  const streets = style.layers.find((l) =>
    l.type === 'symbol' || (l.type === 'line' && /^(tunnel|bridge|highway|road|railway)/.test(l.id)))?.id
  return { heat: look.streetsOnTop ? streets : names, names }
}
