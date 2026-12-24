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

export const createEvent = async (page: Page, title: string) => {
  await page
    .getByRole("button", { name: /(Nouvel|Créer un) événement/ })
    .first()
    .click()
  await page.getByLabel("Titre").fill(title)
  await page.getByRole("button", { name: "Enregistrer" }).click()
  await expect(tile(page, title)).toBeVisible()
}

/** On a class or an event that the page shows. */
export const addTask = async (page: Page, title: string, text: string) => {
  await tile(page, title).click()
  await page.getByRole("textbox", { name: "Nouvelle tâche" }).fill(text)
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
