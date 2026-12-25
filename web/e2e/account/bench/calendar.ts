import type { Page } from "@playwright/test"
import { expect } from "./bench"

// What a student does in the calendar, on any page of the built website.

/** The classes of the test feed (server/src/e2e/test-feed/). */
export const MATHS = "Mathématiques CM"
export const PHYSICS = "Physique TD"

export const timetable = (page: Page) => page.getByRole("main")
export const tile = (page: Page, title: string) =>
  timetable(page).getByText(title, { exact: true }).first()

export const closeDialog = async (page: Page) => {
  await page.keyboard.press("Escape")
  await expect(page.getByRole("dialog")).toHaveCount(0)
}

export const importCalendar = async (page: Page, url: string) => {
  await page.goto("/app")
  await page.getByRole("button", { name: /Importer un lien iCal/i }).click()
  const dialog = page.getByRole("dialog", { name: /Ajouter un calendrier/i })
  await dialog.getByRole("textbox", { name: /Lien iCal/i }).fill(url)
  await dialog.getByRole("button", { name: /Importer le calendrier/i }).click()
  await expect(dialog).toBeHidden()
  await expect(tile(page, MATHS)).toBeVisible()
}

/** Like the calendar: the tests and the browsers live in UTC. */
export const today = () => new Date().toISOString().slice(0, 10)

/** Today at 10:00: the form proposes the next hour, which can be tomorrow. */
export const createEvent = async (page: Page, title: string) => {
  await page
    .getByRole("button", { name: /(Nouvel|Créer un) événement/ })
    .first()
    .click()
  await page.getByLabel("Titre").fill(title)
  await page.getByLabel("Date de début").fill(today())
  await page.getByLabel("Heure de début").fill("10:00")
  await page.getByRole("button", { name: "Enregistrer" }).click()
  await expect(tile(page, title)).toBeVisible()
}

/** On a class or an event that the page shows. */
export const addTask = async (page: Page, title: string, text: string) => {
  await tile(page, title).click()
  // The field is behind a button while there is no task.
  const first = page.getByRole("button", { name: "Ajouter une tâche" })
  const field = page.getByRole("textbox", { name: "Nouvelle tâche" })
  await expect(first.or(field)).toBeVisible()
  if (await first.isVisible()) await first.click()
  await field.fill(text)
  await page.keyboard.press("Enter")
  await expect(
    page.getByRole("button", { name: `Modifier : ${text}` }),
  ).toBeVisible()
  await closeDialog(page)
}

export const expectTask = async (page: Page, title: string, text: string) => {
  await tile(page, title).click()
  await expect(
    page.getByRole("button", { name: `Modifier : ${text}` }),
  ).toBeVisible()
  await closeDialog(page)
}

/** In the menu of a class that the page shows. */
const openOptions = async (page: Page, title: string, item: string) => {
  await tile(page, title).click()
  await page.getByRole("button", { name: "Options du cours" }).click()
  await page.getByRole("menuitem", { name: item, exact: true }).click()
}

export const renameSubject = async (
  page: Page,
  title: string,
  { to, color }: { to: string; color: string },
) => {
  await openOptions(page, title, "Personnaliser la matière")
  const editor = page.getByRole("dialog", { name: "Personnaliser la matière" })
  await editor.getByLabel("Nom affiché").fill(to)
  await editor.getByRole("radio", { name: color, exact: true }).click()
  await editor.getByRole("button", { name: "Enregistrer" }).click()
  await expect(editor).toBeHidden()
  await closeDialog(page)
  await expect(tile(page, to)).toBeVisible()
}

/** This session alone, or each class of the subject. */
const chooseScope = async (
  page: Page,
  title: string,
  { isAll, answer }: { isAll: boolean; answer: string },
) => {
  const scope = page.getByRole("dialog", { name: title })
  if (isAll)
    await scope.getByRole("radio", { name: "Toutes les séances" }).check()
  await scope.getByRole("button", { name: answer }).click()
  await expect(scope).toBeHidden()
}

/** Hides the first class of this name that the page shows. */
export const hideClass = async (page: Page, title: string) => {
  await openOptions(page, title, "Masquer")
  await chooseScope(page, "Masquer", { isAll: false, answer: "Masquer" })
}

export const expectHidden = (page: Page, count: number) =>
  expect(
    page.getByRole("button", { name: `Événements masqués (${count})` }),
  ).toBeVisible()

export const markSubjectAsExam = async (page: Page, title: string) => {
  await openOptions(page, title, "Marquer comme examen")
  await chooseScope(page, "Marquer comme examen", {
    isAll: true,
    answer: "Marquer",
  })
  await closeDialog(page)
}

export const examTile = (page: Page, title: string) =>
  timetable(page)
    .getByRole("button", { name: `Examen ${title}` })
    .first()

export const renameEvent = async (page: Page, title: string, to: string) => {
  await tile(page, title).click()
  await page.getByRole("button", { name: "Modifier", exact: true }).click()
  await page.getByLabel("Titre").fill(to)
  await page.getByRole("button", { name: "Enregistrer" }).click()
  await expect(page.getByRole("dialog", { name: to })).toBeVisible()
  await closeDialog(page)
}
