import { expect, test, type Page } from "@playwright/test"

// The place of a reader in a page that arrives before its scripts.

const scrollTo = (page: Page, y: number) =>
  page.evaluate((top) => window.scrollTo(0, top), y)
const place = (page: Page) => page.evaluate(() => window.scrollY)
/** React has the page. Then the router needs a moment to place it. */
const wakesUp = async (page: Page) => {
  await page.waitForFunction(() =>
    Object.keys(document).some((key) => key.startsWith("__reactContainer$")),
  )
  await page.waitForTimeout(1000)
}

test("stays where the reader has scrolled before the scripts came", async ({
  page,
}) => {
  let release = () => {}
  const released = new Promise<void>((resolve) => (release = resolve))
  await page.route(/\/assets\/.*\.js/, async (route) => {
    await released
    await route.continue()
  })
  await page.goto("/support", { waitUntil: "commit" })
  await expect(page.getByRole("contentinfo")).toBeAttached()
  await expect
    .poll(async () => {
      await scrollTo(page, 600)
      return place(page)
    })
    .toBe(600)
  release()
  await wakesUp(page)
  expect(await place(page)).toBe(600)

  // From there, the router places each page as before.
  await scrollTo(page, 500)
  await page.reload()
  await wakesUp(page)
  expect(await place(page)).toBe(500)
  await page
    .getByRole("navigation", { name: "Navigation principale" })
    .getByRole("link", { name: "À propos" })
    .click()
  await expect(page).toHaveURL(/\/about$/)
  await expect.poll(() => place(page)).toBe(0)
  await page.goBack()
  await expect(page).toHaveURL(/\/support$/)
  await expect.poll(() => place(page)).toBe(500)
})
