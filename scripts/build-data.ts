// Turns the raw permit CSV plus city geometry into the static JSON the site loads.
//   node scripts/build-data.ts [permits.csv]   (defaults to the newest CSV in data/)
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import type { FeatureCollection, MultiPolygon, Polygon } from 'geojson'
import mapshaper from 'mapshaper'
import { round } from '../src/math.ts'
import type { Dataset, HeatRow } from '../src/types.ts'
import { completeMonths, durationHours, parsePermits, permitMonth } from './permits.ts'
import { meters, parseBlocks, resample, StreetIndex, type CenterlineRow, type Point } from './streets.ts'

const root = join(import.meta.dirname, '..')
const newest = readdirSync(join(root, 'data')).filter((f) => /^Film_Permits_\d{8}\.csv$/.test(f)).sort().at(-1)
const csvPath = process.argv[2] ?? (newest && join(root, 'data', newest))
if (!csvPath) throw new Error('No data/Film_Permits_YYYYMMDD.csv found')

const read = (path: string) => readFileSync(join(root, path), 'utf8')
const areas: FeatureCollection<Polygon | MultiPolygon, { modzcta: string; label: string; zcta: string }> =
  JSON.parse(read('data/geo/modzcta.geojson'))
const centerline: CenterlineRow[] = JSON.parse(read('data/geo/centerline.json'))

// Parks, airports and cemeteries share this code in the city's file.
const NOT_A_ZIP = '99999'
areas.features = areas.features.filter((f) => f.properties.modzcta !== NOT_A_ZIP)

// --- Which area each mailing zip belongs to -------------------------------
// Typos in the city's street file. Permits using them still count, but nobody can look them up.
const NOT_REAL_ZIPS = new Set(['10400', '11465'])
const areaOf = new Map<string, string>()
for (const { properties: p } of areas.features) {
  for (const z of `${p.zcta},${p.label}`.match(/\d{5}/g) ?? []) areaOf.set(z, p.modzcta)
  areaOf.set(p.modzcta, p.modzcta)
}

function inside([x, y]: Point, rings: number[][][]): boolean {
  let hit = false
  for (const ring of rings) {
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const [[xi, yi], [xj, yj]] = [ring[i], ring[j]]
      if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) hit = !hit
    }
  }
  return hit
}
const areaAt = (p: Point) => areas.features.find(({ geometry: g }) =>
  (g.type === 'Polygon' ? [g.coordinates] : g.coordinates).some((rings) => inside(p, rings)))?.properties.modzcta

// Trucks loading shows in and out of theaters. Nothing is filmed, so they're left out.
const THEATER = 'Theater Load in and Load Outs'
// Sorted so the same permits always produce the same files, whatever order they came in.
const permits = parsePermits(readFileSync(csvPath, 'utf8'))
  .filter((p) => p.type !== THEATER)
  .sort((a, b) => Number(a.id) - Number(b.id))

// --- Place every permit's blocks on the street map ------------------------
const index = new StreetIndex(centerline)
const placed = new Map<string, Point[][]>()
let blockCount = 0
let blocksFound = 0
const missed = new Map<string, number>()
for (const p of permits) {
  const blocks = parseBlocks(p.blocks)
  const found = blocks.map((b) => index.locate(b.on, b.from, b.to, p.borough, p.zips))
  blockCount += blocks.length
  found.forEach((pts, i) => {
    if (pts.length) return void blocksFound++
    const b = blocks[i]
    const label = `${p.borough}: ${b.on} | ${b.from} | ${b.to}`
    missed.set(label, (missed.get(label) ?? 0) + 1)
  })
  placed.set(p.id, found.filter((pts) => pts.length))
}

// Office-tower and other special zips have no area of their own. Count them with
// the area that holds most of their streets (or, failing that, most of the blocks
// on permits naming only that zip). Park-only codes have no majority and stay out.
const isNycZip = (z: string) => /^(10[0-4]|11[0-6])\d\d$/.test(z)
const OUTSIDE = 'outside'
function foldByMajority(samples: Iterable<[zip: string, at: Point]>) {
  const votes = new Map<string, Map<string, number>>()
  for (const [zip, at] of samples) {
    if (!isNycZip(zip) || areaOf.has(zip)) continue
    const tally = votes.get(zip) ?? new Map<string, number>()
    votes.set(zip, tally)
    const area = areaAt(at) ?? OUTSIDE
    tally.set(area, (tally.get(area) ?? 0) + 1)
  }
  for (const [zip, tally] of votes) {
    const all = [...tally.values()].reduce((x, y) => x + y, 0)
    const [area, n] = [...tally].sort((x, y) => y[1] - x[1])[0]
    if (area !== OUTSIDE && n > all / 2) {
      areaOf.set(zip, area)
      folded[zip] = area
    }
  }
}
const folded: Record<string, string> = {}
foldByMajority(centerline.flatMap((row) => {
  const line = row.the_geom.coordinates[0]
  const at = resample(line)[0]
  return [...new Set([row.l_zip, row.r_zip])].filter((z) => z !== undefined).map((z): [string, Point] => [z, at])
}))
foldByMajority(permits.filter((p) => p.zips.length === 1)
  .flatMap((p) => placed.get(p.id)!.flat().map((pt): [string, Point] => [p.zips[0], pt])))

// --- Per-zip numbers ------------------------------------------------------
const months = completeMonths(permits)
const counted = permits.filter((p) => months.includes(permitMonth(p) ?? ''))
// Some permits list a zip nowhere near their streets, such as every zip Broadway runs
// through for a shoot on one stretch of it. Drop a zip when all of a permit's
// blocks were mapped and none is within a mile of it. Nearer mismatches stay, since
// parking isn't always held right where the shoot is.
const FAR_METERS = 1609
const streetsIn = new Map<string, Point[]>()
for (const row of centerline) {
  for (const z of new Set([row.l_zip, row.r_zip])) {
    const area = z && areaOf.get(z)
    if (!area) continue
    const list = streetsIn.get(area) ?? []
    list.push(row.the_geom.coordinates[0][0])
    streetsIn.set(area, list)
  }
}
const misplaced = new Map<string, number>()
function isFarFrom(area: string, p: (typeof permits)[number]): boolean {
  const blocks = placed.get(p.id)!
  if (!blocks.length || blocks.length < parseBlocks(p.blocks).length) return false
  const streets = streetsIn.get(area)
  return !!streets && blocks.every((pts) => streets.every((s) => meters(s, pts[0]) > FAR_METERS))
}

const zipIndex = new Map(areas.features.map((f, i) => [f.properties.modzcta, i]))
const unknownZips = new Map<string, number>()
let withoutZip = 0
function areasFor(p: (typeof permits)[number]): number[] {
  const own = new Set<string>()
  for (const z of p.zips) {
    const area = areaOf.get(z)
    if (area) own.add(area)
    else unknownZips.set(z, (unknownZips.get(z) ?? 0) + 1)
  }
  // Shuffled rows lost their zip, but their blocks still say where they were.
  if (!p.zips.length) for (const pt of placed.get(p.id)!.flat()) { const a = areaAt(pt); if (a) own.add(a) }
  if (own.size > 1) {
    const far = [...own].filter((area) => isFarFrom(area, p))
    // If no zip is close, the street match is as suspect as the zips.
    if (far.length < own.size) {
      for (const area of far) {
        own.delete(area)
        const label = `${area} on ${p.type}: ${p.blocks.replace(/\s+/g, ' ').slice(0, 90)} [${p.zips}]`
        misplaced.set(label, (misplaced.get(label) ?? 0) + 1)
      }
    }
  }
  if (!own.size) withoutZip++
  return [...own].map((area) => zipIndex.get(area)!)
}

const typeCounts = new Map<string, number>()
for (const p of counted) typeCounts.set(p.type, (typeCounts.get(p.type) ?? 0) + 1)
const types = [...typeCounts].sort((a, b) => b[1] - a[1]).map(([type]) => type)

const BOROUGH_NAMES = ['', 'Manhattan', 'Bronx', 'Brooklyn', 'Queens', 'Staten Island']
const boroughVotes = new Map<string, number[]>()
for (const row of centerline) {
  const area = row.l_zip && areaOf.get(row.l_zip)
  if (!area) continue
  const tally = boroughVotes.get(area) ?? [0, 0, 0, 0, 0, 0]
  tally[+row.boroughcode]++
  boroughVotes.set(area, tally)
}

const dataset: Dataset = {
  months,
  types,
  zips: [...zipIndex.keys()].map((zip) => {
    const tally = boroughVotes.get(zip) ?? [1]
    return [zip, BOROUGH_NAMES[tally.indexOf(Math.max(...tally))]]
  }),
  aliases: Object.fromEntries([...areaOf].filter(([z, area]) => z !== area && !NOT_REAL_ZIPS.has(z))),
  permits: counted.map((p) => {
    const hours = durationHours(p)
    return [
      types.indexOf(p.type), months.indexOf(permitMonth(p)!), hours === null ? null : round(hours, 2),
      placed.get(p.id)!.length ? 1 : 0, areasFor(p),
    ]
  }),
}

// --- Heat map points: [lon, lat, weight per permit type] -------------------
// Each permit weighs 1 in total, shared evenly by its blocks, then by the points
// along each block, so a shoot that holds 30 blocks doesn't count 30 times.
const heat = new Map<string, number[]>()
for (const p of counted) {
  const blocks = placed.get(p.id)!
  for (const pts of blocks) {
    for (const [lon, lat] of pts) {
      const k = `${lon.toFixed(4)},${lat.toFixed(4)}`
      const weights = heat.get(k) ?? types.map(() => 0)
      weights[types.indexOf(p.type)] += 1 / blocks.length / pts.length
      heat.set(k, weights)
    }
  }
}
const heatRows: HeatRow[] = [...heat].map(([k, ws]) => [...k.split(',').map(Number), ...ws.map((w) => round(w, 3))])

const simplified = await mapshaper.applyCommands(
  '-i zips.json -simplify 12% keep-shapes -clean -o zips.json precision=0.00001',
  { 'zips.json': JSON.stringify({
    ...areas,
    features: areas.features.map((f) => ({ ...f, properties: { zip: f.properties.modzcta } })),
  }) },
)

const out = join(root, 'public/data')

// This also runs unattended, so refuse to replace good data with a bad download.
const PLACED_MINIMUM = 0.9
const SHRINK_LIMIT = 0.9
if (blocksFound < blockCount * PLACED_MINIMUM) {
  throw new Error(`Only ${blocksFound} of ${blockCount} blocks were found on the street map`)
}
const published = join(out, 'permits.json')
if (existsSync(published) && !process.env.ALLOW_SHRINK) {
  const before = (JSON.parse(readFileSync(published, 'utf8')) as Dataset).permits.length
  if (counted.length < before * SHRINK_LIMIT) {
    throw new Error(`Permits fell from ${before} to ${counted.length}. If that's right, rerun with ALLOW_SHRINK=1`)
  }
}

mkdirSync(out, { recursive: true })
writeFileSync(join(out, 'permits.json'), JSON.stringify(dataset))
writeFileSync(join(out, 'heat.json'), JSON.stringify(heatRows))
writeFileSync(join(out, 'zips.json'), simplified['zips.json'])

const pct = (a: number, b: number) => `${a}/${b} (${((100 * a) / b).toFixed(1)}%)`
console.log(`${csvPath}: ${permits.length} permits, ${counted.length} in ${months[0]} to ${months.at(-1)}`)
console.log(`blocks placed: ${pct(blocksFound, blockCount)}; permits on map: ${pct(dataset.permits.filter((p) => p[3]).length, counted.length)}`)
console.log('types:', Object.fromEntries(typeCounts))
console.log(`permits without a usable zip: ${withoutZip}; unknown zips:`, Object.fromEntries(unknownZips))
console.log(`zips folded into a neighbor by location:`, folded)
const dropped = [...misplaced].sort((a, b) => b[1] - a[1])
console.log(`zips dropped for being over a mile from the permit's blocks: ${dropped.reduce((n, d) => n + d[1], 0)}`)
if (process.env.SHOW_MISSED) console.log(dropped.slice(0, 40))
if (process.env.SHOW_MISSED) console.log([...missed].sort((a, b) => b[1] - a[1]).slice(0, 60))
