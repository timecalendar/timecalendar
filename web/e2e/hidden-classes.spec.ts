import { expect, test, type Page } from "@playwright/test"

// Hiding classes, in the built website: one, all with the name, undo, the list,
// after a reload and in two tabs.

const ALGO = "Algorithmique & Structures de données"
const COMPILERS = "TP Compilation · Groupe A"

const inTimetable = (page: Page, title: string) =>
  page.getByRole("main").getByText(title)
const listButton = (page: Page, count = 0) =>
  page.getByRole("button", {
    name: count > 0 ? `Événements masqués (${count})` : "Événements masqués",
    exact: true,
  })
const rowOf = (page: Page, title: string) =>
  page
    .getByRole("dialog", { name: "Événements masqués" })
    .getByRole("listitem")
    .filter({ hasText: title })

async function openCalendar(page: Page) {
  await page.goto("/app")
  await page.getByRole("button", { name: /Importer un lien iCal/i }).click()
  const dialog = page.getByRole("dialog", { name: /Ajouter un calendrier/i })
  await dialog
    .getByRole("textbox", { name: /Lien iCal/i })
    .fill("https://ent.example.com/l3-info.ics")
  await dialog.getByRole("button", { name: /Importer le calendrier/i }).click()
  await expect(dialog).toBeHidden()
  await expect(inTimetable(page, ALGO)).toBeVisible()
}

/** Opens the first class with this title, and chooses Hide in its menu. */
async function chooseHide(page: Page, title: string) {
  await inTimetable(page, title).first().click()
  await page.getByRole("button", { name: "Options du cours" }).click()
  await page.getByRole("menuitem", { name: "Masquer" }).click()
}

async function hideAll(page: Page, title: string) {
  await chooseHide(page, title)
  const scope = page.getByRole("dialog", { name: "Masquer" })
  await scope.getByRole("radio", { name: "Toutes les séances" }).check()
  await scope.getByRole("button", { name: "Masquer" }).click()
}

test("hides one class, takes it back, and finds it in the list after a reload", async ({
  page,
}) => {
  await openCalendar(page)
  await expect(listButton(page)).toBeVisible()

  await chooseHide(page, ALGO)
  await expect(
    page.getByText("Événement masqué", { exact: true }),
  ).toBeVisible()
  await expect(inTimetable(page, ALGO)).toHaveCount(0)
  await expect(page.getByRole("main")).toBeFocused()
  await page.emulateMedia({ media: "print" })
  await expect(page.getByTestId("print-schedule")).not.toContainText(ALGO)
  await page.emulateMedia({ media: "screen" })

  await page.getByRole("button", { name: "Annuler" }).click()
  await expect(inTimetable(page, ALGO)).toBeVisible()
  await expect(listButton(page)).toBeVisible()

  await chooseHide(page, ALGO)
  await expect(listButton(page, 1)).toBeVisible()
  await page.reload()
  await expect(inTimetable(page, COMPILERS)).toHaveCount(2)
  await expect(inTimetable(page, ALGO)).toHaveCount(0)

  await listButton(page, 1).click()
  await rowOf(page, ALGO)
    .getByRole("button", { name: /^Afficher/ })
    .click()
  await expect(page.getByText("Aucun événement masqué")).toBeVisible()
  await page.keyboard.press("Escape")
  await expect(listButton(page)).toBeFocused()
  await expect(inTimetable(page, ALGO)).toBeVisible()
})

test("hides one session or all of them, in every view and in the search", async ({
  page,
}) => {
  await openCalendar(page)
  await chooseHide(page, COMPILERS)
  await page
    .getByRole("dialog", { name: "Masquer" })
    .getByRole("button", { name: "Masquer" })
    .click()
  await expect(inTimetable(page, COMPILERS)).toHaveCount(1)

  await hideAll(page, COMPILERS)
  await expect(inTimetable(page, COMPILERS)).toHaveCount(0)
  await expect(listButton(page, 2)).toBeVisible()
  await page.keyboard.press("a")
  await expect(inTimetable(page, ALGO)).toBeVisible()
  await expect(inTimetable(page, COMPILERS)).toHaveCount(0)

  await page.keyboard.press("Control+k")
  const search = page.getByRole("dialog", { name: /Rechercher un cours/i })
  await search.getByRole("combobox").fill("Compilation")
  await expect(search.getByRole("option")).toHaveCount(0)
  await page.keyboard.press("Escape")
  await expect(search).toBeHidden()

  // The session that was hidden on its own stays hidden.
  await listButton(page, 2).click()
  await expect(rowOf(page, COMPILERS)).toHaveCount(2)
  await rowOf(page, "2 séances")
    .getByRole("button", { name: /^Afficher/ })
    .click()
  await expect(rowOf(page, COMPILERS)).toHaveCount(1)
  await page.keyboard.press("Escape")
  await expect(inTimetable(page, COMPILERS)).toHaveCount(1)
})

test("follows the other tab, and undoes only its own edit", async ({
  page,
  context,
}) => {
  await openCalendar(page)
  const other = await context.newPage()
  await other.goto("/app")
  await expect(inTimetable(other, ALGO)).toBeVisible()

  await chooseHide(page, ALGO)
  await expect(inTimetable(other, ALGO)).toHaveCount(0)
  await hideAll(other, COMPILERS)
  await expect(inTimetable(page, COMPILERS)).toHaveCount(0)

  await page.getByRole("button", { name: "Annuler" }).click()
  for (const tab of [page, other]) {
    await expect(inTimetable(tab, ALGO)).toBeVisible()
    await expect(inTimetable(tab, COMPILERS)).toHaveCount(0)
    await expect(listButton(tab, 1)).toBeVisible()
  }
})
