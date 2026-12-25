import type { Page } from "@playwright/test"
import { expect, fillPassword } from "./bench"
import type { Site } from "./website"

// What a student does with an account in the calendar.

export const JOINED =
  "Vos calendriers et vos modifications sont sur cet appareil."
/** The box unticked: the browser keeps nothing. */
export const JOINED_HERE =
  "Les données de votre compte sont affichées sur cette page. Elles ne sont pas gardées sur cet ordinateur."
export const JOINED_NOTHING =
  "Votre compte est vide pour le moment. Ce que vous ajouterez ici y sera enregistré."
export const SIGNED_OUT = "Vous êtes déconnecté."
/** For a page that did not ask for it. */
export const DELETED = /^Ce compte a été supprimé\./
export const LOST_EDIT =
  "1 modification n’avait pas été envoyée. Elle est perdue."
/** The line under the calendars, of a browser that keeps nothing. */
export const TEMPORARY =
  "Session temporaire. Rien n’est gardé sur cet ordinateur."

/** Every sheet is a dialog, and its name ends with its close button. */
export const sheetOf = (page: Page, title: string) =>
  page.getByRole("dialog", { name: title })
export const accountSheet = (page: Page) =>
  sheetOf(page, "Compte et synchronisation")
export const question = (page: Page) =>
  sheetOf(page, "Ajouter les données de ce navigateur à votre compte ?")

export const openAccountSheet = async (page: Page) => {
  await page.getByRole("button", { name: "Menu", exact: true }).click()
  await page
    .getByRole("menuitem", { name: /^Compte et synchronisation/ })
    .click()
  await expect(accountSheet(page)).toBeVisible()
}

/** Signs in from the calendar, until the page is back. */
export const signInHere = async (
  page: Page,
  email: string,
  { stays = false } = {},
) => {
  await openAccountSheet(page)
  const sheet = accountSheet(page)
  if (stays) await sheet.getByRole("checkbox", { name: /^Rester/ }).check()
  await sheet.getByRole("link", { name: /une adresse e-mail/ }).click()
  await fillPassword(page, email)
}

export const answer = (
  page: Page,
  choice: "Ajouter" | "Ne pas ajouter" | "Annuler",
) => question(page).getByRole("button", { name: choice, exact: true }).click()

export const finishJoining = async (page: Page) => {
  await expect(
    page
      .getByText(JOINED)
      .or(page.getByText(JOINED_HERE))
      .or(page.getByText(JOINED_NOTHING)),
  ).toBeVisible()
  await page.getByRole("button", { name: "Terminé" }).click()
  await expect(page.getByRole("dialog")).toHaveCount(0)
}

/** Joins the account from a browser that holds nothing. */
export const joinEmpty = async (
  page: Page,
  email: string,
  options?: { stays: boolean },
) => {
  await page.goto("/app")
  await signInHere(page, email, options)
  await finishJoining(page)
}

/**
 * Joins the account, and adds what this browser holds. The box is ticked:
 * without it, the browser keeps its own calendar aside and offers nothing.
 */
export const joinAndAdd = async (page: Page, email: string) => {
  await signInHere(page, email, { stays: true })
  await answer(page, "Ajouter")
  await finishJoining(page)
}

export const signOutQuestion = (page: Page) =>
  sheetOf(page, "Se déconnecter de ce navigateur ?")

/** From the account sheet to the page that replaces the calendar. */
export const signOutHere = async (page: Page) => {
  await openAccountSheet(page)
  await accountSheet(page)
    .getByRole("button", { name: "Se déconnecter", exact: true })
    .click()
  await signOutQuestion(page)
    .getByRole("button", { name: "Se déconnecter", exact: true })
    .click()
  await expect(page.getByRole("heading", { name: SIGNED_OUT })).toBeVisible()
}

export const deleteHere = async (page: Page) => {
  await openAccountSheet(page)
  await accountSheet(page)
    .getByRole("button", { name: "Supprimer mon compte" })
    .click()
  await sheetOf(page, "Supprimer votre compte ?")
    .getByRole("button", { name: "Supprimer mon compte" })
    .click()
}

/** Loads the calendar from the page that took its place. */
export const loadAgain = async (page: Page) => {
  await page.getByRole("button", { name: "Terminé" }).click()
  await expect(page.getByRole("button", { name: "Menu" })).toBeVisible()
}

/** All that this website keeps in the browser, as one text. */
export const readStored = (page: Page) =>
  page.evaluate(async () => {
    const finished = <T>(request: IDBRequest<T>) =>
      new Promise<T>((resolve, reject) => {
        request.onsuccess = () => resolve(request.result)
        request.onerror = () => reject(new Error("The database did not answer"))
      })
    const databases = await indexedDB.databases()
    const rows = await Promise.all(
      databases.map(async ({ name = "" }) => {
        const database = await finished(indexedDB.open(name))
        const stores = [...database.objectStoreNames]
        const transaction = stores.length && database.transaction(stores)
        const content = await Promise.all(
          stores.map((store) =>
            finished(
              (transaction as IDBTransaction).objectStore(store).getAll(),
            ),
          ),
        )
        database.close()
        return { name, content }
      }),
    )
    const caches = await window.caches.keys()
    return JSON.stringify({
      rows,
      caches,
      local: Object.entries(window.localStorage),
      session: Object.entries(window.sessionStorage),
      cookies: document.cookie,
    })
  })

/** Nothing of these texts is in the browser of this page. */
export const expectNothingStored = async (
  page: Page,
  texts: readonly string[],
) => {
  const stored = await readStored(page)
  for (const text of texts) expect(stored).not.toContain(text)
}
export const expectStored = async (page: Page, text: string) =>
  expect(await readStored(page)).toContain(text)

/** The changes that reached our server, and whether an answer came back. */
export const changesSent = (site: Site, from = 0) =>
  site.server.way
    .passed("POST /v1/sync")
    .slice(from)
    .flatMap(({ body }) => {
      const { changes } = JSON.parse(body) as { changes: { id: string }[] }
      return changes
    })
/** For `way.next`: a request that carries an edit. */
export const hasChanges = (body: string) =>
  (JSON.parse(body) as { changes: unknown[] }).changes.length > 0
