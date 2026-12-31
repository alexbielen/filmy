// Turns "5 AVENUE between EAST 98 STREET and EAST 101 STREET" into points along
// 5 Avenue, using the city's street centerline file.

export type Point = [lon: number, lat: number]

export interface CenterlineRow {
  full_street_name?: string
  boroughcode: string
  l_zip?: string
  r_zip?: string
  rw_type?: string
  the_geom: { coordinates: Point[][] }
}

const WORDS: Record<string, string> = {
  STREET: 'ST', AVENUE: 'AVE', AV: 'AVE', PLACE: 'PL', ROAD: 'RD', DRIVE: 'DR', BOULEVARD: 'BLVD', BL: 'BLVD',
  COURT: 'CT', LANE: 'LN', PARKWAY: 'PKWY', TERRACE: 'TER', SQUARE: 'SQ', PLAZA: 'PLZ', BRIDGE: 'BRG',
  ALLEY: 'ALY', HIGHWAY: 'HWY', EXPRESSWAY: 'EXPY', CRESCENT: 'CRES', CIRCLE: 'CIR', SAINT: 'ST',
  NORTH: 'N', SOUTH: 'S', EAST: 'E', WEST: 'W', FORT: 'FT', MOUNT: 'MT', JUNIOR: 'JR', HEIGHTS: 'HTS',
  GUNHILL: 'GUN HILL', ALBERMARLE: 'ALBEMARLE', DEBROSSES: 'DESBROSSES', FREDRICK: 'FREDERICK',
}
const ALIASES: Record<string, string> = {
  'AVE OF THE AMERICAS': '6 AVE',
  'SIXTH AVE': '6 AVE',
  'FREDERICK DOUGLAS BLVD': 'FREDERICK DOUGLASS BLVD',
  'ADAM CLAYTON POWELL BLVD': 'ADAM CLAYTON POWELL JR BLVD',
}
/** Other names for a street, tried only when the name on the permit finds nothing. */
const FALLBACKS: Record<string, string> = {
  '1|MALCOLM X BLVD': '1|LENOX AVE',
  '1|LAGUARDIA PL': '1|LA GUARDIA PL',
  '1|MACDOUGAL ST': '1|MAC DOUGAL ST',
  '1|W 59 ST': '1|CENTRAL PARK S',
  '1|W 110 ST': '1|CATHEDRAL PKWY',
  '1|W WASHINGTON PL': '1|WASHINGTON PL',
}

export function normalizeStreet(name: string): string {
  const s = name.toUpperCase().replace(/['’.]/g, '').replace(/[^A-Z0-9]+/g, ' ').trim()
    .replace(/\b(\d+)(ST|ND|RD|TH)\b/g, '$1')
    .split(' ').map((w) => WORDS[w] ?? w).join(' ')
  return ALIASES[s] ?? s
}

const BOROUGH_CODES: Record<string, string> = { Manhattan: '1', Bronx: '2', Brooklyn: '3', Queens: '4', 'Staten Island': '5' }
const FERRY = '14'
const DEG = Math.PI / 180
export const meters = (a: Point, b: Point) =>
  Math.hypot((a[0] - b[0]) * Math.cos(40.7 * DEG), a[1] - b[1]) * 111_320

interface Edge { to: string; line: Point[]; length: number }
interface Street { nodes: Map<string, { at: Point; edges: Edge[]; zips: Set<string> }> }

const key = (p: Point) => `${p[0].toFixed(5)},${p[1].toFixed(5)}`
/** Intersections of divided roads don't always share a vertex, so allow a near miss. */
const NEAR_METERS = 45
/** Nobody holds parking on a stretch this long; it means two streets share a name. */
const MAX_BLOCK_METERS = 4000
const SPACING_METERS = 50

export class StreetIndex {
  private streets = new Map<string, Street>()
  private crossings = new Map<string, string[]>()

  constructor(rows: CenterlineRow[]) {
    for (const row of rows) {
      if (!row.full_street_name || row.rw_type === FERRY) continue
      const id = `${row.boroughcode}|${normalizeStreet(row.full_street_name)}`
      let street = this.streets.get(id)
      if (!street) this.streets.set(id, (street = { nodes: new Map() }))
      for (const line of row.the_geom.coordinates) {
        let length = 0
        for (let i = 1; i < line.length; i++) length += meters(line[i - 1], line[i])
        const [a, b] = [line[0], line[line.length - 1]]
        for (const [from, to, path] of [[a, b, line], [b, a, [...line].reverse()]] as const) {
          let node = street.nodes.get(key(from))
          if (!node) street.nodes.set(key(from), (node = { at: from, edges: [], zips: new Set() }))
          node.edges.push({ to: key(to), line: path, length })
          for (const z of [row.l_zip, row.r_zip]) if (z) node.zips.add(z)
        }
      }
    }
  }

  /** Nodes on street `a` where it meets street `b`. */
  private crossing(a: string, b: string): string[] {
    const id = `${a}#${b}`
    const cached = this.crossings.get(id)
    if (cached) return cached
    const [sa, sb] = [this.streets.get(a), this.streets.get(b)]
    let found: string[] = []
    if (sa && sb && a !== b) {
      found = [...sa.nodes.keys()].filter((k) => sb.nodes.has(k))
      if (!found.length) {
        const others = [...sb.nodes.values()]
        found = [...sa.nodes].filter(([, n]) => others.some((o) => meters(n.at, o.at) < NEAR_METERS)).map(([k]) => k)
      }
    }
    this.crossings.set(id, found)
    return found
  }

  /** Shortest path along one street. */
  private walk(street: Street, from: string, to: string): Point[] | null {
    const dist = new Map([[from, 0]])
    const back = new Map<string, { prev: string; line: Point[] }>()
    const open = new Set([from])
    while (open.size) {
      let cur = ''
      for (const k of open) if (cur === '' || dist.get(k)! < dist.get(cur)!) cur = k
      open.delete(cur)
      if (cur === to) {
        const lines: Point[][] = []
        for (let k = to; k !== from; k = back.get(k)!.prev) lines.unshift(back.get(k)!.line)
        return lines.flat()
      }
      for (const e of street.nodes.get(cur)!.edges) {
        const d = dist.get(cur)! + e.length
        if (d <= MAX_BLOCK_METERS && d < (dist.get(e.to) ?? Infinity)) {
          dist.set(e.to, d)
          back.set(e.to, { prev: cur, line: e.line })
          open.add(e.to)
        }
      }
    }
    return null
  }

  /** Evenly spaced points along the named blocks, or [] if they can't be found. */
  locate(on: string, from: string, to: string, borough: string, zips: string[]): Point[] {
    const own = BOROUGH_CODES[borough]
    const points = this.locateIn(own, on, from, to, zips)
    if (points.length || !zips.length) return points
    // A permit names one borough but can span several. The zips keep this honest.
    for (const code of Object.values(BOROUGH_CODES)) {
      const elsewhere = code === own ? [] : this.locateIn(code, on, from, to, zips)
      if (elsewhere.length) return elsewhere
    }
    return []
  }

  private locateIn(code: string, on: string, from: string, to: string, zips: string[]): Point[] {
    const ids = [on, from, to].map((n) => `${code}|${normalizeStreet(n)}`)
    const points = this.between(ids, zips)
    return points.length || !ids.some((id) => FALLBACKS[id]) ? points : this.between(ids.map((id) => FALLBACKS[id] ?? id), zips)
  }

  private between([on, from, to]: string[], zips: string[]): Point[] {
    const street = this.streets.get(on)
    if (!street) return []
    // Street names repeat within a borough; the permit's zips say which one is meant.
    const inZips = (nodes: string[]) => {
      const hits = nodes.filter((k) => zips.some((z) => street.nodes.get(k)!.zips.has(z)))
      return hits.length || zips.length ? hits : nodes
    }
    const starts = inZips(this.crossing(on, from))
    const ends = inZips(this.crossing(on, to))
    const at = (k: string) => street.nodes.get(k)!.at
    const pairs = starts.flatMap((a) => ends.map((b) => ({ a, b, d: meters(at(a), at(b)) })))
      .filter((p) => p.a !== p.b && p.d <= MAX_BLOCK_METERS).sort((x, y) => x.d - y.d)
    if (pairs.length) {
      const { a, b } = pairs[0]
      return resample(this.walk(street, a, b) ?? [at(a), at(b)])
    }
    // Only one end matched: the corner itself is still the right place.
    const corner = starts[0] ?? ends[0]
    return corner ? [at(corner)] : []
  }
}

/** Midpoints of equal steps along a line, about SPACING_METERS apart. */
export function resample(line: Point[]): Point[] {
  const lengths = line.slice(1).map((p, i) => meters(line[i], p))
  const total = lengths.reduce((a, b) => a + b, 0)
  const n = Math.max(1, Math.round(total / SPACING_METERS))
  const out: Point[] = []
  let seg = 0
  let before = 0
  for (let i = 0; i < n; i++) {
    const target = (total * (i + 0.5)) / n
    while (seg < lengths.length - 1 && before + lengths[seg] < target) before += lengths[seg++]
    const t = lengths[seg] ? (target - before) / lengths[seg] : 0
    const [a, b] = [line[seg], line[seg + 1] ?? line[seg]]
    out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t])
  }
  return out
}

export function parseBlocks(text: string): { on: string; from: string; to: string }[] {
  const seen = new Map<string, { on: string; from: string; to: string }>()
  for (const part of text.split(',')) {
    const m = part.replace(/\s+/g, ' ').trim().match(/^(.+?) between (.+?) and (.+)$/)
    if (m) seen.set(m[0], { on: m[1], from: m[2], to: m[3] })
  }
  return [...seen.values()]
}
