import { expect, test } from "@playwright/test"

test.describe("Public SSR & SEO routes", () => {
  test("home page renders SSR HTML, navigation, and instant theme toggle", async ({
    page,
  }) => {
    const errors: string[] = []
    page.on("pageerror", (error) => errors.push(error.message))
    page.on("console", (msg) => {
      if (msg.type() === "error") errors.push(msg.text())
    })

    const response = await page.goto("/")
    expect(response?.status()).toBe(200)
    await expect(page).toHaveTitle(/TimeCalendar/)
    await expect(
      page.getByRole("heading", {
        level: 1,
        name: /Consultez votre emploi du temps universitaire/i,
      }),
    ).toBeVisible()

    // Opening the theme menu and picking Sombre / Clair updates the root scheme.
    const toggle = page.getByRole("button", { name: /Thème/i })
    await expect(page.locator("html")).toHaveAttribute("data-light", "")
    await toggle.click()
    await page.getByRole("menuitemradio", { name: "Sombre" }).click()
    await expect(page.locator("html")).toHaveAttribute("data-dark", "")
    await toggle.click()
    await page.getByRole("menuitemradio", { name: "Clair" }).click()
    await expect(page.locator("html")).toHaveAttribute("data-light", "")

    expect(errors).toEqual([])
  })

  test("schools directory and school detail pages render SSR metadata and 404 on unknown slug", async ({
    page,
    request,
  }) => {
    await page.goto("/ecoles")
    await expect(
      page.getByRole("heading", { level: 1, name: /Choisissez votre/i }),
    ).toBeVisible()
    await expect(page.getByText("INSA Lyon")).toBeVisible()
    await expect(
      page.locator('script[type="application/ld+json"]'),
    ).toHaveCount(1)

    await page.goto("/ecoles/insa-lyon")
    await expect(page).toHaveTitle(/INSA Lyon/)
    await expect(
      page.getByRole("heading", { level: 1, name: /INSA Lyon/i }),
    ).toBeVisible()

    await page.goto("/universites/lyon-1")
    await expect(page).toHaveTitle(/Lyon 1/)

    const missing = await request.get("/ecoles/non-existent-school-slug")
    expect(missing.status()).toBe(404)
  })

  test("about, privacy policy, support, and assistants routes render cleanly", async ({
    page,
  }) => {
    for (const path of [
      "/about",
      "/privacy-policy",
      "/privacy-policy/en",
      "/support",
      "/support/en",
      "/assistants",
    ]) {
      const response = await page.goto(path)
      expect(response?.status(), `status on ${path}`).toBe(200)
    }
    await page.goto("/support")
    await expect(page.locator("#contact")).toBeVisible()
  })

  test("no page is wider than a small screen", async ({ page }) => {
    for (const path of [
      "/",
      "/ecoles",
      "/ecoles/insa-lyon",
      "/universites/lyon-1",
      "/guides",
      "/about",
      "/support",
      "/support/en",
      "/privacy-policy",
      "/privacy-policy/en",
      "/assistants",
      "/account-deletion",
    ]) {
      await page.goto(path)
      for (const width of [320, 360, 390]) {
        await page.setViewportSize({ width, height: 800 })
        await expect
          .poll(
            () => page.evaluate(() => document.documentElement.scrollWidth),
            `${path}, ${width} px`,
          )
          .toBe(width)
      }
    }
  })
})
