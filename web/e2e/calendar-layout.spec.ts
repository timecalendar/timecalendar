import {
  expect as baseExpect,
  test,
  type Locator,
  type Page,
} from "@playwright/test"

// What only a browser can measure: the hours beside their classes, lines that
// are not cut, a heading that fits, messages that cover no button, and where the
// keyboard goes.

const expect = baseExpect.configure({ timeout: 10_000 })
test.use({ timezoneId: Intl.DateTimeFormat().resolvedOptions().timeZone })

/** The week of 28 December to 1 January: the longest heading there is. */
const NOW = new Date(2026, 11, 30, 10, 20)
const TITLE = "Travaux pratiques de physique des matériaux"
const WIDTHS = [1024, 1280, 1440]

const grid = (page: Page) => page.getByTestId("timed-calendar-grid")
const tile = (page: Page) => grid(page).locator(".tc-event-tile")
const heading = (page: Page) => page.getByRole("heading", { level: 1 })
/** A font that comes later moves what was measured. */
const fontsAreLoaded = (page: Page) =>
  page.evaluate(async () => {
    await document.fonts.ready
  })

/** The first event of a new student: 10:00 to 11:00, on Wednesday. */
async function createEvent(page: Page) {
  await page.clock.setFixedTime(NOW)
  await page.goto("/app")
  await page.getByRole("button", { name: /Créer un événement/ }).click()
  await page.getByLabel("Titre").fill(TITLE)
  await page.getByLabel("Lieu").fill("Bâtiment B")
  await page.getByLabel("Date de début").fill("2026-12-30")
  await page.getByLabel("Heure de début").fill("10:00")
  await expect(page.getByLabel("Heure de fin")).toHaveValue("11:00")
  await page.getByRole("button", { name: "Enregistrer" }).click()
  await expect(page.getByRole("dialog")).toHaveCount(0)
}

async function importCalendar(page: Page, name: string) {
  await page.goto("/app")
  await page.getByRole("button", { name: /Importer un lien iCal/i }).click()
  const dialog = page.getByRole("dialog", { name: /Ajouter un calendrier/i })
  await dialog
    .getByRole("textbox", { name: /Lien iCal/i })
    .fill(`https://ent.example.com/${name}.ics`)
  await page.keyboard.press("Enter")
  await expect(dialog).toBeHidden()
}

/** The lines of a class that show, and whether each one is whole. */
const linesOf = (locator: Locator) =>
  locator.evaluate((element) => {
    const limit = element
      .querySelector(".tc-tile-lines")!
      .getBoundingClientRect()
    const seen: { text: string; isWhole: boolean; isWide: boolean }[] = []
    const texts = document.createTreeWalker(element, NodeFilter.SHOW_TEXT)
    while (texts.nextNode()) {
      const text = texts.currentNode as Text
      // Words for screen readers alone.
      if (getComputedStyle(text.parentElement!).position === "absolute")
        continue
      const range = document.createRange()
      range.selectNodeContents(text)
      for (const line of range.getClientRects()) {
        const shown =
          Math.min(line.bottom, limit.bottom) - Math.max(line.top, limit.top)
        // Between two lines there is a pixel or two of the next one, empty.
        if (shown < 3) continue
        seen.push({
          text: text.data,
          isWhole: shown > line.height - 3,
          isWide: line.right > limit.right + 1,
        })
      }
    }
    return seen
  })

test("no class shows before the hours have their size, then beside its own", async ({
  page,
}) => {
  await page.addInitScript(() => {
    const Real = window.ResizeObserver
    const held: (() => void)[] = []
    let isHeld = true
    window.ResizeObserver = class extends Real {
      constructor(callback: ResizeObserverCallback) {
        super((entries, observer) => {
          if (isHeld) held.push(() => callback(entries, observer))
          else callback(entries, observer)
        })
      }
    }
    Object.assign(window, {
      tellSizes: () => {
        isHeld = false
        for (const tell of held.splice(0)) tell()
      },
    })
  })
  await createEvent(page)
  await expect(tile(page)).toBeAttached()
  await page.waitForTimeout(300)
  await expect(tile(page)).toBeHidden()

  await page.evaluate("tellSizes()")
  await expect(tile(page)).toBeVisible()
  const top = async (locator: Locator) => (await locator.boundingBox())!.y
  const hour = grid(page).locator('[data-time="10:00:00"]').first()
  await expect
    .poll(async () => Math.abs((await top(tile(page))) - (await top(hour))))
    .toBeLessThan(4)
})

test("an event of one hour shows its time, and only whole lines", async ({
  page,
}) => {
  await createEvent(page)
  const check = async () => {
    for (const width of WIDTHS)
      for (const view of ["5 jours", "Semaine", "Jour"]) {
        await page.setViewportSize({ width, height: 800 })
        await page.getByRole("button", { name: view, exact: true }).click()
        const whole = async () =>
          (await linesOf(tile(page)))
            .filter((line) => line.isWhole && !line.isWide)
            .map((line) => line.text.trim())
            .join(" ")
            .replace(/\s+/g, " ")
        // Seven days beside the panel have room for the start alone.
        const isNarrow = width === 1024 && view === "Semaine"
        await expect
          .poll(whole, `${view}, ${width} px`)
          .toContain(isNarrow ? "10:00" : "10:00 – 11:00")
        const cut = (await linesOf(tile(page))).filter((line) => !line.isWhole)
        expect(cut, `${view}, ${width} px`).toEqual([])
      }
  }
  await check()

  await tile(page).click()
  await page.getByRole("button", { name: "Ajouter une tâche" }).click()
  const field = page.getByRole("textbox", { name: "Nouvelle tâche" })
  await field.fill("Lire le sujet")
  await field.press("Enter")
  await expect(page.getByRole("checkbox")).toBeVisible()
  await page.keyboard.press("Escape")
  await expect(page.getByRole("dialog")).toHaveCount(0)
  await check()
})

test("the heading shows the whole date", async ({ page }) => {
  await page.clock.setFixedTime(NOW)
  await importCalendar(page, "headings")
  await page.getByRole("button", { name: "Aujourd’hui" }).click()
  for (const width of [390, ...WIDTHS])
    // Two of the four on phones.
    for (const view of ["Jour", "Agenda", "Semaine", "5 jours"].slice(
      0,
      width === 390 ? 2 : 4,
    )) {
      await page.setViewportSize({ width, height: 800 })
      await page.getByRole("button", { name: view, exact: true }).click()
      const { isWhole, height, room, lines } = await heading(page).evaluate(
        (h1) => ({
          isWhole: h1.scrollWidth <= h1.clientWidth,
          height: h1.clientHeight,
          room: h1.closest("header")!.clientHeight,
          lines: h1.clientHeight / parseFloat(getComputedStyle(h1).lineHeight),
        }),
      )
      const where = `${view}, ${width} px`
      expect(isWhole, where).toBe(true)
      expect(Math.round(lines), where).toBeLessThanOrEqual(2)
      expect(height, where).toBeLessThan(room)
    }
  await expect(heading(page)).toHaveText("28 déc. – 1 janv. 2027")
})

test("the keyboard goes to the timetable after the first import", async ({
  page,
}) => {
  await importCalendar(page, "first-import")
  await expect(page.getByRole("main")).toBeFocused()
})

test("on a phone, a message leaves the button of a sheet free, and Tab reaches its undo", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 760 })
  await importCalendar(page, "messages")
  await page
    .getByRole("button", { name: "Afficher le panneau latéral" })
    .click()
  await page.getByRole("button", { name: /Couleurs & matières/ }).click()
  await page.getByRole("button", { name: /^Algorithmique/ }).click()
  await page.getByLabel("Nom affiché").fill("Algo L3")
  await page.getByRole("button", { name: "Enregistrer" }).click()

  const saved = page.getByText("Matière enregistrée")
  const reset = page.getByRole("button", { name: "Tout réinitialiser" })
  await expect(saved).toBeVisible()
  // Less than the time the message stays.
  await reset.click({ trial: true, timeout: 2000 })
  await expect(saved).toBeInViewport({ ratio: 1 })

  await reset.press("Enter")
  await expect(page.getByText("Matières réinitialisées")).toBeVisible()
  await expect(reset).toBeHidden()
  await page.keyboard.press("Tab")
  await expect(
    page.getByRole("region").getByRole("button", { name: "Annuler" }),
  ).toBeFocused()
  await page.keyboard.press("Enter")
  await expect(reset).toBeVisible()
  await expect(page.getByRole("dialog", { name: "Matières" })).toBeFocused()
})

test("on a phone, a message on two lines leaves the close button of a high sheet free", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 760 })
  // The longest message: the edit lasts for this visit.
  await page.addInitScript(() =>
    Object.defineProperty(window, "indexedDB", {
      get: () => {
        throw new DOMException("denied", "SecurityError")
      },
    }),
  )
  await importCalendar(page, "many-subjects")
  await page
    .getByRole("button", { name: "Afficher le panneau latéral" })
    .click()
  await page.getByRole("button", { name: /Couleurs & matières/ }).click()
  await page.getByRole("button", { name: /^Cours 1 / }).click()
  await page.getByLabel("Nom affiché").fill("Algo L3")
  await page.getByRole("button", { name: "Enregistrer" }).click()
  await page.getByRole("button", { name: "Tout réinitialiser" }).click()

  const undo = page.getByRole("region").getByRole("button", { name: "Annuler" })
  await expect(undo).toBeVisible()
  const message = page
    .getByRole("listitem")
    .filter({ has: page.getByRole("button", { name: "Annuler" }) })
  const sheet = page.getByRole("dialog", { name: "Matières" })
  const close = sheet.getByRole("button", { name: "Fermer" })
  await fontsAreLoaded(page)
  await expect
    .poll(async () => {
      const box = (await message.boundingBox())!
      return (await close.boundingBox())!.y - (box.y + box.height)
    })
    .toBeGreaterThan(0)
  // Less than the time the message stays.
  await close.click({ timeout: 2000 })
  await expect(sheet).toBeHidden()
})

test("a phone that is turned keeps the field being typed in over its keyboard", async ({
  page,
}) => {
  // The browser of the tests has no keyboard: only what it would tell the page.
  await page.addInitScript(() => {
    let height = 0
    const viewport = window.visualViewport!
    Object.defineProperty(viewport, "height", {
      get: () => window.innerHeight - height,
    })
    window.addEventListener("test:keyboard", (event) => {
      height = (event as CustomEvent<number>).detail
      viewport.dispatchEvent(new Event("resize"))
    })
  })
  const openKeyboard = (height: number) =>
    page.evaluate(
      (detail) =>
        window.dispatchEvent(new CustomEvent("test:keyboard", { detail })),
      height,
    )

  await page.setViewportSize({ width: 390, height: 760 })
  await page.goto("/app")
  await page.getByRole("button", { name: /Importer un lien iCal/ }).click()
  const sheet = page.getByRole("dialog")
  const name = sheet.getByLabel("Nom du calendrier")
  await name.pressSequentially("L3 Info")
  // Already as high as it is on its side, so that only the turn changes the room.
  await openKeyboard(180)
  await fontsAreLoaded(page)
  await expect
    .poll(async () => {
      const box = (await sheet.boundingBox())!
      return box.y + box.height
    })
    .toBe(580)

  await page.setViewportSize({ width: 760, height: 390 })
  await expect
    .poll(async () => {
      const box = (await name.boundingBox())!
      const view = (await sheet.boundingBox())!
      return (
        box.y >= view.y &&
        box.y + box.height <= view.y + view.height &&
        view.y + view.height <= 390 - 180
      )
    })
    .toBe(true)
  await expect(name).toBeFocused()
  await expect(name).toHaveValue("L3 Info")
})
