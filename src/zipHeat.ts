import type { Position } from 'geojson'

/** [longitude, latitude, weight] */
export type WeightedPoint = [number, number, number]

const world = (zoom: number) => 512 * 2 ** zoom
const pixelX = (lon: number, zoom: number) => ((lon + 180) / 360) * world(zoom)
const pixelY = (lat: number, zoom: number) =>
  (0.5 - Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360)) / (2 * Math.PI)) * world(zoom)

/** Whether a point is inside polygons given as [outer ring, ...holes]. */
export function isInside([lon, lat]: Position, polygons: Position[][][]) {
  let inside = false
  for (const ring of polygons.flat()) {
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const [x1, y1] = ring[i]
      const [x2, y2] = ring[j]
      if (y1 > lat !== y2 > lat && lon < ((x2 - x1) * (lat - y1)) / (y2 - y1) + x1) inside = !inside
    }
  }
  return inside
}

// About 20 meters, so blocks along the zip's edge count whichever side of the line they fall on.
const EDGE = 0.0002
export const isInOrBeside = ([lon, lat]: Position, polygons: Position[][][]) =>
  [[0, 0], [EDGE, 0], [-EDGE, 0], [0, EDGE], [0, -EDGE]].some(([dx, dy]) => isInside([lon + dx, lat + dy], polygons))

/** Share of spots below the top color. Not all of them, or one very busy corner would wash out the rest of the zip. */
const BELOW_TOP = 0.95

/**
 * The heat map intensity that puts the busiest spots at the top color.
 * Adds up nearby points the way MapLibre does: 0.3989 * exp(-4.5 * (distance / radius)²) each.
 */
export function peakIntensity(points: WeightedPoint[], zoom: number, radius: number) {
  const px = points.filter(([, , w]) => w > 0).map(([lon, lat, w]) => ({ w, x: pixelX(lon, zoom), y: pixelY(lat, zoom) }))
  const densities = px.map((p) => {
    let sum = 0
    for (const q of px) {
      const d = ((p.x - q.x) ** 2 + (p.y - q.y) ** 2) / radius ** 2
      if (d < 1) sum += q.w * Math.exp(-4.5 * d)
    }
    return sum
  }).sort((a, b) => a - b)
  const top = densities[Math.min(densities.length - 1, Math.floor(densities.length * BELOW_TOP))]
  return top ? 1 / (0.3989 * top) : 0
}
