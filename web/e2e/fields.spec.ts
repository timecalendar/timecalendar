import { expect, test, type Locator, type Page } from "@playwright/test"

// What only a real browser draws around a field that has the focus.

const openForm = async (page: Page) => {
  await page.goto("/app")
  await page.getByRole("button", { name: /Créer un événement/ }).click()
  await expect(
    page.getByRole("dialog", { name: "Nouvel événement" }),
  ).toBeVisible()
}

const line = (page: Page, label: string) =>
  page
    .getByLabel(label, { exact: true })
    .locator("xpath=following-sibling::fieldset | ../fieldset")
    .first()

const colorOf = (part: Locator) =>
  part.evaluate((element) => getComputedStyle(element).borderTopColor)

// WebKit does not tell React about the focus of a date or a time.
for (const label of ["Titre", "Date de début", "Heure de début"])
  test(`draws the line of « ${label} » in ink when it has the focus`, async ({
    page,
  }) => {
    await openForm(page)
    const other = await colorOf(line(page, "Lieu"))
    await page.getByLabel(label, { exact: true }).focus()
    await expect.poll(() => colorOf(line(page, label))).not.toBe(other)
    // The ink of the text that it holds.
    expect(await colorOf(line(page, label))).toBe(
      await page
        .getByLabel(label, { exact: true })
        .evaluate((input) => getComputedStyle(input).color),
    )
  })

test("draws a thicker line around a wrong date when it has the focus", async ({
  page,
}) => {
  await openForm(page)
  const end = page.getByLabel("Date de fin")
  await page.getByLabel("Titre").fill("Dentiste")
  await end.fill("2020-01-01")
  await page.getByRole("button", { name: "Enregistrer" }).click()
  await expect(end).toHaveAttribute("aria-invalid", "true")
  await page.getByLabel("Titre").focus()
  await expect(line(page, "Date de fin")).toHaveCSS("border-top-width", "1px")
  await end.focus()
  await expect(line(page, "Date de fin")).toHaveCSS("border-top-width", "2px")
})

for (const label of ["Date de début", "Heure de début"])
  test(`shows where the keyboard is on the icon of « ${label} »`, async ({
    page,
    browserName,
  }) => {
    test.skip(browserName !== "chromium", "The icon of the theme")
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
          if ([0, 1, 2].some((c) => Math.abs(a![i + c]! - b![i + c]!) > 40))
            points++
        return points
      },
      [before, await icon()].map((picture) => picture.toString("base64")),
    )
    expect(changed).toBeGreaterThan(80)
  })

test("draws a thicker line around the field with the focus in high contrast", async ({
  page,
  browserName,
}) => {
  test.skip(browserName === "webkit", "Safari has no such mode")
  await page.emulateMedia({ forcedColors: "active" })
  await openForm(page)
  await page.getByLabel("Lieu", { exact: true }).focus()
  await expect(line(page, "Lieu")).toHaveCSS("border-top-width", "2px")
  await expect(line(page, "Titre")).toHaveCSS("border-top-width", "1px")
})
