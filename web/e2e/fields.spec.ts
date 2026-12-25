import { expect, test, type Page } from "@playwright/test"

// What only a real browser draws around a field that has the focus.

const openForm = async (page: Page) => {
  await page.goto("/app")
  await page.getByRole("button", { name: /Créer un événement/ }).click()
  await expect(
    page.getByRole("dialog", { name: "Nouvel événement" }),
  ).toBeVisible()
}

for (const label of ["Date de début", "Heure de début"])
  test(`shows where the keyboard is on the icon of « ${label} »`, async ({
    page,
  }) => {
    await openForm(page)
    const field = page.getByLabel(label)
    const { x, y, width, height } = (await field.boundingBox())!
    // The middle of the field, clear of its own line.
    const icon = () =>
      page.screenshot({
        animations: "disabled",
        clip: { x: x + width - 28, y: y + 6, width: 28, height: height - 12 },
      })
    await field.focus()
    const before = await icon()
    // Each part of the value takes the focus, then the icon, which is the only
    // one that takes it away from the field itself.
    while (await field.evaluate((input) => input.matches(":focus")))
      await page.keyboard.press("Tab")
    expect(
      await field.evaluate((input) => input.matches(":focus-within")),
    ).toBe(true)
    // A ring of 2 px, more than the few points that a cut one leaves.
    const changed = await page.evaluate(
      async (pictures) => {
        const [a, b] = await Promise.all(
          pictures.map(async (picture) => {
            const image = await createImageBitmap(
              new Blob([
                Uint8Array.from(atob(picture), (c) => c.charCodeAt(0)),
              ]),
            )
            const canvas = new OffscreenCanvas(image.width, image.height)
            const context = canvas.getContext("2d")!
            context.drawImage(image, 0, 0)
            return context.getImageData(0, 0, image.width, image.height).data
          }),
        )
        let points = 0
        for (let i = 0; i < a!.length; i += 4)
          if (Math.abs(a![i]! - b![i]!) > 40) points++
        return points
      },
      [before, await icon()].map((picture) => picture.toString("base64")),
    )
    expect(changed).toBeGreaterThan(80)
  })

test("draws a thicker line around the field with the focus in high contrast", async ({
  page,
}) => {
  await page.emulateMedia({ forcedColors: "active" })
  await openForm(page)
  const line = (label: string) =>
    page
      .getByLabel(label)
      .locator("xpath=following-sibling::fieldset | ../fieldset")
      .first()
  await page.getByLabel("Lieu", { exact: true }).focus()
  await expect(line("Lieu")).toHaveCSS("border-top-width", "2px")
  await expect(line("Titre")).toHaveCSS("border-top-width", "1px")
})
