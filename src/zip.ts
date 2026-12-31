import type { Dataset, Stats, ZipStats } from './types.ts'

export function findZip(text: string, data: Dataset): { zip: string; entered: string } | null {
  const entered = text.trim()
  const zip = data.zips.some(([z]) => z === entered) ? entered : data.aliases[entered]
  return zip ? { zip, entered } : null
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
