/**
 * Six steps of Fabio Crameri's "lajolla" scientific colour map, light to dark, picked at
 * equal steps of lightness so they stay in order for colour-blind readers and in grayscale.
 * https://www.fabiocrameri.ch/colourmaps/ (doi.org/10.5281/zenodo.1243862, MIT license)
 */
export const HEAT_COLORS = ['#f5d46b', '#eaa153', '#dd684e', '#ad4746', '#6e362d', '#372411']

/** Permits are extremely uneven, so each step up means this many times more activity. */
export const STEP_RATIO = 2.5
const DARKEST_FROM = 0.95

/** Alternating density threshold and color, for a MapLibre "step" expression. */
export const heatSteps = HEAT_COLORS.flatMap((color, i) =>
  [DARKEST_FROM / STEP_RATIO ** (HEAT_COLORS.length - 1 - i), color])
