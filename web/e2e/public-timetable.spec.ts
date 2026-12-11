import { readFileSync } from "node:fs"
import { expect, test } from "@playwright/test"

const SHARED_TOKEN = "shared-e2e-token-2026"

test.describe("Public shareable timetable (/c/$token)", () => {
  test("sends strict privacy headers and token-free SEO tags", async ({
    request,
  }) => {
    const response = await request.get(`/c/${SHARED_TOKEN}`)
    expect(response.status()).toBe(200)
    expect(response.headers()["x-robots-tag"]).toBe(
      "noindex, nofollow, noarchive",
    )
    expect(response.headers()["referrer-policy"]).toBe("no-referrer")
    expect(response.headers()["cache-control"]).toBe("private, no-store")

    const html = await response.text()
    expect(html).toContain(
      'name="robots" content="noindex, nofollow, noarchive"',
    )
    expect(html).toContain('name="referrer" content="no-referrer"')
    expect(html).not.toContain('property="og:url"')
  })

  test("loads shared timetable, exports token-free .ics, supports Ctrl+K search, and imports into /app", async ({
    page,
  }) => {
    const errors: string[] = []
    page.on("pageerror", (error) => errors.push(error.message))
    page.on("console", (msg) => {
      if (msg.type() === "error") errors.push(msg.text())
    })

    await page.goto(`/c/${SHARED_TOKEN}`)
    await expect(
      page.getByRole("heading", { level: 1, name: "L3 Informatique · Lyon 1" }),
    ).toBeVisible()
    await expect(page.locator(".tc-day-header").first()).toBeVisible()
    await expect(
      page.getByText("Université Claude Bernard Lyon 1"),
    ).toBeVisible()

    // Full-calendar .ics export never leaks the bearer token
    const downloadPromise = page.waitForEvent("download")
    await page.getByRole("button", { name: /Télécharger \.ics/i }).click()
    const download = await downloadPromise
    const filePath = await download.path()
    expect(filePath).toBeTruthy()
    const ics = readFileSync(filePath, "utf8")
    expect(ics).toContain("BEGIN:VCALENDAR")
    expect(ics).toContain("Algorithmique")
    expect(ics).not.toContain(SHARED_TOKEN)

    // Ctrl+K quick search works on public viewer too
    await page.keyboard.press("Control+k")
    const searchDialog = page.getByRole("dialog", {
      name: /Rechercher un cours/i,
    })
    await expect(searchDialog).toBeVisible()
    await searchDialog.getByRole("combobox").fill("Compilation")
    await expect(searchDialog.getByText(/TP Compilation/i)).toBeVisible()
    await page.keyboard.press("Escape")

    // Dismiss mobile app bar
    const appBar = page.getByRole("region", {
      name: /Application mobile TimeCalendar/i,
    })
    await expect(appBar).toBeVisible()
    await appBar.getByRole("button", { name: /Masquer la suggestion/i }).click()
    await expect(appBar).toBeHidden()

    // 1-click "Ouvrir dans l’app web" saves to workspace and navigates to /app
    await page
      .getByRole("button", { name: /Ouvrir dans l['’]app web/i })
      .click()
    await expect(page).toHaveURL(/\/app$/)
    await expect(
      page
        .getByRole("complementary", { name: "Calendriers et navigation" })
        .getByText("L3 Informatique · Lyon 1"),
    ).toBeVisible()

    expect(errors).toEqual([])
  })

  test("shows not-found state for invalid or unknown tokens without echoing the token", async ({
    page,
  }) => {
    const unknown = "unknown-token-999999"
    await page.goto(`/c/${unknown}`)
    await expect(
      page.getByRole("heading", { name: /introuvable/i }),
    ).toBeVisible()
    await expect(page.locator("body")).not.toContainText(unknown)
  })
})
