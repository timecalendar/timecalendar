import { expect, test, type Page } from "@playwright/test"

// Where the keyboard goes while a message with "Annuler" shows over a dialog.

test.use({ timezoneId: "Europe/Paris" })

const form = (page: Page) =>
  page.getByRole("dialog", { name: "Nouvel événement" })
const title = (page: Page) => page.getByLabel("Titre", { exact: true })
const message = (page: Page) => page.locator("[data-sonner-toast]")
/** The form has an "Annuler" too. */
const undo = (page: Page) =>
  page.getByRole("region").getByRole("button", { name: "Annuler" })

/** A second form, open while the message of the first event shows. */
async function openFormWithMessage(page: Page) {
  await page.clock.setFixedTime(new Date("2026-10-15T08:00:00Z"))
  await page.goto("/app")
  await page.getByRole("button", { name: /Créer un événement/ }).click()
  await title(page).fill("Basket")
  await page.getByRole("button", { name: "Enregistrer" }).click()
  await expect(form(page)).toBeHidden()
  await page.getByRole("button", { name: "Nouvel événement" }).click()
  await expect(title(page)).toBeFocused()
  // A message stays as long as the pointer is on it.
  await message(page).hover()
}

const CONTROLS = '[role="dialog"] :is(input, textarea, button)'

/** What Tab has to reach in the form: places among its controls. */
const placesToReach = (page: Page) =>
  page.evaluate(
    (selector) =>
      Array.from(document.querySelectorAll<HTMLElement>(selector)).flatMap(
        (control, place) =>
          control.tabIndex < 0 || !control.checkVisibility() ? [] : [place],
      ),
    CONTROLS,
  )

/** What has the focus: the message, or the place of a control in the form. */
const focused = (page: Page) =>
  page.evaluate((selector) => {
    const { activeElement } = document
    if (activeElement?.matches("[data-sonner-toast] button")) return "message"
    return Array.from(document.querySelectorAll(selector)).indexOf(
      activeElement!,
    )
  }, CONTROLS)

/** Each stop from the button of the message until it comes again. */
async function stopsFromMessage(page: Page, key: "Tab" | "Shift+Tab") {
  await expect(undo(page)).toBeFocused()
  const stops: (number | string)[] = []
  for (let press = 0; press < 40; press += 1) {
    await page.keyboard.press(key)
    const stop = await focused(page)
    if (stop === "message") return stops
    // A date takes the focus once for each of its parts.
    if (stop !== stops.at(-1)) stops.push(stop)
  }
  throw new Error("Tab does not come back to the message")
}

test("Tab reaches the message and each control of the form, both ways", async ({
  page,
}) => {
  await openFormWithMessage(page)
  const places = await placesToReach(page)
  expect(places.length).toBeGreaterThan(8)

  await page.keyboard.press("Shift+Tab")
  await page.keyboard.press("Shift+Tab")
  expect(await stopsFromMessage(page, "Tab")).toEqual(places)
  expect(await stopsFromMessage(page, "Shift+Tab")).toEqual(places.toReversed())
})

test("the focus goes back to the form when the message goes away", async ({
  page,
}) => {
  await openFormWithMessage(page)
  await page.keyboard.press("Shift+Tab")
  await page.keyboard.press("Shift+Tab")
  await expect(undo(page)).toBeFocused()

  await page.mouse.move(0, 0)
  await expect(message(page)).toHaveCount(0, { timeout: 15_000 })
  await expect(form(page).getByRole("button", { name: "Fermer" })).toBeFocused()
  await page.keyboard.press("Tab")
  await expect(title(page)).toBeFocused()
})

test("Tab goes through two messages before it is back in the form", async ({
  page,
}) => {
  await openFormWithMessage(page)
  await title(page).fill("Natation")
  await page.keyboard.press("Enter")
  await expect(form(page)).toBeHidden()
  await expect(message(page)).toHaveCount(2)
  await page.getByRole("button", { name: "Nouvel événement" }).click()
  await expect(title(page)).toBeFocused()
  await message(page).first().hover()

  const [newest, oldest] = [undo(page).first(), undo(page).last()]
  const close = form(page).getByRole("button", { name: "Fermer" })
  const save = form(page).getByRole("button", { name: "Enregistrer" })
  await page.keyboard.press("Shift+Tab")
  await expect(close).toBeFocused()
  for (const stop of [oldest, newest, save]) {
    await page.keyboard.press("Shift+Tab")
    await expect(stop).toBeFocused()
  }
  for (const stop of [newest, oldest, close]) {
    await page.keyboard.press("Tab")
    await expect(stop).toBeFocused()
  }
})

test("the keyboard reaches a message while a menu is open", async ({
  page,
}) => {
  await openFormWithMessage(page)
  await page.keyboard.press("Escape")
  await expect(form(page)).toBeHidden()
  await page.getByRole("button", { name: "Menu", exact: true }).press("Enter")
  const dark = page.getByRole("menuitemradio", { name: "Sombre" })
  await expect(dark).toBeVisible()
  // To the messages, then to the first one, then to its button.
  await page.keyboard.press("Alt+t")
  await page.keyboard.press("Tab")
  await page.keyboard.press("Tab")
  await expect(undo(page)).toBeFocused()
  await expect(dark).toBeVisible()
})
