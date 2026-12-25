import {
  expect as baseExpect,
  test,
  type APIRequestContext,
  type Page,
} from "@playwright/test"

// Tasks on classes and on the student's own events, in the built website: with
// the keyboard, after a reload, in two tabs, and when the school changes a class.

const expect = baseExpect.configure({ timeout: 10_000 })
// The mock server gives class hours in the time zone of this computer.
test.use({ timezoneId: Intl.DateTimeFormat().resolvedOptions().timeZone })

const ALGO = "Algorithmique & Structures de données"
const ALGO_ID = "e2e-ev-1"
const COMPILERS = "TP Compilation · Groupe A"
const BACKEND = "http://127.0.0.1:4199"

const timetable = (page: Page) => page.getByRole("main")
const tile = (page: Page, title: string) =>
  timetable(page).getByText(title, { exact: true }).first()
const details = (page: Page, title: string) =>
  page.getByRole("dialog", { name: title })
const newTask = (page: Page) =>
  page.getByRole("textbox", { name: "Nouvelle tâche" })
const taskButton = (page: Page, text: string) =>
  page.getByRole("button", { name: text, exact: true })
const texts = (page: Page) =>
  page.getByRole("dialog").getByRole("button", { name: /^Modifier : / })
const tasksPage = (page: Page) => page.getByRole("dialog", { name: /^Tâches/ })
const undo = (page: Page) =>
  page.getByRole("dialog").getByRole("button", { name: "Annuler" })

const close = async (page: Page) => {
  await page.keyboard.press("Escape")
  await expect(page.getByRole("dialog")).toHaveCount(0)
}

/** A calendar of this test alone: the school can change its classes. */
async function openCalendar(page: Page, name: string) {
  const url = `https://ent.example.com/${name}.ics`
  await page.goto("/app")
  await page.getByRole("button", { name: /Importer un lien iCal/i }).click()
  const dialog = page.getByRole("dialog", { name: /Ajouter un calendrier/i })
  await dialog.getByRole("textbox", { name: /Lien iCal/i }).fill(url)
  await dialog.getByRole("button", { name: /Importer le calendrier/i }).click()
  await expect(dialog).toBeHidden()
  await expect(tile(page, ALGO)).toBeVisible()
  return async (
    request: APIRequestContext,
    changes: Record<string, "gone" | "moved">,
  ) => {
    await request.post(`${BACKEND}/__test/changes`, { data: { url, changes } })
    await page.getByRole("button", { name: /^Actualis/ }).click()
  }
}

/**
 * An event of today at 10:00, from the first visit's screen. The form proposes
 * the present hour: late in the evening the event would be on two days.
 */
async function createEvent(page: Page, title: string) {
  await page.goto("/app")
  await page.getByRole("button", { name: /Créer un événement/ }).click()
  await page.getByLabel("Titre").fill(title)
  const today = new Date().toLocaleDateString("sv-SE")
  await page.getByLabel("Date de début").fill(today)
  await page.getByLabel("Heure de début").fill("10:00")
  await expect(page.getByLabel("Date de fin")).toHaveValue(today)
  await page.getByRole("button", { name: "Enregistrer" }).click()
}

async function openTasks(page: Page) {
  await page.getByRole("button", { name: /^Tâches( \(\d+\))?$/ }).click()
  await expect(tasksPage(page)).toBeVisible()
}

async function addTasks(page: Page, ...added: string[]) {
  // The field is behind a button while there is no task.
  const first = taskButton(page, "Ajouter une tâche")
  await expect(first.or(newTask(page))).toBeVisible()
  if (await first.isVisible()) {
    await first.focus()
    await page.keyboard.press("Enter")
    await expect(newTask(page)).toBeFocused()
  }
  await newTask(page).focus()
  for (const text of added) {
    await page.keyboard.type(text)
    await page.keyboard.press("Enter")
    await expect(texts(page).filter({ hasText: text })).toBeVisible()
  }
}

test("adds three tasks to an event, orders and ticks them, removes the event and takes it back", async ({
  page,
}) => {
  const errors: string[] = []
  page.on("pageerror", (error) => errors.push(error.message))
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(message.text())
  })
  await createEvent(page, "Dentiste")
  await tile(page, "Dentiste").click()

  // The keyboard alone, from here to the count.
  await addTasks(page, "Un", "Deux", "Trois")
  await taskButton(page, "Monter : Trois").focus()
  await page.keyboard.press("Enter")
  await expect(texts(page)).toHaveText(["Un", "Trois", "Deux"])
  await expect(taskButton(page, "Monter : Trois")).toBeFocused()
  await page.keyboard.press("Enter")
  await expect(texts(page)).toHaveText(["Trois", "Un", "Deux"])
  await page.getByRole("checkbox", { name: "Un", exact: true }).focus()
  await page.keyboard.press("Space")
  await expect(
    details(page, "Dentiste").getByText("Tâches terminées : 1 sur 3"),
  ).toBeAttached()
  await close(page)
  await expect(
    timetable(page).getByText("Tâches terminées : 1 sur 3"),
  ).toBeAttached()

  await page.reload()
  await tile(page, "Dentiste").click()
  await expect(texts(page)).toHaveText(["Trois", "Un", "Deux"])
  await taskButton(page, "Supprimer : Un").click()
  await expect(texts(page)).toHaveText(["Trois", "Deux"])
  await expect(undo(page)).toBeFocused()
  await page.keyboard.press("Enter")
  await expect(texts(page)).toHaveText(["Trois", "Un", "Deux"])

  await page.getByRole("button", { name: "Supprimer", exact: true }).click()
  await expect(
    page.getByRole("heading", { name: "Ajoutez votre emploi du temps" }),
  ).toBeVisible()
  await page
    .getByRole("listitem")
    .filter({ hasText: "Événement supprimé" })
    .getByRole("button", { name: "Annuler" })
    .click()
  await tile(page, "Dentiste").click()
  await expect(texts(page)).toHaveText(["Trois", "Un", "Deux"])
  await expect(page.getByRole("checkbox", { name: "Un" })).toBeChecked()

  await page.reload()
  await openTasks(page)
  await expect(texts(page)).toHaveText(["Trois", "Un", "Deux"])
  expect(errors).toEqual([])
})

test("follows a class that moves, disappears and comes back", async ({
  page,
  request,
}) => {
  const change = await openCalendar(page, "tasks-class")
  await tile(page, ALGO).click()
  await addTasks(page, "Lire le chapitre 3")
  // Typed while the school moves the class, and not saved yet.
  await taskButton(page, "Modifier : Lire le chapitre 3").click()
  const field = page.getByRole("textbox", { name: "Tâche", exact: true })
  await field.press("End")
  await page.keyboard.type(" et 4")
  await page.keyboard.press("Enter")
  await expect(texts(page)).toHaveText(["Lire le chapitre 3 et 4"])
  await close(page)

  await change(request, { [ALGO_ID]: "moved" })
  await expect(
    timetable(page).getByRole("button", {
      name: /^Algorithmique.*10:30 – 12:30/,
    }),
  ).toBeVisible()
  await tile(page, ALGO).click()
  await expect(details(page, ALGO)).toContainText("10:30 – 12:30")
  await expect(texts(page)).toHaveText(["Lire le chapitre 3 et 4"])
  await close(page)

  await change(request, { [ALGO_ID]: "gone" })
  await expect(tile(page, ALGO)).toHaveCount(0)
  await openTasks(page)
  const lost = page.getByRole("region", { name: "Tâches sans cours" })
  await expect(lost).toContainText("Lire le chapitre 3 et 4")
  await expect(lost).toContainText(ALGO)

  // Given to another class with the keyboard, then taken back.
  await lost.getByRole("button", { name: /^Rattacher à un cours/ }).focus()
  await page.keyboard.press("Enter")
  await expect(page.getByRole("combobox")).toBeFocused()
  await page.keyboard.type("Compilation")
  await expect(page.getByRole("option").first()).toBeVisible()
  await page.keyboard.press("Enter")
  await expect(lost).toHaveCount(0)
  await expect(
    tasksPage(page).getByRole("list", { name: COMPILERS }),
  ).toContainText("Lire le chapitre 3 et 4")
  await expect(undo(page)).toBeFocused()
  await page.keyboard.press("Enter")
  await expect(lost).toContainText("Lire le chapitre 3 et 4")
  await close(page)

  await change(request, {})
  await expect(tile(page, ALGO)).toBeVisible()
  await openTasks(page)
  await expect(lost).toHaveCount(0)
  await tasksPage(page)
    .getByRole("button", { name: new RegExp(`^Ouvrir ${ALGO}`) })
    .click()
  await expect(details(page, ALGO)).toBeVisible()
  await expect(texts(page)).toHaveText(["Lire le chapitre 3 et 4"])
})

test("keeps the edits of two tabs, and the text being typed in one", async ({
  page,
  context,
}) => {
  await openCalendar(page, "tasks-tabs")
  await tile(page, ALGO).click()
  await addTasks(page, "Un", "Deux")
  const other = await context.newPage()
  await other.goto("/app")
  await tile(other, ALGO).click()
  await expect(texts(other)).toHaveText(["Un", "Deux"])

  await taskButton(page, "Modifier : Un").click()
  const field = page.getByRole("textbox", { name: "Tâche", exact: true })
  await field.fill("Un, à rendre")
  await taskButton(other, "Descendre : Un").click()
  await expect(texts(other)).toHaveText(["Deux", "Un"])
  await other.getByRole("checkbox", { name: "Deux" }).click()
  await addTasks(other, "Trois")
  await taskButton(other, "Supprimer : Un").click()

  // This tab shows what the other one did, and still holds what is typed.
  await expect(page.getByRole("checkbox", { name: "Deux" })).toBeChecked()
  await expect(field).toHaveValue("Un, à rendre")
  await expect(field).toBeFocused()
  await page.keyboard.press("Enter")
  for (const tab of [page, other])
    await expect(texts(tab)).toHaveText(["Un, à rendre", "Deux", "Trois"])

  await page.reload()
  await openTasks(page)
  await expect(texts(page)).toHaveText(["Un, à rendre", "Deux", "Trois"])
})

test("keeps the tasks of a calendar that is removed, and says so", async ({
  page,
}) => {
  await openCalendar(page, "tasks-removed")
  await tile(page, ALGO).click()
  await addTasks(page, "Un", "Deux")
  await close(page)
  await page.getByRole("button", { name: /^Options de / }).click()
  await page.getByRole("menuitem", { name: "Supprimer" }).click()
  const sheet = page.getByRole("dialog")
  await expect(sheet).toContainText("2 tâches")
  await sheet.getByRole("button", { name: "Supprimer" }).click()
  await expect(sheet).toHaveCount(0)
  await expect(tile(page, ALGO)).toHaveCount(0)

  // Without any calendar left, the page is still one click away.
  await page.reload()
  await openTasks(page)
  await expect(
    page.getByRole("region", { name: "Tâches sans cours" }),
  ).toContainText("Un")
  await expect(texts(page)).toHaveCount(2)
})

test.describe("on a phone", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true })

  test("lists the tasks without a page wider than the screen", async ({
    page,
  }) => {
    await createEvent(page, "Dentiste")
    await tile(page, "Dentiste").click()
    const word = "Anticonstitutionnellement".repeat(4)
    await addTasks(page, word, "Deux")
    const isTooWide = () =>
      page.evaluate(() =>
        [
          document.documentElement,
          ...document.querySelectorAll("[role=dialog]"),
        ]
          .map((element) => element.scrollWidth - element.clientWidth)
          .some((extra) => extra > 0),
      )
    expect(await isTooWide()).toBe(false)
    await close(page)
    await page.getByRole("banner").getByRole("button").first().click()
    await openTasks(page)
    await expect(texts(page)).toHaveText([word, "Deux"])
    expect(await isTooWide()).toBe(false)
  })
})
