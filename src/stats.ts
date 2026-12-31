import { median } from './math.ts'
import type { Dataset, Stats } from './types.ts'

const medianOrNull = (xs: number[]) => (xs.length ? median(xs) : null)

/** Counts and medians over the permits whose type index is in `types`. */
export function summarize(data: Dataset, types: ReadonlySet<number>): Stats {
  const zips = data.zips.map(() => ({ monthly: data.months.map(() => 0), total: 0, hours: [] as number[] }))
  const cityHours: number[] = []
  let permits = 0
  let mapped = 0
  for (const [type, month, hours, isMapped, zipIndexes] of data.permits) {
    if (!types.has(type)) continue
    permits++
    mapped += isMapped
    if (hours !== null) cityHours.push(hours)
    for (const i of zipIndexes) {
      zips[i].total++
      zips[i].monthly[month]++
      if (hours !== null) zips[i].hours.push(hours)
    }
  }
  const totals = zips.map((z) => z.total)
  return {
    months: data.months,
    permits,
    mapped,
    zips: Object.fromEntries(zips.map((z, i) => [data.zips[i][0], {
      borough: data.zips[i][1],
      monthly: z.monthly,
      total: z.total,
      rank: totals.filter((t) => t > z.total).length + 1,
      medianHours: medianOrNull(z.hours),
    }])),
    city: { medianTotal: median(totals), medianHours: medianOrNull(cityHours) },
  }
}
