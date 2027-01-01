import { expect, test } from 'vitest'
import { isInOrBeside, isInside, peakIntensity, type WeightedPoint } from '../src/zipHeat.ts'

const square = (a: number, b: number) => [[a, a], [b, a], [b, b], [a, b], [a, a]]
const withHole = [[square(0, 10), square(4, 6)]]

test('finds points inside a zip, minus its holes', () => {
  expect(isInside([1, 1], withHole)).toBe(true)
  expect(isInside([5, 5], withHole)).toBe(false)
  expect(isInside([11, 1], withHole)).toBe(false)
  expect(isInside([21, 21], [...withHole, [square(20, 22)]])).toBe(true)
})

test("counts a street along the zip's edge", () => {
  expect(isInOrBeside([10.0001, 1], withHole)).toBe(true)
  expect(isInOrBeside([10.001, 1], withHole)).toBe(false)
})

test('scales heat to the zip it is in', () => {
  const quiet: WeightedPoint[] = [[-74, 40.7, 1]]
  const busy: WeightedPoint[] = [[-74, 40.7, 100]]
  // A lone point peaks at 0.3989 * weight * intensity, which should be the top color, 1.
  expect(0.3989 * peakIntensity(quiet, 14, 38)).toBeCloseTo(1)
  expect(0.3989 * 100 * peakIntensity(busy, 14, 38)).toBeCloseTo(1)
  expect(peakIntensity([], 14, 38)).toBe(0)
  expect(peakIntensity([[-74, 40.7, 0]], 14, 38)).toBe(0)
})
