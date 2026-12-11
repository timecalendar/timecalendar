import { expect, test } from "@playwright/test"

const SHARED_TOKEN = "shared-e2e-token-2026"

test.describe("Disabled shared calendar routes", () => {
  test("returns 404 on /c/$token without fetching or rendering calendar data", async ({
    page,
    request,
  }) => {
    const response = await request.get(`/c/${SHARED_TOKEN}`)
    expect(response.status()).toBe(404)
    const html = await response.text()
    expect(html).not.toContain(SHARED_TOKEN)
    expect(html).not.toContain("L3 Informatique")

    const pageResponse = await page.goto(`/c/${SHARED_TOKEN}`)
    expect(pageResponse?.status()).toBe(404)
    await expect(
      page.getByRole("heading", { level: 1, name: /Page introuvable/i }),
    ).toBeVisible()
    await expect(page.locator("body")).not.toContainText(SHARED_TOKEN)
    await expect(page.locator("body")).not.toContainText("L3 Informatique")
    await expect(page.locator(".tc-day-header")).toHaveCount(0)
  })

  test("ignores /app#import=<token> without opening the add-calendar dialog", async ({
    page,
  }) => {
    await page.goto(`/app#import=${SHARED_TOKEN}`)
    await expect(
      page.getByRole("heading", { name: /Ajoutez votre emploi du temps/i }),
    ).toBeVisible()
    await expect(
      page.getByRole("dialog", { name: /Ajouter un calendrier/i }),
    ).toHaveCount(0)
  })
})
