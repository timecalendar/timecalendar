import { expect, test } from "@playwright/test"

test.describe("Interactive student web calendar (/app)", () => {
  test("redirects /calendar to /app and supports demo onboarding, views, detail sheet, Ctrl+K search, and .ics export", async ({
    page,
  }) => {
    const errors: string[] = []
    page.on("pageerror", (error) => errors.push(error.message))
    page.on("console", (msg) => {
      if (msg.type() === "error") errors.push(msg.text())
    })

    await page.goto("/calendar")
    await expect(page).toHaveURL(/\/app$/)

    // Welcome empty state -> 1-click demo
    await expect(
      page.getByRole("heading", { name: /Votre emploi du temps/i }),
    ).toBeVisible()
    await page.getByRole("button", { name: /Essayer la démo/i }).click()

    // Desktop timed grid loads
    await expect(page.locator(".tc-day-header").first()).toBeVisible()
    await expect(
      page
        .getByRole("complementary", { name: "Calendriers et navigation" })
        .getByText("L3 Informatique · Démo"),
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

    // Open Event Detail Sheet & trigger single-event .ics download
    await page
      .locator("main")
      .getByText("Algorithmique avancée")
      .first()
      .click()
    const detailDialog = page.getByRole("dialog")
    await expect(detailDialog).toBeVisible()
    const downloadPromise = page.waitForEvent("download")
    await detailDialog
      .getByRole("button", { name: /Ajouter au calendrier \(\.ics\)/i })
      .click()
    const download = await downloadPromise
    expect(download.suggestedFilename()).toMatch(/\.ics$/)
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
    await page.getByRole("button", { name: /Essayer la démo/i }).click()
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
})
