/** [type index, month index, length in hours, is on the map, zip indexes] */
export type PermitRow = [type: number, month: number, hours: number | null, mapped: 0 | 1, zips: number[]]

/** Shape of public/data/permits.json, written by scripts/build-data.ts. */
export interface Dataset {
  /** Complete months covered, as "YYYY-MM". */
  months: string[]
  /** Permit types as the city names them, most common first. */
  types: string[]
  zips: [zip: string, borough: string][]
  /** Mailing zips counted as part of a neighboring zip, e.g. 10020 -> 10019. */
  aliases: Record<string, string>
  permits: PermitRow[]
}

/** [lon, lat, then one weight per entry in Dataset.types] */
export type HeatRow = number[]

export interface ZipStats {
  borough: string
  /** Permits starting in each month of `months`. */
  monthly: number[]
  total: number
  /** Among zips; 1 is the busiest. */
  rank: number
  /** Median length of permits with usable start and end times. */
  medianHours: number | null
}

/** Numbers for the permit types currently switched on. */
export interface Stats {
  months: string[]
  permits: number
  /** Permits whose blocks were found on the street map. */
  mapped: number
  zips: Record<string, ZipStats>
  /** The middle zip's total, and the middle permit's length citywide. */
  city: { medianTotal: number; medianHours: number | null }
}
