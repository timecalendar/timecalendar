import {
  type BrowserContext,
  expect as baseExpect,
  type Locator,
  type Page,
  type Route,
  test,
} from "@playwright/test"
import { readTheQuestion } from "./seriesQuestion"

// "Répéter" in the form of an event, from a student who has only their own events. The
// API of these tests has the switch open.

const expect = baseExpect.configure({ timeout: 10_000 })
test.use({ timezoneId: "Europe/Paris" })

// The Wednesday before the first practice.
test.beforeEach(({ page }) =>
  page.clock.setFixedTime(new Date("2026-10-14T08:00:00Z")),
)

const button = (page: Page, name: string | RegExp) =>
  page.getByRole("button", { name })
const field = (page: Page, label: string) =>
  page.getByLabel(label, { exact: true })
const repeat = (page: Page) => page.getByRole("combobox", { name: "Répéter" })
const tiles = (page: Page) => page.locator(".tc-event-tile")
const details = (page: Page) => page.getByRole("dialog", { name: "Basket" })
const asked = (page: Page, name: RegExp) => page.getByRole("dialog", { name })

const pick = async (page: Page, name: RegExp) => {
  await repeat(page).click()
  await page.getByRole("option", { name }).click()
}

/** Basketball on Thursday 15 October, from 18:30, with all of its form but "Répéter". */
const fillPractice = async (page: Page) => {
  await page.goto("/app")
  await button(page, /Créer un événement/).click()
  await expect(field(page, "Titre")).toBeFocused()
  await page.keyboard.type("Basket")
  await field(page, "Date de début").fill("2026-10-15")
  await field(page, "Heure de début").fill("18:30")
}

const save = async (page: Page) => {
  await button(page, "Enregistrer").click()
  await expect(field(page, "Titre")).toBeHidden()
}

const goOn = (page: Page) => button(page, "Période suivante").click()
const goBack = (page: Page) => button(page, "Période précédente").click()
const closeDetails = async (page: Page) => {
  await page.keyboard.press("Escape")
  await expect(page.getByRole("dialog")).toHaveCount(0)
}

/** How many practices each week has, from the one on screen, which it comes back to. */
const expectWeeks = async (page: Page, counts: number[]) => {
  for (const count of counts) {
    await expect(tiles(page)).toHaveCount(count)
    await goOn(page)
  }
  for (const _ of counts) await goBack(page)
}

test("adds an event of every other week, on two days and ten times", async ({
  page,
}) => {
  await fillPractice(page)
  await pick(page, /^Personnaliser/)
  await expect(asked(page, /^Répétition personnalisée/)).toBeVisible()
  await button(page, "Augmenter").click()
  await button(page, "Lundi").click()
  await expect(page.getByText(/^Prochaines dates/)).toHaveText(
    "Prochaines dates : jeu. 15 oct., lun. 26 oct., jeu. 29 oct.",
  )
  await button(page, "Appliquer").click()
  await expect(repeat(page)).toBeFocused()
  await expect(repeat(page)).toHaveText("Toutes les 2 semaines, lun. et jeu.")
  await button(page, "Nombre de fois").click()
  await expect(
    page.getByRole("textbox", { name: "Nombre de fois" }),
  ).toHaveValue("10")
  await expect(page.getByText(/^Dernière date/)).toHaveText(
    "Dernière date : lun. 21 décembre 2026",
  )
  await save(page)

  const weeks = [1, 0, 2, 0, 2, 0, 2, 0, 2, 0, 1, 0, 0]
  await expect(tiles(page)).toHaveCount(1)
  await page.reload()
  await expectWeeks(page, weeks)
  await tiles(page).click()
  await expect(details(page)).toContainText(
    "Toutes les 2 semaines, le lundi et le jeudi, jusqu’au 21 décembre 2026",
  )
})

test("stops a series from one of its dates", async ({ page }) => {
  await fillPractice(page)
  // Two clicks.
  await pick(page, /^Toutes les semaines/)
  await save(page)
  await goOn(page)
  await tiles(page).click()
  await button(page, "Modifier").click()
  await expect(repeat(page)).toHaveText("Tous les jeudis")
  await pick(page, /^Jamais/)
  await expect(
    page.getByText("Les dates suivantes seront supprimées."),
  ).toBeVisible()
  await button(page, "Enregistrer").click()
  const question = asked(page, /^Supprimer les dates suivantes/)
  await expect(question).toContainText("À partir du 29 octobre 2026")
  await readTheQuestion(page)
  await question.getByRole("button", { name: "Supprimer" }).click()
  await expect(question).toBeHidden()
  await closeDetails(page)

  await page.reload()
  await expectWeeks(page, [1, 1, 0, 0])
})

test("changes the rule for the dates that follow", async ({ page }) => {
  await fillPractice(page)
  await pick(page, /^Toutes les semaines/)
  await save(page)
  await goOn(page)
  await goOn(page)
  await tiles(page).click()
  await button(page, "Modifier").click()
  await pick(page, /^Toutes les 2 semaines/)
  await button(page, "Enregistrer").click()
  const question = asked(page, /^Modifier « Basket » \?/)
  await expect(
    question.getByRole("radio", { name: "Cet événement et les suivants" }),
  ).toBeChecked()
  await readTheQuestion(page)
  await question.getByRole("button", { name: "Enregistrer" }).click()
  await expect(question).toBeHidden()
  await closeDetails(page)

  await page.reload()
  await expectWeeks(page, [1, 1, 1, 0, 1, 0, 1])
})

/** The practice of the second week, or all of them. */
const deleteInOtherTab = async (
  context: BrowserContext,
  scope: "Cet événement" | "Tous les événements",
) => {
  const other = await context.newPage()
  await other.clock.setFixedTime(new Date("2026-10-14T08:00:00Z"))
  await other.goto("/app")
  await goOn(other)
  await tiles(other).click()
  await button(other, "Supprimer").click()
  const question = asked(other, /^Supprimer « Basket » \?/)
  await question.getByRole("radio", { name: scope, exact: true }).check()
  await readTheQuestion(other)
  await question.getByRole("button", { name: "Supprimer" }).click()
  await expect(tiles(other)).toHaveCount(0)
}

test("closes the menu when another tab deletes the date, and takes no click there", async ({
  page,
  context,
}) => {
  await fillPractice(page)
  await pick(page, /^Toutes les semaines/)
  await save(page)
  await goOn(page)
  await tiles(page).click()
  await button(page, "Modifier").click()
  await expect(repeat(page)).toHaveText("Tous les jeudis")
  await repeat(page).click()
  const old = page.getByRole("option", { name: /^Toutes les semaines/ })
  await expect(old).toBeVisible()
  // Clicked as soon as the message shows: the menu is still going away.
  await old.evaluate((line: HTMLElement) => {
    const watch = new MutationObserver(() => {
      if (!document.querySelector("[role=dialog] [role=alert]")) return
      watch.disconnect()
      document.body.dataset["wasThere"] = String(line.isConnected)
      line.click()
    })
    watch.observe(document.body, { childList: true, subtree: true })
  })

  await deleteInOtherTab(context, "Cet événement")

  await expect(page.getByRole("alert")).toContainText(
    "Cet événement n’existe plus, mais d’autres dates sont toujours là.",
  )
  await expect(page.locator("body")).toHaveAttribute("data-was-there", "true")
  await expect(page.getByRole("listbox")).toHaveCount(0)
  await expect(repeat(page)).toBeFocused()
  await expect(repeat(page)).toHaveText("Jamais")
  await save(page)
  await goBack(page)
  await expectWeeks(page, [1, 1, 1, 1])
})

test("does not save with a key that is still down after a question that is over", async ({
  page,
  context,
}) => {
  await fillPractice(page)
  await pick(page, /^Toutes les semaines/)
  await save(page)
  await goOn(page)
  await tiles(page).click()
  await button(page, "Modifier").click()
  await pick(page, /^Tous les jours/)
  await button(page, "Enregistrer").click()
  const question = asked(page, /^Modifier « Basket » \?/)
  await expect(question).toBeVisible()
  await deleteInOtherTab(context, "Tous les événements")
  await expect(tiles(page)).toHaveCount(0)
  await readTheQuestion(page)

  // Held for longer than the moment when the form takes no press.
  for (let times = 0; times < 24; times += 1) {
    await page.keyboard.down("Enter")
    await page.waitForTimeout(40)
  }
  await page.keyboard.up("Enter")
  await expect(
    page.getByText(/^Cet événement a changé entre-temps/),
  ).toBeVisible()
  await expect(button(page, "Enregistrer")).toBeFocused()
  await expect(repeat(page)).toHaveText("Tous les jours")
  await expect(tiles(page)).toHaveCount(0)

  await page.keyboard.press("Enter")
  await expect(field(page, "Titre")).toBeHidden()
  await expect(tiles(page)).not.toHaveCount(0)
})

/** With Tab: a date takes the focus once for each of its parts, and its icon. */
const tabTo = async (page: Page, target: Locator) => {
  for (let press = 0; press < 40; press += 1) {
    if (await target.evaluate((element) => element.matches(":focus-within")))
      return
    await page.keyboard.press("Tab")
  }
  throw new Error("The keyboard does not reach it")
}
const pressOn = async (page: Page, target: Locator) => {
  await tabTo(page, target)
  await page.keyboard.press("Enter")
}

test("adds and stops a series with the keyboard alone", async ({ page }) => {
  test.slow()
  await page.goto("/app")
  await button(page, /Créer un événement/).focus()
  await page.keyboard.press("Enter")
  await expect(field(page, "Titre")).toBeFocused()
  await page.keyboard.type("Basket")
  await expect(repeat(page)).toBeVisible()
  await tabTo(page, repeat(page))
  await page.keyboard.press("ArrowDown")
  // The last line of the menu.
  await page.keyboard.press("End")
  await page.keyboard.press("Enter")
  const every = page.getByRole("textbox", { name: "Répéter toutes les" })
  await expect(every).toBeFocused()
  await page.keyboard.type("2")
  await tabTo(page, button(page, "Lundi"))
  await page.keyboard.press("Space")
  await pressOn(page, button(page, "Appliquer"))
  await expect(repeat(page)).toBeFocused()
  await expect(repeat(page)).toHaveText("Toutes les 2 semaines, lun. et mer.")
  // One stop for the three, then the arrows.
  await tabTo(page, button(page, "Jamais"))
  await page.keyboard.press("ArrowRight")
  await page.keyboard.press("ArrowRight")
  await expect(button(page, "Nombre de fois")).toBeFocused()
  await page.keyboard.press("Space")
  await tabTo(page, page.getByRole("textbox", { name: "Nombre de fois" }))
  await page.keyboard.type("4")
  // Wednesday 14, Monday 26, Wednesday 28, and Monday 9 November.
  await expect(page.getByText(/^Dernière date/)).toHaveText(
    "Dernière date : lun. 9 novembre 2026",
  )
  await page.keyboard.press("Enter")
  await expect(field(page, "Titre")).toBeHidden()
  await expectWeeks(page, [1, 0, 2, 0, 1, 0])

  // Tab goes to the button of the message as long as it shows.
  await expect(page.locator("[data-sonner-toast]")).toHaveCount(0)
  await page
    .locator("[tabindex='0']", { has: tiles(page) })
    .last()
    .press("Enter")
  await expect(details(page)).toBeVisible()
  await pressOn(page, button(page, "Modifier"))
  await expect(repeat(page)).toBeVisible()
  await tabTo(page, repeat(page))
  await page.keyboard.press("ArrowDown")
  await page.keyboard.press("Home")
  await page.keyboard.press("Enter")
  await expect(repeat(page)).toHaveText("Jamais")
  await pressOn(page, button(page, "Enregistrer"))
  const question = asked(page, /^Supprimer les dates suivantes/)
  await expect(question).toBeVisible()
  await readTheQuestion(page)
  await pressOn(page, question.getByRole("button", { name: "Supprimer" }))
  await expect(question).toBeHidden()
  await closeDetails(page)
  await expectWeeks(page, [1, 0, 0])
})

test("changes the rule of the dates that follow with the keyboard alone", async ({
  page,
}) => {
  test.slow()
  await fillPractice(page)
  await expect(repeat(page)).toBeVisible()
  await tabTo(page, repeat(page))
  /** Opens the menu, then goes to the line that starts with these words. */
  const pickLine = async (name: RegExp) => {
    await page.keyboard.press("ArrowDown")
    const line = page.getByRole("option", { name })
    await expect(page.getByRole("option", { selected: true })).toBeFocused()
    for (let press = 0; press < 8; press += 1) {
      if (await line.evaluate((found) => found === document.activeElement))
        break
      await page.keyboard.press("ArrowDown")
    }
    await expect(line).toBeFocused()
    await page.keyboard.press("Enter")
  }
  await pickLine(/^Toutes les semaines/)
  await expect(repeat(page)).toHaveText("Tous les jeudis")
  await pressOn(page, button(page, "Enregistrer"))
  await expect(field(page, "Titre")).toBeHidden()

  await expect(page.locator("[data-sonner-toast]")).toHaveCount(0)
  await button(page, "Période suivante").press("Enter")
  await button(page, "Période suivante").press("Enter")
  await expect(page.getByRole("heading", { level: 1 })).toContainText("26")
  await page
    .locator("[tabindex='0']", { has: tiles(page) })
    .last()
    .press("Enter")
  await expect(details(page)).toContainText(/jeudi 29 octobre/i)
  await pressOn(page, button(page, "Modifier"))
  await expect(repeat(page)).toBeVisible()
  await tabTo(page, repeat(page))
  await pickLine(/^Toutes les 2 semaines/)
  await pressOn(page, button(page, "Enregistrer"))
  const question = asked(page, /^Modifier « Basket » \?/)
  await expect(
    question.getByRole("radio", { name: "Cet événement et les suivants" }),
  ).toBeFocused()
  await readTheQuestion(page)
  await page.keyboard.press("Enter")
  await expect(question).toBeHidden()
  await closeDetails(page)

  await page.reload()
  await expectWeeks(page, [1, 1, 1, 0, 1, 0, 1])
})

const expectNoSideScroll = async (page: Page) =>
  expect(
    await page
      .getByRole("dialog")
      .evaluate((sheet) =>
        [sheet, ...sheet.querySelectorAll("*")].some(
          (part) =>
            part.scrollWidth > part.clientWidth + 1 &&
            ["auto", "scroll"].includes(getComputedStyle(part).overflowX),
        ),
      ),
  ).toBe(false)

for (const width of [390, 320])
  test(`picks a rule on pages of the sheet at ${width} px`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 700 })
    await fillPractice(page)
    await repeat(page).click()
    await expect(page.getByRole("option", { name: "Jamais" })).toBeFocused()
    await expectNoSideScroll(page)
    await page.getByRole("option", { name: /^Personnaliser/ }).click()
    await button(page, "Lundi").click()
    await expectNoSideScroll(page)
    await button(page, "Appliquer").click()
    await expect(repeat(page)).toHaveText("Toutes les semaines, lun. et jeu.")
    await button(page, "À une date").click()
    await expect(field(page, "Jusqu’au")).toHaveValue("2027-01-15")
    await expectNoSideScroll(page)
    await save(page)
  })

test("breaks a date only when it is wider than a line", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 700 })
  await fillPractice(page)
  await field(page, "Date de début").fill("2027-09-01")
  await pick(page, /^Tous les ans/)
  await pick(page, /^Personnaliser/)
  const next = page.getByText(/^Prochaines dates/)
  await expect(next).toHaveText(
    "Prochaines dates : mer. 1er sept. 2027, ven. 1er sept. 2028, sam. 1er sept. 2029",
  )
  /** How many lines each date takes. */
  const lines = () =>
    next.locator("span").evaluateAll((dates) =>
      dates.map((date) => {
        const text = document.createRange()
        text.selectNodeContents(date)
        const tops = [...text.getClientRects()].map(({ top }) => top)
        return new Set(tops).size
      }),
    )
  expect(await lines()).toEqual([1, 1, 1])

  await page.addStyleTag({ content: "html { font-size: 200% }" })
  expect(await lines()).toEqual([2, 2, 2])
  await expectNoSideScroll(page)
})

/** What the server of the website answers when the switch is closed. */
const closed = async (route: Route) => {
  const response = await route.fetch()
  const body = await response.text()
  await route.fulfill({
    response,
    // true, then false, as the framework writes them.
    body: body.replace('"v":[{"t":2,"s":2}]', '"v":[{"t":2,"s":3}]'),
  })
}

for (const [name, answer] of [
  ["closed", closed],
  ["out of reach", (route: Route) => route.abort()],
] as const)
  test(`adds an event as before while the switch is ${name}`, async ({
    page,
  }) => {
    const answers: Promise<unknown>[] = []
    await page.route("**/_serverFn/**", (route) => {
      const answered = answer(route)
      answers.push(answered)
      return answered
    })
    await fillPractice(page)
    expect(answers.length).toBeGreaterThan(0)
    await Promise.all(answers)
    await expect(repeat(page)).toHaveCount(0)
    await expect(page.getByText(/Répéter|Jamais/)).toHaveCount(0)
    await save(page)
    await expectWeeks(page, [1, 0])
  })

test("lets the student type while the switch is late", async ({ page }) => {
  let release = () => {}
  const held = new Promise<void>((resolve) => (release = resolve))
  await page.route("**/_serverFn/**", async (route) => {
    await held
    await route.continue()
  })
  await fillPractice(page)
  await field(page, "Lieu").focus()
  await page.keyboard.type("Gym")
  await expect(repeat(page)).toHaveCount(0)
  release()
  await expect(repeat(page)).toBeVisible()
  await expect(field(page, "Lieu")).toBeFocused()
  await page.keyboard.type("nase")
  await expect(field(page, "Lieu")).toHaveValue("Gymnase")
})
