/** Whole numbers from 10 up, one decimal below ("1.7", "3", "46"). */
export const count = (n: number) =>
  n.toLocaleString('en-US', { maximumFractionDigits: Math.abs(n) < 10 ? 1 : 0 })

/** The value `count` displays, so sums and differences agree with the numbers on screen. */
export const asShown = (n: number) => Number(n.toFixed(Math.abs(n) < 10 ? 1 : 0))

export const oneDecimal = (n: number) => n.toLocaleString('en-US', { maximumFractionDigits: 1 })

export const monthName = (month: string, style: 'long' | 'short' = 'long') =>
  new Date(`${month}-15T00:00:00Z`).toLocaleDateString('en-US', { month: style, year: 'numeric', timeZone: 'UTC' })

export function ordinal(n: number): string {
  const suffix = { one: 'st', two: 'nd', few: 'rd', other: 'th' } as Record<string, string>
  return n + suffix[new Intl.PluralRules('en-US', { type: 'ordinal' }).select(n)]
}
