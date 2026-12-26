import { expect, test, type Page } from "@playwright/test"

// The form of the student's own events, as only a real browser shows it.

test.use({ timezoneId: "Europe/Paris" })

// Late in the evening a new event ends the next day, and the form shows it.
test.beforeEach(({ page }) =>
  page.clock.setFixedTime(new Date("2026-10-15T08:00:00Z")),
)

const form = (page: Page, name = "Nouvel événement") =>
  page.getByRole("dialog", { name })
const button = (page: Page, name: string | RegExp) =>
  page.getByRole("button", { name })
const field = (page: Page, label: string) =>
  page.getByLabel(label, { exact: true })

const openForm = async (page: Page) => {
  await page.goto("/app")
  await button(page, /Créer un événement/).click()
  await expect(field(page, "Titre")).toBeFocused()
}

/** With Tab: a date takes the focus once for each of its parts, and its icon. */
const tabTo = async (page: Page, target: ReturnType<typeof field>) => {
  for (let press = 0; press < 12; press += 1) {
    await page.keyboard.press("Tab")
    if (await target.evaluate((element) => element.matches(":focus-within")))
      return
  }
  throw new Error("The keyboard does not reach it")
}

test("adds an event that ends the next day, with the keyboard alone", async ({
  page,
}) => {
  await page.goto("/app")
  await button(page, /Créer un événement/).focus()
  await page.keyboard.press("Enter")
  await expect(field(page, "Titre")).toBeFocused()
  await page.keyboard.type("Garde")
  await tabTo(page, field(page, "Date de début"))
  // The same in every order of day and month, and "a" only matters with AM.
  await page.keyboard.type("11112027")
  await tabTo(page, field(page, "Heure de début"))
  await page.keyboard.type("0930a")
  await tabTo(page, field(page, "Heure de fin"))
  await page.keyboard.type("0815a")
  await tabTo(page, button(page, "Finit un autre jour"))
  await page.keyboard.press("Space")
  await expect(field(page, "Date de fin")).toHaveValue("2027-11-12")
  // The same button closes the second date again.
  await expect(button(page, "Finit le même jour")).toBeFocused()
  await tabTo(page, button(page, "Enregistrer"))
  await page.keyboard.press("Enter")
  await expect(form(page)).toBeHidden()

  await page
    .getByRole("main")
    .getByText("Garde", { exact: true })
    .first()
    .click()
  const details = page.getByRole("dialog", { name: "Garde" })
  await expect(details).toContainText("09:30 – 08:15")
  await button(page, "Modifier").click()
  await expect(form(page, "Modifier l’événement")).toBeVisible()
  await expect(field(page, "Date de début")).toHaveValue("2027-11-11")
  await expect(field(page, "Date de fin")).toHaveValue("2027-11-12")
})

test("asks before losing an end on another day", async ({ page }) => {
  await openForm(page)
  await button(page, "Finit un autre jour").click()
  await button(page, "Annuler").click()
  const question = page.getByRole("dialog", {
    name: "Abandonner les modifications ?",
  })
  await question.getByRole("button", { name: "Continuer" }).click()
  await expect(question).toBeHidden()
  await expect(field(page, "Date de fin")).toBeVisible()
  // Back as it was: there is nothing to lose.
  await button(page, "Finit le même jour").click()
  await button(page, "Annuler").click()
  await expect(page.getByRole("dialog")).toHaveCount(0)
})

test("moves the end with the start, from when a field is left", async ({
  page,
}) => {
  await openForm(page)
  await page.keyboard.type("Garde")
  const [start, end] = [
    field(page, "Heure de début"),
    field(page, "Heure de fin"),
  ]
  await start.fill("18:00")
  await expect(end).toHaveValue("19:00")
  // An end that is set while the start has no hour.
  await start.focus()
  await page.keyboard.press("Backspace")
  await expect(start).toHaveValue("")
  await end.focus()
  // The same on a clock of 12 hours and on one of 24.
  await page.keyboard.type("1000a")
  await expect(end).toHaveValue("10:00")
  await start.focus()
  await page.keyboard.type("0800a")
  await expect(start).toHaveValue("08:00")
  await expect(end).toHaveValue("10:00")
  await field(page, "Lieu").focus()
  // From here it lasts two hours.
  await start.focus()
  await page.keyboard.press("ArrowUp")
  await expect(start).toHaveValue("09:00")
  await expect(end).toHaveValue("11:00")
  await page.keyboard.press("Enter")
  await expect(form(page)).toBeHidden()
  await page
    .getByRole("main")
    .getByText("Garde", { exact: true })
    .first()
    .click()
  await expect(page.getByRole("dialog", { name: "Garde" })).toContainText(
    "09:00 – 11:00",
  )
})

test("says the day of the week until the date is typed", async ({ page }) => {
  await openForm(page)
  const date = field(page, "Date de début")
  await date.fill("2027-02-10")
  const words = page.getByText("mer. 10 févr. 2027", { exact: true })
  await expect(words).toBeHidden()
  const digits = () =>
    date.evaluate((input) =>
      getComputedStyle(input).getPropertyValue("-webkit-text-fill-color"),
    )
  const shown = await digits()
  await field(page, "Titre").focus()
  await expect(words).toBeVisible()
  expect(await digits()).toBe("rgba(0, 0, 0, 0)")

  // One part away, it is no date any more.
  await date.focus()
  expect(await digits()).toBe(shown)
  await page.keyboard.press("Backspace")
  await field(page, "Titre").fill("Dentiste")
  await expect(words).toHaveCount(0)
  expect(await digits()).toBe(shown)
  await button(page, "Enregistrer").click()
  await expect(page.getByText("Indiquez une date et une heure.")).toBeVisible()
  await expect(date).toBeFocused()
})

for (const [name, width] of [
  ["a phone", 390],
  ["a small phone", 320],
] as const)
  test.describe(`on ${name}`, () => {
    test.use({ viewport: { width, height: 844 }, hasTouch: true })

    test("keeps every field whole, and the words under a finger", async ({
      page,
    }) => {
      await openForm(page)
      await field(page, "Date de début").fill("2028-09-30")
      const words = page.getByText("sam. 30 sept. 2028", { exact: true })
      // The focus stays in the field after its picker.
      const isTouch = await page.evaluate(
        () => matchMedia("(pointer: coarse)").matches,
      )
      if (isTouch) await expect(words).toBeVisible()
      await field(page, "Titre").focus()
      await expect(words).toBeVisible()
      await button(page, "Finit un autre jour").click()
      const right = async (label: string) => {
        const box = (await field(page, label).boundingBox())!
        return box.x + box.width
      }
      for (const label of ["Date de début", "Heure de fin", "Lieu"])
        expect(await right(label)).toBeLessThanOrEqual(width - 24)
      const lines = await page
        .getByRole("radio")
        .evaluateAll((colors) =>
          colors.map((color) => color.getBoundingClientRect().top),
        )
      expect(lines).toHaveLength(8)
      if (width === 390) expect(new Set(lines).size).toBe(1)
    })
  })

test.describe("on a touch device with a keyboard", () => {
  test.use({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
  })

  test("shows the digits when the keyboard comes to a date", async ({
    page,
  }) => {
    await openForm(page)
    const date = field(page, "Date de début")
    await date.fill("2026-10-17")
    const words = page.getByText("sam. 17 oct. 2026", { exact: true })
    // The picker of a finger gives the focus back to the field.
    await date.tap()
    await expect(date).toBeFocused()
    await expect(words).toBeVisible()

    await field(page, "Titre").focus()
    await tabTo(page, date)
    await expect(words).toBeHidden()
    await tabTo(page, field(page, "Heure de début"))
    await expect(words).toBeVisible()
    await page.keyboard.press("Shift+Tab")
    await expect(date).toBeFocused()
    await expect(words).toBeHidden()
  })
})

test.describe("on a phone with its keyboard", () => {
  test.use({ viewport: { width: 390, height: 440 } })

  test("keeps the button of the second date in view", async ({ page }) => {
    await openForm(page)
    const foot = button(page, "Enregistrer").locator("xpath=../..")
    const covered = async (name: string) => {
      const it = (await button(page, name).boundingBox())!
      return it.y + it.height - (await foot.boundingBox())!.y
    }
    await tabTo(page, field(page, "Heure de fin"))
    await tabTo(page, button(page, "Finit un autre jour"))
    await page.keyboard.press("Space")
    await expect(field(page, "Date de fin")).toBeVisible()
    await expect(button(page, "Finit le même jour")).toBeFocused()
    expect(await covered("Finit le même jour")).toBeLessThanOrEqual(0)

    // The message that comes above it when the end is wrong pushes it too.
    await field(page, "Heure de fin").fill("02:00")
    await button(page, "Finit le même jour").focus()
    await page.keyboard.press("Space")
    await expect(
      page.getByText("La fin doit être après le début."),
    ).toBeVisible()
    await expect(button(page, "Finit un autre jour")).toBeFocused()
    expect(await covered("Finit un autre jour")).toBeLessThanOrEqual(0)
  })
})
