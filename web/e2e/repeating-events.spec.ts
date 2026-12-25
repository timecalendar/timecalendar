import { expect as baseExpect, test, type Page } from "@playwright/test"

// Basketball, every Thursday from 15 October to 17 December 2026. The practice of 22
// October is moved to Friday 23, and the one of 5 November is removed. Nothing on the
// website makes a series yet: another device of the student did.

const expect = baseExpect.configure({ timeout: 10_000 })
test.use({ timezoneId: "Europe/Paris" })

const EVENT = { title: "Basket", color: "#E91E63", location: "Gymnase" }
const ROWS = {
  personalEvents: [
    {
      ...EVENT,
      id: "basket",
      time: { start: "2026-10-15T16:30:00Z", end: "2026-10-15T18:00:00Z" },
      repeat: {
        from: "2026-10-15",
        shift: 0,
        every: 1,
        unit: "week",
        weekdays: null,
        until: "2026-12-17",
        zone: "Europe/Paris",
      },
    },
    {
      ...EVENT,
      id: "friday-23",
      time: { start: "2026-10-23T16:30:00Z", end: "2026-10-23T18:00:00Z" },
      repeat: null,
      partOf: { event: "basket", day: "2026-10-22" },
    },
  ],
  dateMarks: [
    {
      id: "hidden",
      date: { event: "basket", day: "2026-11-05" },
      hidden: true,
    },
  ],
}

/** The browser of a student, opened on Wednesday 21 October 2026. */
async function open(page: Page) {
  await page.clock.setFixedTime(new Date("2026-10-21T08:00:00Z"))
  await page.goto("/app")
  await expect(
    page.getByRole("heading", { name: /Ajoutez votre emploi du temps/i }),
  ).toBeVisible()
  // The app is closed while the rows are written.
  await page.goto("/robots.txt")
  await page.evaluate(
    (tables) =>
      new Promise<void>((resolve, reject) => {
        const request = indexedDB.open("tc-local")
        request.onerror = () => reject(request.error!)
        request.onsuccess = () => {
          const database = request.result
          const names = Object.keys(tables) as (keyof typeof tables)[]
          const writing = database.transaction(names, "readwrite")
          for (const name of names)
            for (const row of tables[name]) writing.objectStore(name).put(row)
          writing.onerror = () => reject(writing.error!)
          writing.oncomplete = () => {
            database.close()
            resolve()
          }
        }
      }),
    ROWS,
  )
  await page.goto("/app")
}

const RULE = "Tous les jeudis, jusqu’au 17 décembre 2026"
const tiles = (page: Page) => page.locator(".tc-event-tile")
const details = (page: Page) => page.getByRole("dialog", { name: "Basket" })
const goOn = (page: Page) =>
  page.getByRole("button", { name: "Période suivante" })

test("shows a series on its days, with its rule in the details", async ({
  page,
}) => {
  await open(page)
  // The week of the changed date, which is the only one of its week.
  await expect(tiles(page)).toHaveCount(1)
  await expect(
    tiles(page).getByRole("img", { name: "se répète" }),
  ).toBeVisible()
  await tiles(page).click()
  await expect(details(page)).toContainText(/vendredi 23 octobre/i)
  await expect(details(page)).toContainText(RULE)
  await expect(details(page)).toContainText("Modifié pour cette date")
  // Nothing changes a date yet.
  for (const name of ["Modifier", "Supprimer"])
    await expect(details(page).getByRole("button", { name })).toHaveCount(0)
  await page.keyboard.press("Escape")
  await expect(details(page)).toBeHidden()

  await goOn(page).click()
  await expect(tiles(page)).toHaveCount(1)
  await tiles(page).click()
  await expect(details(page)).toContainText(/jeudi 29 octobre/i)
  await expect(details(page)).toContainText(RULE)
  await expect(details(page)).not.toContainText("Modifié")
  await page.keyboard.press("Escape")
  await expect(details(page)).toBeHidden()

  // The removed date, then the one after it.
  await goOn(page).click()
  await expect(tiles(page)).toHaveCount(0)
  await goOn(page).click()
  await expect(tiles(page)).toHaveCount(1)
})

test("finds the next date of a series, on one line", async ({ page }) => {
  await open(page)
  await page.getByRole("button", { name: "Rechercher un cours" }).click()
  await page.getByRole("combobox").fill("basket")
  await expect(page.getByRole("option")).toHaveCount(1)
  await expect(page.getByRole("option")).toContainText("23 oct")
  await page.getByRole("option").click()
  await expect(details(page)).toContainText(/vendredi 23 octobre/i)
})

test("keeps the symbol out of a tile that is too small", async ({ page }) => {
  await open(page)
  const symbol = tiles(page).getByRole("img", { name: "se répète" })
  await expect(symbol).toBeVisible()
  // What a reader of screens says stays when the drawing goes.
  await tiles(page).evaluate((tile) => {
    tile.parentElement!.style.width = "4rem"
  })
  await expect(symbol.locator("svg")).toBeHidden()
  await expect(symbol).toBeAttached()
})
