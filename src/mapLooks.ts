import type { StyleSpecification } from 'maplibre-gl'

export type Look = {
  basemap: string
  /** Shown if the basemap can't be loaded. */
  background: string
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
  heat: [
    [0, 'rgba(240,128,176,0)'], [0.012, 'rgba(240,128,176,0.35)'], [0.1, 'rgba(226,75,142,0.65)'],
    [0.4, 'rgba(179,18,95,0.82)'], [1, 'rgba(92,4,48,0.92)'],
  ],
  streetsOnTop: false,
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
