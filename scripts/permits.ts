// Reads the NYC film permit CSV and irons out its quirks.
import { csvParseRows } from 'd3-dsv'

export interface Permit {
  id: string
  type: string
  borough: string
  /** Wall-clock times stored as UTC so results don't depend on the machine's timezone. */
  start: Date | null
  end: Date | null
  entered: Date | null
  blocks: string
  zips: string[]
}

const BOROUGHS = new Set(['Manhattan', 'Bronx', 'Brooklyn', 'Queens', 'Staten Island'])

/** Parses "09/30/2026 09:00:00 AM"; seconds and zero-padding are optional. */
export function parseDate(text: string): Date | null {
  const m = text.trim().match(/^(\d{1,2})\/(\d{1,2})\/(\d{4}) (\d{1,2}):(\d{2})(?::(\d{2}))? (AM|PM)$/)
  if (!m) return null
  const hour = (Number(m[4]) % 12) + (m[7] === 'PM' ? 12 : 0)
  return new Date(Date.UTC(+m[3], +m[1] - 1, +m[2], hour, +m[5], +(m[6] ?? 0)))
}

export function parsePermits(csv: string): Permit[] {
  const [header, ...rows] = csvParseRows(csv.replace(/^\uFEFF/, ''))
  const expected = ['EventID', 'EventType', 'StartDateTime', 'EndDateTime', 'EnteredOn', 'EventAgency',
    'ParkingHeld', 'Borough', 'CommunityBoard(s)', 'PolicePrecinct(s)', 'Category', 'SubCategoryName', 'Country', 'ZipCode(s)']
  if (header?.join() !== expected.join()) throw new Error(`Unexpected CSV columns: ${header?.join()}`)

  return rows.map((r) => {
    // A handful of rows were exported with their columns in a different order, and
    // with no zip code. The agency name landing in EventType gives them away.
    const shuffled = !BOROUGHS.has(r[7])
    const f = shuffled
      ? { type: r[7], start: r[3], end: r[5], entered: r[10], blocks: r[8], borough: r[6], zips: '' }
      : { type: r[1], start: r[2], end: r[3], entered: r[4], blocks: r[6], borough: r[7], zips: r[13] }
    if (!BOROUGHS.has(f.borough)) throw new Error(`Permit ${r[0]}: can't find a borough in the row`)
    return {
      id: r[0],
      type: f.type,
      borough: f.borough,
      start: parseDate(f.start),
      end: parseDate(f.end),
      entered: parseDate(f.entered),
      blocks: f.blocks,
      zips: [...new Set(f.zips.match(/\b\d{5}\b/g) ?? [])],
    }
  })
}

/** Permit length in hours, or null when a time is missing or the end isn't after the start. */
export function durationHours(p: Pick<Permit, 'start' | 'end'>): number | null {
  if (!p.start || !p.end) return null
  const hours = (p.end.getTime() - p.start.getTime()) / 3_600_000
  return hours > 0 ? hours : null
}

/** "2026-09". Falls back to the end date for the ~2% of permits with no start. */
export function permitMonth(p: Pick<Permit, 'start' | 'end'>): string | null {
  return (p.start ?? p.end)?.toISOString().slice(0, 7) ?? null
}

/**
 * Every complete month in the data. The newest month counts as complete only if
 * permits were still being entered in its last three days.
 */
export function completeMonths(permits: Permit[]): string[] {
  const months = permits.map(permitMonth).filter((m) => m !== null).sort()
  const last = new Date(Math.max(...permits.map((p) => p.entered?.getTime() ?? 0)))
  const [y, m] = [last.getUTCFullYear(), last.getUTCMonth()]
  const daysInMonth = new Date(Date.UTC(y, m + 1, 0)).getUTCDate()
  const end = Date.UTC(y, last.getUTCDate() > daysInMonth - 3 ? m : m - 1, 1)
  const out: string[] = []
  const [y0, m0] = months[0].split('-').map(Number)
  for (let i = 0; Date.UTC(y0, m0 - 1 + i, 1) <= end; i++) {
    out.push(new Date(Date.UTC(y0, m0 - 1 + i, 1)).toISOString().slice(0, 7))
  }
  return out
}
