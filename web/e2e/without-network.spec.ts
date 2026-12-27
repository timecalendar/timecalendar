import { expect as baseExpect, type Page, test } from "@playwright/test"

// The parts of the website that it downloads later, when the connection drops before. Each
// browser has its own way with a module that it could not get.

const expect = baseExpect.configure({ timeout: 10_000 })
test.use({ timezoneId: "Europe/Paris" })
test.beforeEach(({ page }) =>
  page.clock.setFixedTime(new Date("2026-10-14T08:00:00Z")),
)

const GRID = /\/TimedCalendarGrid-[^/]*\.js$/

const button = (page: Page, name: string | RegExp) =>
  page.getByRole("button", { name })
const tiles = (page: Page) => page.locator(".tc-event-tile")
const errors = (page: Page) => page.getByText("Une erreur est survenue")

const openForm = async (page: Page) => {
  await button(page, /^(Créer un|Nouvel) événement/).click()
  await page.getByLabel("Titre", { exact: true }).fill("Basket")
}

test("draws the first event that is added without a network", async ({
  page,
  context,
}) => {
  await page.goto("/app")
  await page.waitForLoadState("networkidle")
  await context.setOffline(true)
  await openForm(page)
  await expect(page.getByRole("combobox", { name: "Répéter" })).toBeVisible()
  await button(page, "Enregistrer").click()
  await expect(tiles(page)).toHaveCount(1)
  await expect(errors(page)).toHaveCount(0)
})

test("downloads the calendar again without a reload", async ({ page }) => {
  // Three more tries, 7 seconds in all, before it says so.
  await page.route(GRID, (route) => route.abort())
  await page.goto("/app")
  await openForm(page)
  await button(page, "Enregistrer").click()
  await expect(errors(page)).toBeVisible({ timeout: 20_000 })
  // Only the calendar is missing: the rest of the page still works.
  await expect(button(page, "Période suivante")).toBeVisible()
  await page.unroute(GRID)
  await button(page, "Réessayer").click()
  await expect(tiles(page)).toHaveCount(1)
})

test("asks again for the calendar only", async ({ page, context }) => {
  await page.route(GRID, (route) => route.abort())
  await page.goto("/app")
  await openForm(page)
  const repeat = page.getByRole("combobox", { name: "Répéter" })
  await expect(repeat).toBeVisible()
  await button(page, "Enregistrer").click()
  await expect(errors(page)).toBeVisible({ timeout: 20_000 })
  await context.setOffline(true)
  await button(page, "Réessayer").click()
  await expect(errors(page)).toHaveCount(0)
  // What the page knew before is still there.
  await openForm(page)
  await expect(repeat).toBeVisible()
})

test("downloads no calendar of a computer on a phone", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  const scripts: string[] = []
  page.on("request", (request) => scripts.push(new URL(request.url()).pathname))
  await page.goto("/app")
  await page.waitForLoadState("networkidle")
  await openForm(page)
  await button(page, "Enregistrer").click()
  await expect(page.getByText("Basket").first()).toBeVisible()
  await page.waitForLoadState("networkidle")
  expect(scripts.some((path) => path.endsWith(".js"))).toBe(true)
  expect(scripts.filter((path) => GRID.test(path))).toEqual([])
})
