import { expect, test, type Page } from "@playwright/test"

const SHARED_TOKEN = "shared-e2e-token-2026"

async function importSharedCalendar(page: Page, token = SHARED_TOKEN) {
  await page.getByRole("button", { name: /Ouvrir un lien partagé/i }).click()
  const addDialog = page.getByRole("dialog", { name: /Ajouter un calendrier/i })
  await expect(addDialog).toBeVisible()
  await addDialog.getByLabel(/Lien partagé ou code/i).fill(token)
  await addDialog
    .getByRole("button", { name: /Ajouter ce calendrier/i })
    .click()
  await expect(addDialog).toBeHidden()
}

test.describe("Interactive student web calendar (/app)", () => {
  test("redirects /calendar to /app and supports shared import, views, detail sheet, Ctrl+K search, and menu", async ({
    page,
  }) => {
    const errors: string[] = []
    page.on("pageerror", (error) => errors.push(error.message))
    page.on("console", (msg) => {
      if (msg.type() === "error") errors.push(msg.text())
    })

    await page.goto("/calendar")
    await expect(page).toHaveURL(/\/app$/)

    // Welcome empty state -> import shared calendar
    await expect(
      page.getByRole("heading", { name: /Ajoutez votre emploi du temps/i }),
    ).toBeVisible()
    await importSharedCalendar(page)

    // Desktop timed grid loads
    await expect(page.locator(".tc-day-header").first()).toBeVisible()
    await expect(
      page
        .getByRole("complementary", { name: "Calendriers et navigation" })
        .getByText("L3 Informatique · Lyon 1"),
    ).toBeVisible()

    // Switch views via keyboard shortcuts (a -> Agenda, 5 -> 5 jours)
    await page.keyboard.press("a")
    await expect(
      page.getByRole("button", { name: "Agenda", pressed: true }),
    ).toBeVisible()
    await page.keyboard.press("5")
    await expect(
      page.getByRole("button", { name: "5 jours", pressed: true }),
    ).toBeVisible()
    await expect(page.locator(".tc-day-header").first()).toBeVisible()

    // Open Event Detail Sheet
    await page
      .locator("main")
      .getByText("Algorithmique & Structures de données")
      .first()
      .click()
    const detailDialog = page.getByRole("dialog")
    await expect(detailDialog).toBeVisible()
    await page.keyboard.press("Escape")
    await expect(detailDialog).toBeHidden()

    // Open Quick Search via Ctrl+K, search, and jump to a course
    await page.keyboard.press("Control+k")
    const searchDialog = page.getByRole("dialog", {
      name: /Rechercher un cours/i,
    })
    await expect(searchDialog).toBeVisible()
    const searchInput = searchDialog.getByRole("combobox")
    await searchInput.fill("Algorithmique")
    await expect(searchDialog.getByRole("option").first()).toBeVisible()
    await searchInput.press("Enter")
    await expect(searchDialog).toBeHidden()
    // Picking a search result opens its detail sheet
    const pickedDetail = page.getByRole("dialog")
    await expect(pickedDetail).toBeVisible()
    await page.keyboard.press("Escape")
    await expect(pickedDetail).toBeHidden()

    // Open Keyboard Shortcuts dialog with ?
    await page.keyboard.press("?")
    await expect(
      page.getByRole("dialog", { name: /Raccourcis clavier/i }),
    ).toBeVisible()
    await page.keyboard.press("Escape")

    // Print schedule container is present in DOM for Ctrl+P
    await expect(page.getByTestId("print-schedule")).toBeAttached()

    expect(errors).toEqual([])
  })

  test("renders responsive 7-day strip and day timeline on mobile viewport", async ({
    browser,
  }) => {
    const context = await browser.newContext({
      viewport: { width: 390, height: 844 },
      hasTouch: true,
      isMobile: true,
      locale: "fr-FR",
    })
    const page = await context.newPage()
    await page.goto("/app")
    await importSharedCalendar(page)
    await expect(
      page.getByRole("group", { name: /Jours de la semaine/i }),
    ).toBeVisible()
    const overflow = await page.evaluate(
      () =>
        document.documentElement.scrollWidth >
        document.documentElement.clientWidth,
    )
    expect(overflow).toBe(false)
    await context.close()
  })

  test("customizes subject color/name/emoji and toggles local exam overrides with persistence", async ({
    page,
  }) => {
    const errors: string[] = []
    page.on("pageerror", (error) => errors.push(error.message))
    page.on("console", (msg) => {
      if (msg.type() === "error") errors.push(msg.text())
    })

    await page.goto("/app")
    await importSharedCalendar(page)
    await expect(page.locator(".tc-day-header").first()).toBeVisible()

    // Open a regular course and mark it as an exam from the overflow menu
    await page
      .locator("main")
      .getByText("Algorithmique & Structures de données")
      .first()
      .click()
    const detailDialog = page.getByRole("dialog")
    await expect(detailDialog).toBeVisible()
    await detailDialog
      .getByRole("button", { name: /Options du cours/i })
      .click()
    await page.getByRole("menuitem", { name: /Marquer comme examen/i }).click()
    await expect(detailDialog.getByText("Examen")).toBeVisible()

    // Customize the subject right from the detail sheet
    await detailDialog
      .getByRole("button", { name: /Personnaliser la matière/i })
      .click()
    const editorDialog = page.getByRole("dialog", {
      name: /Personnaliser la matière/i,
    })
    await expect(editorDialog).toBeVisible()
    await editorDialog.getByLabel("Nom affiché").fill("Algo L3")
    await editorDialog.getByRole("button", { name: "Vert" }).click()
    await editorDialog.getByRole("button", { name: "Informatique" }).click()
    await editorDialog.getByRole("button", { name: "Enregistrer" }).click()
    await expect(editorDialog).toBeHidden()

    // The tile updates immediately and survives a full page reload
    await page.keyboard.press("Escape")
    await expect(
      page.locator("main").getByText("💻 Algo L3").first(),
    ).toBeVisible()

    await page.reload()
    await expect(
      page.locator("main").getByText("💻 Algo L3").first(),
    ).toBeVisible()

    // Open the Matières manager from the sidebar
    const sidebar = page.getByRole("complementary", {
      name: "Calendriers et navigation",
    })
    await sidebar.getByRole("button", { name: /Matières \(1 perso\)/i }).click()
    const managerDialog = page.getByRole("dialog", { name: "Matières" })
    await expect(managerDialog).toBeVisible()
    await expect(managerDialog.getByText("💻 Algo L3")).toBeVisible()
    await page.keyboard.press("Escape")

    expect(errors).toEqual([])
  })
})

test.describe("Event options menu (/app)", () => {
  test("asks for the scope when a subject has several sessions", async ({
    page,
  }) => {
    await page.goto("/app")
    await importSharedCalendar(page)
    const sessions = page.locator("main").getByText("TP Compilation · Groupe A")
    await expect(sessions).toHaveCount(2)

    await sessions.first().click()
    const detailDialog = page.getByRole("dialog")
    await detailDialog
      .getByRole("button", { name: /Options du cours/i })
      .click()
    await page.getByRole("menuitem", { name: "Marquer comme examen" }).click()

    const scopeDialog = page.getByRole("dialog", {
      name: "Marquer comme examen",
    })
    await expect(scopeDialog).toBeVisible()
    await expect(
      scopeDialog.getByRole("radio", { name: "Cette séance" }),
    ).toBeChecked()
    await scopeDialog.getByRole("radio", { name: "Toutes les séances" }).check()
    await page.keyboard.press("Enter")
    await expect(scopeDialog).toBeHidden()
    await expect(detailDialog.getByText("Examen")).toBeVisible()
    await page.keyboard.press("Escape")

    // The other session follows the subject-wide rule
    await sessions.nth(1).click()
    await expect(page.getByRole("dialog").getByText("Examen")).toBeVisible()
  })
})

test.describe("Interactive student web calendar — rename", () => {
  test("persists calendar renames through the backend and converges on fresh import", async ({
    page,
  }, testInfo) => {
    const errors: string[] = []
    page.on("pageerror", (error) => errors.push(error.message))
    page.on("console", (msg) => {
      if (msg.type() === "error") errors.push(msg.text())
    })

    const renameToken = `rename-e2e-${testInfo.workerIndex}-${testInfo.retry}-${Date.now()}`
    await page.goto("/app")
    await importSharedCalendar(page, renameToken)

    const sidebar = page.getByRole("complementary", {
      name: "Calendriers et navigation",
    })
    await expect(sidebar.getByText("L3 Informatique · Lyon 1")).toBeVisible()

    await sidebar
      .getByRole("button", { name: "Options de L3 Informatique · Lyon 1" })
      .click()
    await page.getByRole("menuitem", { name: "Renommer" }).click()

    const renameDialog = page.getByRole("dialog", {
      name: "Renommer le calendrier",
    })
    await expect(renameDialog).toBeVisible()
    const input = renameDialog.getByRole("textbox", { name: "Nom" })
    await input.fill("  Master 1 MIAGE  ")
    await renameDialog.getByRole("button", { name: "Enregistrer" }).click()
    await expect(renameDialog).toBeHidden()

    await expect(sidebar.getByText("Master 1 MIAGE")).toBeVisible()

    // Clearing localStorage and re-importing proves the rename persisted on the backend.
    await page.evaluate(() => localStorage.clear())
    await page.reload()
    await importSharedCalendar(page, renameToken)
    await expect(sidebar.getByText("Master 1 MIAGE")).toBeVisible()

    expect(errors).toEqual([])
  })
})
