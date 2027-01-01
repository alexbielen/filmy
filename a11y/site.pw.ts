import AxeBuilder from '@axe-core/playwright'
import { expect, type Page, test } from '@playwright/test'

const WCAG_22_AA = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice']

const zipField = (page: Page) => page.getByLabel('Your NYC zip code')

async function lookUp(page: Page, zip: string) {
  await zipField(page).fill(zip)
  await page.keyboard.press('Enter')
}

async function expectNoViolations(page: Page) {
  const { violations } = await new AxeBuilder({ page }).withTags(WCAG_22_AA).analyze()
  expect(violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`)).toEqual([])
}

test.beforeEach(async ({ page }) => {
  // The site works without the street basemap, so tests don't depend on someone else's server.
  await page.route('**/tiles.openfreemap.org/**', (r) => r.abort())
  await page.goto('/')
  await page.locator('.legend').waitFor()
})

test('has no automatically detectable WCAG 2.2 AA violations', async ({ page }) => {
  await expectNoViolations(page)
  await page.getByText('How this is counted').click()
  await expectNoViolations(page)
  await lookUp(page, '90210')
  await expectNoViolations(page)
  await lookUp(page, '11222')
  await page.getByText('Show as a table').click()
  await expectNoViolations(page)
})

test('explains a bad zip code and moves focus to it', async ({ page }) => {
  await zipField(page).fill('90210')
  await page.getByRole('button', { name: 'Look up' }).click()
  await expect(page.getByRole('alert')).toHaveText(/90210 isn't a New York City zip code/)
  await expect(zipField(page)).toBeFocused()
  await expect(zipField(page)).toHaveAttribute('aria-invalid', 'true')
  await expect(zipField(page)).toHaveAccessibleDescription(/isn't a New York City zip code/)
})

test('announces a short summary of the result', async ({ page }) => {
  await lookUp(page, '11222')
  await expect(page.getByRole('status')).toHaveText(/^11222, Brooklyn: about [\d,]+ film shoots per year, .+\. Rank \d+ of 177\.$/)
})

test('keeps focus on the page after clearing a result', async ({ page }) => {
  await lookUp(page, '11222')
  await page.getByRole('button', { name: 'Clear' }).click()
  await expect(zipField(page)).toBeFocused()
})

test('dismisses a permit type tooltip with Escape', async ({ page }) => {
  const tip = page.locator('[role=tooltip]').first()
  await zipField(page).focus()
  await page.keyboard.press('Tab')
  await page.keyboard.press('Tab')
  await expect(tip).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(tip).toBeHidden()
})

test('describes the map in words', async ({ page }) => {
  await expect(page.getByRole('region', { name: 'Heat map of film shoots' })).toContainText(/The busiest zip codes are \d{5} in \w+/)
})

test('has targets of at least 24 pixels', async ({ page }) => {
  await lookUp(page, '11222')
  // Links inside a sentence are exempt; the only others belong to the map's credit line.
  const small = await page.locator('button:visible, summary:visible, label:visible, input[inputmode]:visible').evaluateAll((all) =>
    all.filter((e) => e.getAttribute('for') !== 'zip').flatMap((e) => {
      const { width, height } = e.getBoundingClientRect()
      return width < 24 || height < 24 ? [`${e.textContent?.trim()} ${width}x${height}`] : []
    }))
  expect(small).toEqual([])
})

test('fits a 320 pixel wide screen without sideways scrolling', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 })
  await lookUp(page, '11222')
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320)
  // The map's legend and zoom buttons share a corner, both for the city and for one zip.
  const gap = () => page.evaluate(() =>
    document.querySelector('.maplibregl-ctrl-group')!.getBoundingClientRect().left - document.querySelector('.legend')!.getBoundingClientRect().right)
  expect(await gap()).toBeGreaterThan(0)
  await page.getByRole('button', { name: 'Clear' }).click()
  expect(await gap()).toBeGreaterThan(0)
})

test('stays readable with WCAG text spacing', async ({ page }) => {
  await lookUp(page, '11222')
  await page.addStyleTag({ content: '* { line-height: 1.5 !important; letter-spacing: 0.12em !important; word-spacing: 0.16em !important }' })
  const cut = await page.locator('main :is(h1, h2, p, dt, dd, button, summary, label)').evaluateAll((all) =>
    all.filter((e) => e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).display !== 'inline' && getComputedStyle(e).position !== 'absolute')
      .map((e) => e.textContent?.trim()))
  expect(cut).toEqual([])
})

test('night mode follows the device, and the toggle overrides it', async ({ page }) => {
  const toggle = page.getByRole('switch', { name: 'Night mode' })
  const theme = () => page.evaluate(() => document.documentElement.dataset.theme)
  const deviceIsDark = await page.evaluate(() => matchMedia('(prefers-color-scheme: dark)').matches)
  const [same, other] = deviceIsDark ? ['dark', 'light'] : ['light', 'dark']
  await expect(toggle).toHaveAttribute('aria-checked', String(deviceIsDark))
  expect(await theme()).toBe(same)

  await toggle.press('Space')
  await expect(toggle).toHaveAttribute('aria-checked', String(!deviceIsDark))
  expect(await theme()).toBe(other)
  await page.reload()
  await expect(toggle).toHaveAttribute('aria-checked', String(!deviceIsDark))

  // Back to the device's setting, so it follows the device again.
  await toggle.click()
  expect(await theme()).toBe(same)
  await page.emulateMedia({ colorScheme: deviceIsDark ? 'light' : 'dark' })
  await expect(toggle).toHaveAttribute('aria-checked', String(!deviceIsDark))
})

test('looking up the same zip again recenters the map', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await lookUp(page, '11222')
  const canvas = page.locator('.maplibregl-canvas')
  const picture = async () => (await canvas.screenshot()).toString('base64')
  /** Share of pixels that clearly changed. */
  const changed = async (before: string) => page.evaluate(async (pictures) => {
    const [a, b] = await Promise.all(pictures.map(async (base64) => {
      const image = new Image()
      image.src = `data:image/png;base64,${base64}`
      await image.decode()
      const draw = new OffscreenCanvas(image.width, image.height).getContext('2d')!
      draw.drawImage(image, 0, 0)
      return draw.getImageData(0, 0, image.width, image.height).data
    }))
    return a.filter((value, i) => Math.abs(value - b[i]) > 40).length / a.length
  }, [before, await picture()])

  await page.waitForTimeout(1000)
  const centered = await picture()
  await page.getByRole('button', { name: 'Zoom out' }).click()
  await page.waitForTimeout(500)
  expect(await changed(centered)).toBeGreaterThan(0.05)
  await page.getByRole('button', { name: 'Look up' }).click()
  await expect.poll(() => changed(centered)).toBeLessThan(0.005)
})

test('tapping the map on a narrow screen leaves the page where it was', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 800 })
  const map = page.locator('.map')
  await map.evaluate((e) => e.scrollIntoView({ block: 'end' }))
  await page.waitForTimeout(500)
  const top = () => map.evaluate((e) => Math.round(e.getBoundingClientRect().top))
  const before = await top()
  // A little southeast of the middle, which is the East River.
  const { width, height } = (await map.boundingBox())!
  await map.locator('canvas').click({ position: { x: width / 2 + 20, y: height / 2 + 25 } })
  await expect(page.getByRole('status')).toHaveText(/^\d{5}, /)
  await page.waitForTimeout(1000)
  expect(Math.abs((await top()) - before)).toBeLessThanOrEqual(1)
})
