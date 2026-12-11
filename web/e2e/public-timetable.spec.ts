import { expect, test } from "@playwright/test"

const MOCK_BACKEND_URL = "http://127.0.0.1:4199"

test.describe("Disabled shared calendar routes", () => {
  test("returns 404 on /c/$token without fetching or rendering calendar data", async ({
    page,
    request,
  }, testInfo) => {
    const probeToken = `disabled-share-${testInfo.workerIndex}-${Date.now()}`
    const response = await request.get(`/c/${probeToken}`)
    expect(response.status()).toBe(404)
    const html = await response.text()
    expect(html).not.toContain(probeToken)
    expect(html).not.toContain("L3 Informatique")

    const pageResponse = await page.goto(`/c/${probeToken}`)
    expect(pageResponse?.status()).toBe(404)
    await expect(
      page.getByRole("heading", { level: 1, name: /Page introuvable/i }),
    ).toBeVisible()
    await expect(page.locator("body")).not.toContainText(probeToken)
    await expect(page.locator("body")).not.toContainText("L3 Informatique")
    await expect(page.locator(".tc-day-header")).toHaveCount(0)

    const syncLog = await request.get(`${MOCK_BACKEND_URL}/__test/sync-tokens`)
    expect(syncLog.status()).toBe(200)
    const body = (await syncLog.json()) as { tokens: string[] }
    expect(body.tokens).not.toContain(probeToken)
  })

  test("ignores /app#import=<token> without opening the add-calendar dialog", async ({
    page,
    request,
  }, testInfo) => {
    const probeToken = `disabled-import-${testInfo.workerIndex}-${Date.now()}`
    await page.goto(`/app#import=${probeToken}`)
    await expect(
      page.getByRole("heading", { name: /Ajoutez votre emploi du temps/i }),
    ).toBeVisible()
    await expect(
      page.getByRole("dialog", { name: /Ajouter un calendrier/i }),
    ).toHaveCount(0)

    const syncLog = await request.get(`${MOCK_BACKEND_URL}/__test/sync-tokens`)
    expect(syncLog.status()).toBe(200)
    const body = (await syncLog.json()) as { tokens: string[] }
    expect(body.tokens).not.toContain(probeToken)
  })
})
