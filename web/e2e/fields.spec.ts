import { expect, test, type Locator, type Page } from "@playwright/test"

// What only a real browser draws around a field that has the focus.

const openForm = async (page: Page) => {
  // Late in the evening a new event ends the next day, and the form shows it.
  await page.clock.setFixedTime(new Date("2026-10-15T08:00:00Z"))
  await page.goto("/app")
  await page.getByRole("button", { name: /Créer un événement/ }).click()
  const sheet = page.getByRole("dialog", { name: "Nouvel événement" })
  await expect(sheet).toBeVisible()
  // It slides in: until then, a field is not where it will be in a picture.
  await expect
    .poll(() =>
      sheet.evaluate((part: HTMLElement) => {
        const parts: HTMLElement[] = []
        for (let one: HTMLElement | null = part; one; one = one.parentElement)
          parts.push(one)
        return parts.every((one) => {
          const { transform, opacity } = getComputedStyle(one)
          return transform === "none" && opacity === "1"
        })
      }),
    )
    .toBe(true)
}

const line = (page: Page, label: string) =>
  page
    .getByLabel(label, { exact: true })
    .locator("xpath=following-sibling::fieldset | ../fieldset")
    .first()

const colorOf = (part: Locator) =>
  part.evaluate((element) => getComputedStyle(element).borderTopColor)

// WebKit does not tell React about the focus of a date or a time.
for (const label of ["Notes", "Date de début", "Heure de début"])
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

test("draws the line under the title in ink when it has the focus", async ({
  page,
}) => {
  await openForm(page)
  const title = page.getByLabel("Titre")
  // The line at rest, and the one that comes over it with the focus.
  const lines = () =>
    title.locator("..").evaluate((root) =>
      ["::before", "::after"].map((part) => {
        const style = getComputedStyle(root, part)
        return [
          style.borderBottomColor,
          style.borderBottomWidth,
          style.transform,
        ].join(" ")
      }),
    )
  const ink = await title.evaluate((input) => getComputedStyle(input).color)
  const shown = "matrix(1, 0, 0, 1, 0, 0)"
  await title.focus()
  await expect.poll(async () => (await lines())[1]).toBe(`${ink} 2px ${shown}`)
  await page.getByLabel("Lieu", { exact: true }).focus()
  await expect.poll(async () => (await lines())[1]).not.toContain(shown)
  expect((await lines())[0]).not.toContain(ink)
})

test("draws a thicker line around a wrong date when it has the focus", async ({
  page,
}) => {
  await openForm(page)
  const end = page.getByLabel("Date de fin")
  await page.getByLabel("Titre").fill("Dentiste")
  await page.getByRole("button", { name: "Finit un autre jour" }).click()
  await end.fill("2020-01-01")
  await page.getByRole("button", { name: "Enregistrer" }).click()
  await expect(end).toHaveAttribute("aria-invalid", "true")
  await page.getByLabel("Titre").focus()
  await expect(line(page, "Date de fin")).toHaveCSS("border-top-width", "1px")
  await end.focus()
  await expect(line(page, "Date de fin")).toHaveCSS("border-top-width", "2px")
})

/** What the browser cuts of the text of a field and of its icon, in pixels. */
const cutOf = (page: Page, label: string) =>
  page.getByLabel(label, { exact: true }).evaluate((input: HTMLElement) => {
    // The same field, as wide as the browser itself makes it.
    const whole = input.cloneNode() as HTMLInputElement
    whole.value = (input as HTMLInputElement).value
    whole.style.cssText = "position: absolute; width: auto; flex: none"
    input.after(whole)
    const cut = whole.offsetWidth - input.offsetWidth
    whole.remove()
    return Math.max(0, cut)
  })

// The clock of the browser has "PM" when its own language does, whatever the one
// of the page is: Firefox does here.
for (const width of [1440, 700, 390, 320])
  test(`cuts no hour in a window of ${width} px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 })
    await openForm(page)
    await page.getByLabel("Date de début").fill("2028-09-30")
    const cut = async (labels: string[]) => {
      const cuts = []
      for (const label of labels) cuts.push(await cutOf(page, label))
      return cuts
    }
    const times = ["Heure de début", "Heure de fin"]
    await page.getByLabel(times[0]!).fill("20:08")
    expect(await cut(times)).toEqual([0, 0])
    // Together, beside the date or under it.
    const [start, end] = await Promise.all(
      times.map((label) =>
        page.getByLabel(label, { exact: true }).boundingBox(),
      ),
    )
    if (width > 320) expect(start!.y).toBe(end!.y)
    await page.getByRole("button", { name: "Finit un autre jour" }).click()
    const all = [...times, "Date de début", "Date de fin"]
    expect(await cut(all)).toEqual([0, 0, 0, 0])
    // Nothing goes out of the sheet either.
    const sheet = page.getByRole("dialog")
    expect(await sheet.evaluate((it) => it.scrollWidth - it.clientWidth)).toBe(
      0,
    )
  })

/** The points that differ between two pictures of the same place, side to side. */
const changesOf = (page: Page, before: Buffer, after: Buffer) =>
  page.evaluate(
    async (pictures) => {
      const [a, b] = await Promise.all(
        pictures.map(async (picture) => {
          const image = await createImageBitmap(
            new Blob([Uint8Array.from(atob(picture), (c) => c.charCodeAt(0))]),
          )
          const canvas = new OffscreenCanvas(image.width, image.height)
          const context = canvas.getContext("2d")!
          context.drawImage(image, 0, 0)
          return context.getImageData(0, 0, image.width, image.height)
        }),
      )
      const columns = []
      for (let i = 0; i < a!.data.length; i += 4)
        if (
          [0, 1, 2].some(
            (c) => Math.abs(a!.data[i + c]! - b!.data[i + c]!) > 40,
          )
        )
          columns.push((i / 4) % a!.width)
      return {
        points: columns.length,
        left: Math.min(...columns),
        right: Math.max(...columns),
      }
    },
    [before, after].map((picture) => picture.toString("base64")),
  )

/**
 * Each part of a date or a time takes the focus, then its button, which is the only
 * one that takes it away from the field itself.
 */
async function tabToButton(page: Page, field: Locator) {
  while (await field.evaluate((input) => input.matches(":focus")))
    await page.keyboard.press("Tab")
}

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
    await tabToButton(page, field)
    expect(
      await field.evaluate((input) => input.matches(":focus-within")),
    ).toBe(true)
    // A ring of 2 px, more than the few points that a cut one leaves.
    expect(
      (await changesOf(page, before, await icon())).points,
    ).toBeGreaterThan(80)
  })

test("keeps the button of a date whole with a large text on a small phone", async ({
  page,
  browserName,
}) => {
  test.skip(browserName === "webkit", "Safari has no button in a date")
  await page.setViewportSize({ width: 320, height: 844 })
  await openForm(page)
  await page.addStyleTag({ content: "html { font-size: 200% }" })
  const field = page.getByLabel("Date de début")
  await field.fill("2028-08-28")
  await page.getByLabel("Titre").focus()
  const { x, y, width, height } = (await field.boundingBox())!
  // From the end of the year to the line of the field.
  const end = () =>
    page.screenshot({
      animations: "disabled",
      clip: { x: x + width - 60, y: y + 6, width: 57, height: height - 12 },
    })
  const before = await end()
  await field.focus()
  const changes = async () => changesOf(page, before, await end())
  // Each part of the date takes the focus, then the button.
  await tabToButton(page, field)
  await expect.poll(async () => (await changes()).points).toBeGreaterThan(80)
  const ring = await changes()
  // Its ring is whole: some ground of the field is left on each side.
  expect(ring.right - ring.left).toBeGreaterThan(20)
  expect(ring.left).toBeGreaterThan(0)
  expect(ring.right).toBeLessThan(57 - 2)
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
  await expect(line(page, "Notes")).toHaveCSS("border-top-width", "1px")
})
