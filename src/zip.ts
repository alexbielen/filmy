import type { Dataset, Stats, ZipStats } from './types.ts'

/** Digits only, so spaces, letters and ZIP+4 endings can't be entered. */
export const cleanZip = (text: string) => text.replace(/\D/g, '').slice(0, 5)

// The first three digits used in the five boroughs. (110 also covers part of Nassau.)
const NYC_PREFIXES = new Set(['100', '101', '102', '103', '104', '110', '111', '112', '113', '114', '116'])

export type ZipLookup = { zip: string; entered: string } | { error: string }

/** Finds the area for a zip code, or explains why there isn't one. */
export function findZip(entered: string, data: Dataset): ZipLookup {
  if (!entered) return { error: 'Enter a zip code, like 11222.' }
  if (!/^\d{5}$/.test(entered)) return { error: 'Enter all five digits of the zip code, like 11222.' }
  const zip = data.zips.some(([z]) => z === entered) ? entered : data.aliases[entered]
  if (zip) return { zip, entered }
  return {
    error: NYC_PREFIXES.has(entered.slice(0, 3))
      ? `We can't match ${entered} to a neighborhood. If it's a PO box or a single building, try a nearby zip code.`
      : `${entered} isn't a New York City zip code. Try one in the five boroughs, like 11222.`,
  }
}

export function compareToCity(z: ZipStats, stats: Stats) {
  const months = stats.months.length
  return {
    perYear: (z.total / months) * 12,
    perMonth: z.total / months,
    cityPerYear: (stats.city.medianTotal / months) * 12,
    cityPerMonth: stats.city.medianTotal / months,
  }
}
