import { expect as baseExpect, test, type Page } from "@playwright/test"
import { readTheQuestion } from "./seriesQuestion"

// Basketball, every Thursday from 15 October to 17 December 2026. The practice of 22
// October is moved to Friday 23, and the one of 5 November is removed: 9 are left. Another
// device of the student made it.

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

// Everything below is done with the keyboard only.

const button = (page: Page, name: string) =>
  page.getByRole("button", { name, exact: true })
const radio = (page: Page, name: string) => page.getByRole("radio", { name })
/** "Cet événement", where the question starts. */
const first = (page: Page) => page.getByRole("radio").first()

/** What takes the focus of the keyboard for an event of the week. */
const tile = (page: Page) =>
  page.locator("[tabindex='0']", { has: page.locator(".tc-event-tile") }).last()
const title = (page: Page) => page.getByRole("heading", { level: 1 })

/** Presses Tab until the focus is on the button, as a student without a mouse does. */
async function tabTo(page: Page, name: string) {
  for (let presses = 0; presses < 30; presses++) {
    await page.keyboard.press("Tab")
    const isThere = await button(page, name).evaluate(
      (found) => found === document.activeElement,
    )
    if (isThere) return
  }
  throw new Error(`Tab does not reach ${name}`)
}

/** The details of Thursday 29 October, two dates after the first one. */
async function openThe29th(page: Page) {
  await open(page)
  await goOn(page).press("Enter")
  await expect(title(page)).toContainText("26")
  await tile(page).press("Enter")
  await expect(details(page)).toContainText(/jeudi 29 octobre/i)
}

/** How many events show in each week, from the one of 19 October on. */
async function expectWeeks(page: Page, counts: readonly number[]) {
  await page.goto("/app")
  for (const [week, count] of counts.entries()) {
    if (week > 0) {
      const before = await title(page).textContent()
      await goOn(page).click()
      await expect(title(page)).not.toHaveText(before!)
    }
    await expect(tiles(page)).toHaveCount(count)
  }
}

const undo = async (page: Page, message: string) => {
  const notice = page.locator("[data-sonner-toast]", { hasText: message })
  await expect(notice).toBeVisible()
  await notice.getByRole("button", { name: "Annuler" }).press("Enter")
}

test("deletes the following dates, and brings them back", async ({ page }) => {
  await openThe29th(page)
  await tabTo(page, "Supprimer")
  await page.keyboard.press("Enter")
  await expect(page.getByText("Supprimer « Basket » ?")).toBeVisible()
  await expect(first(page)).toBeFocused()

  // Escape gives the details back, on the button that asked.
  await page.keyboard.press("Escape")
  await expect(button(page, "Supprimer")).toBeFocused()
  await page.keyboard.press("Enter")
  await expect(first(page)).toBeFocused()
  await page.keyboard.press("ArrowDown")
  await expect(radio(page, "Cet événement et les suivants")).toBeChecked()
  await expect(button(page, "Supprimer 7 événements")).toBeVisible()
  await readTheQuestion(page)
  await page.keyboard.press("Enter")
  await expect(page.getByRole("dialog")).toHaveCount(0)
  await expect(tiles(page)).toHaveCount(0)

  await undo(page, "Événements supprimés")
  await expect(tiles(page)).toHaveCount(1)
  await expectWeeks(page, [1, 1, 0, 1, 1, 1, 1, 1, 1, 0])
})

test("changes one date, then all of them, and takes both back", async ({
  page,
}) => {
  await openThe29th(page)
  const rename = async (title: string) => {
    await tabTo(page, "Modifier")
    await page.keyboard.press("Enter")
    await page.getByRole("textbox", { name: "Titre" }).fill(title)
    await page.keyboard.press("Enter")
    await expect(page.getByText(/^Modifier « .+ » \?$/)).toBeVisible()
  }
  const shown = page.getByRole("dialog", { name: "Match" })

  await rename("Match")
  // Escape gives the form back, with what was typed.
  await page.keyboard.press("Escape")
  await expect(page.getByRole("textbox", { name: "Titre" })).toHaveValue(
    "Match",
  )
  await expect(button(page, "Enregistrer")).toBeFocused()
  // Back from the question, the form takes no press for as long either.
  await readTheQuestion(page)
  await page.keyboard.press("Enter")
  await expect(first(page)).toBeFocused()
  await readTheQuestion(page)
  await page.keyboard.press("Enter")
  await expect(shown).toContainText(/jeudi 29 octobre/i)
  await expect(shown).toContainText("Modifié pour cette date")
  await undo(page, "Événement modifié")
  await expect(details(page)).toBeVisible()
  await expect(details(page)).not.toContainText("Modifié")

  await rename("Match")
  await expect(first(page)).toBeFocused()
  await page.keyboard.press("ArrowUp")
  await expect(radio(page, "Tous les événements")).toBeChecked()
  await readTheQuestion(page)
  await page.keyboard.press("Enter")
  await expect(shown).toContainText(/jeudi 29 octobre/i)
  await expect(shown).not.toContainText("Modifié pour cette date")
  await page.keyboard.press("Escape")
  await page.getByRole("button", { name: "Période précédente" }).press("Enter")
  // The date that has its own day too.
  await expect(tiles(page)).toContainText("Match")
  await undo(page, "Événements modifiés")
  await expect(tiles(page)).toContainText("Basket")
})
