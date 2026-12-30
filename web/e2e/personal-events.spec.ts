import { expect as baseExpect, test, type Page } from "@playwright/test"

// The student's own events, without any school calendar. Every date is typed:
// nothing depends on the day of the run.

const expect = baseExpect.configure({ timeout: 10_000 })
test.use({ timezoneId: "Europe/Paris" })

type Typed = {
  title?: string
  start?: [date: string, time: string]
  end?: [date: string, time: string]
  place?: string
}

const timetable = (page: Page) => page.getByRole("main")
const tile = (page: Page, title: string) =>
  timetable(page).getByText(title, { exact: true })
const form = (page: Page, name = "Nouvel événement") =>
  page.getByRole("dialog", { name })
const details = (page: Page, title: string) =>
  page.getByRole("dialog", { name: title })
const placeField = (page: Page) =>
  page.getByRole("textbox", { name: "Lieu", exact: true })
const newEvent = (page: Page) =>
  page.getByRole("button", { name: "Nouvel événement" })

async function type(page: Page, { title, start, end, place }: Typed) {
  if (title !== undefined) await page.getByLabel("Titre").fill(title)
  if (start) {
    await page.getByLabel("Date de début").fill(start[0])
    await page.getByLabel("Heure de début").fill(start[1])
  }
  if (end) {
    const endDate = page.getByLabel("Date de fin")
    const startDay = await page.getByLabel("Date de début").inputValue()
    if (end[0] !== startDay && (await endDate.count()) === 0)
      await page.getByRole("button", { name: "Finit un autre jour" }).click()
    if ((await endDate.count()) > 0) await endDate.fill(end[0])
    await page.getByLabel("Heure de fin").fill(end[1])
  }
  if (place !== undefined) await placeField(page).fill(place)
}

/** From the first visit's screen: no calendar was ever added. */
async function createFirstEvent(page: Page, typed: Typed) {
  await page.goto("/app")
  await page.getByRole("button", { name: /Créer un événement/ }).click()
  await expect(form(page)).toBeVisible()
  await type(page, typed)
  await page.getByRole("button", { name: "Enregistrer" }).click()
  await expect(form(page)).toBeHidden()
}

const DENTIST: Typed = {
  title: "Dentiste",
  start: ["2027-02-10", "09:30"],
  end: ["2027-02-10", "10:15"],
  place: "Centre-ville",
}

const goToDay = async (page: Page, title: string) => {
  await page.getByRole("button", { name: "Rechercher un cours" }).click()
  await page.getByRole("combobox").fill(title)
  await page.getByRole("option").first().click()
}

test("creates an event without a calendar, edits, removes and undoes, after a reload each time", async ({
  page,
}) => {
  const errors: string[] = []
  page.on("pageerror", (error) => errors.push(error.message))
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(message.text())
  })

  await createFirstEvent(page, DENTIST)
  await expect(tile(page, "Dentiste")).toBeVisible()
  // The welcome screen that opened the form is gone.
  await expect(timetable(page)).toBeFocused()
  await page.emulateMedia({ media: "print" })
  await expect(page.getByTestId("print-schedule")).toContainText("Dentiste")
  await page.emulateMedia({ media: "screen" })
  // The import of a school calendar stays at hand.
  const notice = page.getByRole("note")
  await notice.getByRole("button", { name: "Ajouter un calendrier" }).click()
  await expect(
    page.getByRole("dialog", { name: "Ajouter un calendrier" }),
  ).toBeVisible()
  await page.keyboard.press("Escape")

  await page.reload()
  await goToDay(page, "Dentiste")
  await expect(details(page, "Dentiste")).toContainText(
    "Mercredi 10 février 2027",
  )
  await expect(details(page, "Dentiste")).toContainText("09:30 – 10:15")
  await page.getByRole("button", { name: "Modifier" }).click()
  await expect(page.getByLabel("Titre")).toHaveValue("Dentiste")
  await type(page, { title: "Orthodontiste", start: ["2027-02-11", "14:00"] })
  // The end follows, and Enter saves.
  await expect(page.getByLabel("Heure de fin")).toHaveValue("14:45")
  await page.getByLabel("Titre").press("Enter")
  await expect(details(page, "Orthodontiste")).toContainText("14:00 – 14:45")
  await page.keyboard.press("Escape")
  await expect(page.getByRole("dialog")).toHaveCount(0)
  await expect(tile(page, "Orthodontiste")).toBeVisible()

  await page.reload()
  await goToDay(page, "Orthodontiste")
  await page.getByRole("button", { name: "Supprimer" }).click()
  await expect(
    page.getByRole("heading", { name: "Ajoutez votre emploi du temps" }),
  ).toBeVisible()
  await page
    .getByRole("listitem")
    .filter({ hasText: "Événement supprimé" })
    .getByRole("button", { name: "Annuler" })
    .click()
  await expect(tile(page, "Orthodontiste")).toBeVisible()

  await page.reload()
  await goToDay(page, "Orthodontiste")
  await expect(details(page, "Orthodontiste")).toContainText("Centre-ville")
  expect(errors).toEqual([])
})

test("keeps the edits of two tabs, and what is typed in an open form", async ({
  page,
  context,
}) => {
  await createFirstEvent(page, DENTIST)
  const other = await context.newPage()
  await other.goto("/app")
  await goToDay(other, "Dentiste")
  await other.getByRole("button", { name: "Modifier" }).click()

  await tile(page, "Dentiste").click()
  await page.getByRole("button", { name: "Modifier" }).click()
  await type(page, { title: "Orthodontiste" })

  await type(other, { place: "Hôpital" })
  await other.getByRole("button", { name: "Enregistrer" }).click()
  await expect(other.getByLabel("Titre")).toHaveCount(0)

  // Read by this tab behind its form, which keeps the title that was typed and
  // shows the place of now, where nothing was typed.
  await expect(placeField(page)).toHaveValue("Hôpital")
  await expect(page.getByLabel("Titre")).toHaveValue("Orthodontiste")
  await page.emulateMedia({ media: "print" })
  await expect(page.getByTestId("print-schedule")).toContainText("Hôpital")
  await page.emulateMedia({ media: "screen" })
  await page.getByRole("button", { name: "Enregistrer" }).click()
  for (const tab of [page, other]) {
    await expect(details(tab, "Orthodontiste")).toContainText("Hôpital")
  }

  // Removed here after the edit of the other tab: the undo brings that back.
  await page.getByRole("button", { name: "Supprimer" }).click()
  await expect(other.getByRole("dialog")).toHaveCount(0)
  await page
    .getByRole("listitem")
    .filter({ hasText: "Événement supprimé" })
    .getByRole("button", { name: "Annuler" })
    .click()
  for (const tab of [page, other]) {
    await expect(tile(tab, "Orthodontiste")).toBeVisible()
    await expect(tab.getByRole("dialog")).toHaveCount(0)
    await tab.emulateMedia({ media: "print" })
    await expect(tab.getByTestId("print-schedule")).toContainText("Hôpital")
    await tab.emulateMedia({ media: "screen" })
  }
})

test("refuses a missing title and an end before the start, like the phone", async ({
  page,
}) => {
  await page.goto("/app")
  await page.getByRole("button", { name: /Créer un événement/ }).click()
  await type(page, {
    start: ["2027-02-10", "09:30"],
    end: ["2027-02-10", "09:30"],
  })
  await page.getByRole("button", { name: "Enregistrer" }).click()
  await expect(page.getByText("Un titre est requis.")).toBeVisible()
  await expect(page.getByText("La fin doit être après le début.")).toBeVisible()
  await expect(page.getByLabel("Titre")).toBeFocused()

  await type(page, { title: "Soirée", end: ["2027-02-11", "02:00"] })
  await page.getByRole("button", { name: "Enregistrer" }).click()
  await expect(form(page)).toBeHidden()
  await tile(page, "Soirée").first().click()
  await expect(details(page, "Soirée")).toContainText("09:30 – 02:00")
})

// Paris goes from 02:00 to 03:00 on 28 March 2027, and from 03:00 back to 02:00
// on 31 October 2027.
for (const { month, day, end, duration } of [
  { month: "March", day: "2027-03-28", end: "04:30", duration: "2h00" },
  { month: "October", day: "2027-10-31", end: "02:30", duration: "2h00" },
]) {
  test(`keeps the hours typed over the change of hour in ${month}`, async ({
    page,
  }) => {
    await page.goto("/app")
    await page.getByRole("button", { name: /Créer un événement/ }).click()
    // Two hours, moved to the night when the hour changes.
    await type(page, {
      title: "Garde",
      start: ["2027-02-10", "01:30"],
      end: ["2027-02-10", "03:30"],
    })
    await type(page, { start: [day, "01:30"] })
    await expect(page.getByLabel("Date de fin")).toHaveCount(0)
    await expect(page.getByLabel("Heure de fin")).toHaveValue(end)
    await page.getByRole("button", { name: "Enregistrer" }).click()
    await expect(form(page)).toBeHidden()

    await page.reload()
    await goToDay(page, "Garde")
    await expect(details(page, "Garde")).toContainText(
      `01:30 – ${end} (${duration})`,
    )
    // Opened and saved again, the moment is the same.
    await page.getByRole("button", { name: "Modifier" }).click()
    await type(page, { title: "Garde de nuit" })
    await page.getByRole("button", { name: "Enregistrer" }).click()
    await expect(details(page, "Garde de nuit")).toContainText(
      `01:30 – ${end} (${duration})`,
    )
  })
}

test.describe("on a phone", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true })

  test("adds an event from the round button, without a page wider than the screen", async ({
    page,
  }) => {
    await createFirstEvent(page, DENTIST)
    await expect(tile(page, "Dentiste")).toBeVisible()
    await newEvent(page).click()
    // The day shown, not today.
    await expect(page.getByLabel("Date de début")).toHaveValue("2027-02-10")
    await expect(page.getByLabel("Heure de début")).toHaveValue("09:00")
    await type(page, { title: "Sport" })
    const isTooWide = () =>
      page.evaluate(
        () =>
          document.documentElement.scrollWidth >
          document.documentElement.clientWidth,
      )
    expect(await isTooWide()).toBe(false)
    await page.getByRole("button", { name: "Enregistrer" }).click()
    await expect(form(page)).toBeHidden()
    await expect(tile(page, "Sport")).toBeVisible()
    await expect(tile(page, "Dentiste")).toBeVisible()
    expect(await isTooWide()).toBe(false)
  })
})

test("shows the title of an event of half an hour", async ({ page }) => {
  await createFirstEvent(page, { ...DENTIST, end: ["2027-02-10", "10:00"] })
  const lines = timetable(page).locator(".tc-tile-lines")
  await expect(lines).toContainText("Dentiste")
  // Its line is whole, in a column of the week: the text alone is always in the page.
  const { width, height } = (await lines.boundingBox())!
  expect(width).toBeGreaterThan(100)
  expect(height).toBeGreaterThan(15)
})
