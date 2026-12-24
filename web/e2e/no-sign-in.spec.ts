import { expect, test } from "@playwright/test"

test.describe("without the settings of a sign-in", () => {
  test("the page only says where to write", async ({ page, request }) => {
    await page.goto("/account-deletion")
    await expect(
      page.getByRole("heading", { level: 2, name: "Écrivez-nous" }),
    ).toBeVisible()
    await expect(page.locator("main").getByRole("button")).toHaveCount(0)
    await expect(page.locator("a[href^='/auth/']")).toHaveCount(0)
    for (const path of ["/auth/sign-in", "/auth/callback"])
      expect((await request.get(path)).status()).toBe(404)
  })
})
