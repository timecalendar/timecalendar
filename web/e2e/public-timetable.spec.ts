import { expect, test, type APIRequestContext } from "@playwright/test"

const MOCK_BACKEND_URL = "http://127.0.0.1:4199"

async function registerCalendar(
  request: APIRequestContext,
  suffix: string,
): Promise<string> {
  const response = await request.post(`${MOCK_BACKEND_URL}/calendars`, {
    data: {
      url: `https://ent.example.com/${suffix}.ics`,
      name: `Secret Calendar ${suffix}`,
      schoolName: "",
    },
  })
  expect(response.status()).toBe(200)
  const body = (await response.json()) as { token: string }
  return body.token
}

test.describe("Disabled shared calendar routes", () => {
  test("returns 404 on /c/$token without fetching or rendering calendar data", async ({
    page,
    request,
  }, testInfo) => {
    const suffix = `disabled-share-${testInfo.workerIndex}-${Date.now()}`
    const probeToken = await registerCalendar(request, suffix)

    const response = await request.get(`/c/${probeToken}`)
    expect(response.status()).toBe(404)
    expect(response.headers()["referrer-policy"]).toBe("no-referrer")
    expect(response.headers()["x-robots-tag"]).toBe(
      "noindex, nofollow, noarchive",
    )
    const html = await response.text()
    expect(html).not.toContain(probeToken)
    expect(html).not.toContain(`Secret Calendar ${suffix}`)

    const pageResponse = await page.goto(`/c/${probeToken}`)
    expect(pageResponse?.status()).toBe(404)
    await expect(
      page.getByRole("heading", { level: 1, name: /Page introuvable/i }),
    ).toBeVisible()
    await expect(page.locator("body")).not.toContainText(probeToken)
    await expect(page.locator("body")).not.toContainText(
      `Secret Calendar ${suffix}`,
    )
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
    const suffix = `disabled-import-${testInfo.workerIndex}-${Date.now()}`
    const probeToken = await registerCalendar(request, suffix)

    await page.goto(`/app#import=${probeToken}`)
    await expect(
      page.getByRole("heading", { name: /Ajoutez votre emploi du temps/i }),
    ).toBeVisible()
    await page.waitForLoadState("networkidle")
    await expect(
      page.getByRole("dialog", { name: /Ajouter un calendrier/i }),
    ).toHaveCount(0)

    const syncLog = await request.get(`${MOCK_BACKEND_URL}/__test/sync-tokens`)
    expect(syncLog.status()).toBe(200)
    const body = (await syncLog.json()) as { tokens: string[] }
    expect(body.tokens).not.toContain(probeToken)
  })
})
