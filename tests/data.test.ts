import { expect, test } from 'vitest'
import { completeMonths, durationHours, parseDate, parsePermits, permitMonth } from '../scripts/permits.ts'
import { normalizeStreet, parseBlocks, resample, StreetIndex, type CenterlineRow } from '../scripts/streets.ts'
import { cleanZip, compareToCity, findZip } from '../src/zip.ts'
import { summarize } from '../src/stats.ts'
import type { Dataset } from '../src/types.ts'

const HEADER = 'EventID,EventType,StartDateTime,EndDateTime,EnteredOn,EventAgency,ParkingHeld,Borough,CommunityBoard(s),PolicePrecinct(s),Category,SubCategoryName,Country,ZipCode(s)'

test('parses 12-hour times, including noon and midnight', () => {
  expect(parseDate('09/30/2026 12:00:00 AM')?.toISOString()).toBe('2026-09-30T00:00:00.000Z')
  expect(parseDate('9/30/2026 12:01 PM')?.toISOString()).toBe('2026-09-30T12:01:00.000Z')
  expect(parseDate('')).toBeNull()
})

test('recovers rows whose columns were shuffled', () => {
  const csv = `${HEADER}
1,Shooting Permit,09/30/2026 09:00:00 AM,09/30/2026 09:30:00 PM,09/29/2026 02:13:05 PM,Agency,A between B and C,Manhattan,1,1,Film,Feature,USA,"10029, 10128, 10029,"
2,Agency,,04/21/2026 08:00:00 AM,,04/21/2026 08:00 PM,Brooklyn,Shooting Permit,D between E and F,1,4/13/2026 3:46:01 PM,Film,Feature,"94,"`
  const [a, b] = parsePermits(csv)
  expect(a.zips).toEqual(['10029', '10128'])
  expect(durationHours(a)).toBe(12.5)
  expect(b).toMatchObject({ borough: 'Brooklyn', type: 'Shooting Permit', blocks: 'D between E and F', zips: [] })
  expect(durationHours(b)).toBe(12)
})

test('a missing or backwards time gives no duration but still a month', () => {
  const end = parseDate('02/08/2026 11:00:00 AM')
  expect(durationHours({ start: null, end })).toBeNull()
  expect(durationHours({ start: parseDate('02/08/2026 12:00:00 PM'), end })).toBeNull()
  expect(permitMonth({ start: null, end })).toBe('2026-02')
})

test('drops the newest month unless it was entered to its end', () => {
  const permit = (start: string, entered: string) =>
    ({ id: '', type: '', borough: '', blocks: '', zips: [], end: null, start: parseDate(start), entered: parseDate(entered) })
  const first = permit('11/15/2025 09:00:00 AM', '11/14/2025 09:00:00 AM')
  expect(completeMonths([first, permit('01/12/2026 09:00:00 AM', '01/11/2026 09:00:00 AM')])).toEqual(['2025-11', '2025-12'])
  expect(completeMonths([first, permit('02/01/2026 09:00:00 AM', '01/30/2026 09:00:00 AM')])).toEqual(['2025-11', '2025-12', '2026-01'])
})

test('normalizes permit street names to centerline names', () => {
  expect(normalizeStreet('EAST   98 STREET')).toBe('E 98 ST')
  expect(normalizeStreet("St. John's Pl")).toBe('ST JOHNS PL')
  expect(normalizeStreet('Avenue of the Americas')).toBe('6 AVE')
  expect(parseBlocks('A between B and C,  A between B and C, Manhattan')).toEqual([{ on: 'A', from: 'B', to: 'C' }])
})

test('places a block between its two cross streets', () => {
  const row = (name: string, zip: string, ...line: [number, number][]): CenterlineRow =>
    ({ full_street_name: name, boroughcode: '1', l_zip: zip, r_zip: zip, rw_type: '1', the_geom: { coordinates: [line] } })
  const index = new StreetIndex([
    row('5 AVE', '10001', [-73.9, 40.7], [-73.9, 40.701]),
    row('5 AVE', '10001', [-73.9, 40.701], [-73.9, 40.702]),
    row('5 AVE', '10001', [-73.9, 40.702], [-73.9, 40.703]),
    row('E 1 ST', '10001', [-73.9, 40.7], [-73.89, 40.7]),
    row('E 3 ST', '10001', [-73.9, 40.702], [-73.89, 40.702]),
  ])
  const pts = index.locate('5 AVENUE', 'EAST 1 STREET', 'EAST 3 STREET', 'Manhattan', ['10001'])
  expect(pts.length).toBe(4)
  for (const [, lat] of pts) expect(lat > 40.7 && lat < 40.702).toBe(true)
  // Borough mislabeled on the permit: the zip still finds it.
  expect(index.locate('5 AVENUE', 'EAST 1 STREET', 'EAST 3 STREET', 'Queens', ['10001'])).toEqual(pts)
  expect(index.locate('5 AVENUE', 'EAST 1 STREET', 'EAST 3 STREET', 'Manhattan', ['10009'])).toEqual([])
  expect(resample([[0, 0], [0, 0]])).toEqual([[0, 0]])
})

test('summarizes only the chosen permit types, using medians', () => {
  const data: Dataset = {
    months: Array.from({ length: 12 }, (_, i) => `2024-${String(i + 1).padStart(2, '0')}`),
    types: ['Shooting Permit', 'Rigging Permit'],
    zips: [['11101', 'Queens'], ['10001', 'Manhattan'], ['10314', 'Staten Island']],
    aliases: { '11109': '11101' },
    permits: [
      [0, 0, 10, 1, [0, 1]], [0, 0, 14, 1, [0]], [0, 1, null, 0, [0]],
      [1, 5, 400, 1, [0]],
    ],
  }
  const filming = summarize(data, new Set([0]))
  expect(filming).toMatchObject({ permits: 3, mapped: 2, city: { medianTotal: 1, medianHours: 12 } })
  expect(filming.zips['11101']).toMatchObject({ total: 3, rank: 1, medianHours: 12 })
  expect(filming.zips['11101'].monthly.slice(0, 2)).toEqual([2, 1])
  expect(filming.zips['10314']).toMatchObject({ total: 0, rank: 3, medianHours: null })
  expect(compareToCity(filming.zips['11101'], filming)).toEqual({ perYear: 3, perMonth: 0.25, cityPerYear: 1, cityPerMonth: 1 / 12 })
  // One 400-hour permit moves the mean to 141 hours, but the median only to 14.
  expect(summarize(data, new Set([0, 1])).zips['11101']).toMatchObject({ total: 4, medianHours: 14 })
  expect(summarize(data, new Set())).toMatchObject({ permits: 0, city: { medianTotal: 0, medianHours: null } })

  expect(findZip('11109', data)).toEqual({ zip: '11101', entered: '11109' })
  expect(findZip('', data)).toEqual({ error: expect.stringContaining('Enter a zip code') })
  expect(findZip('1122', data)).toEqual({ error: expect.stringContaining('all five digits') })
  expect(findZip('90210', data)).toEqual({ error: expect.stringContaining("isn't a New York City zip code") })
  expect(findZip('11501', data)).toEqual({ error: expect.stringContaining("isn't a New York City zip code") })
  expect(findZip('10008', data)).toEqual({ error: expect.stringContaining('PO box') })
})

test('keeps only the digits of a typed or pasted zip', () => {
  expect(cleanZip(' 11222-1234')).toBe('11222')
  expect(cleanZip('abc')).toBe('')
})
