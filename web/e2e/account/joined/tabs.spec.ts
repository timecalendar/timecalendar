import type { Page } from "@playwright/test"
import { expect, fillPassword, ownCookies, test } from "../bench/bench"
import { createEvent, tile, today } from "../bench/calendar"
import { newEvent } from "../bench/content"
import {
  accountSheet,
  changesSent,
  expectNothingStored,
  hasChanges,
  joinEmpty,
  loadAgain,
  openAccountSheet,
  signOutHere,
} from "../bench/joined"
import { eventsOf, startPhone } from "../bench/phone"

// Several tabs of one browser, and two students who use it one after the other.

for (const [what, incident] of [
  ["before our server heard of it", "requestLost"],
  ["after our server did the work", "answerLost"],
  ["while the request was on its way", "held"],
] as const)
  test(`a tab closed ${what}: the edit is counted once`, async ({
    page,
    context,
    site,
    student,
    phone,
  }) => {
    await joinEmpty(page, student.email, { stays: true })
    const other = await context.newPage()
    await other.goto("/app")
    await expect(other.getByRole("button", { name: "Menu" })).toBeVisible()

    const from = site.server.way.passed("POST /v1/sync").length
    const first = site.server.way.next("POST /v1/sync", incident, hasChanges)
    await createEvent(page, "Dentiste")
    await first.arrival
    await page.close()
    await other.reload()
    await expect(tile(other, "Dentiste")).toBeVisible()
    await expect.poll(() => changesSent(site, from).length).toBeGreaterThan(1)
    // The first request arrives after the second one.
    first.release()

    await expect.poll(() => eventsOf(phone)).toEqual(["Dentiste"])
    const ids = changesSent(site, from).map(({ id }) => id)
    expect(new Set(ids).size).toBe(1)
    expect(await site.server.recordsOf(await phone.idOfAccount())).toHaveLength(
      1,
    )
  })

test("a tab that keeps nothing asks before it closes with an unsent edit", async ({
  page,
  site,
  student,
  phone,
}) => {
  expect(phone.person).toBe(student.person)
  await joinEmpty(page, student.email)
  site.server.way.close()
  await createEvent(page, "Dentiste")
  await expect(
    page.getByText("Pas encore envoyé. Gardez cette page ouverte."),
  ).toBeVisible()
  const asked = page.waitForEvent("dialog")
  await page.close({ runBeforeUnload: true })
  const dialog = await asked
  expect(dialog.type()).toBe("beforeunload")
  await dialog.dismiss()

  site.server.way.open()
  await page.evaluate(() => window.dispatchEvent(new Event("online")))
  await expect.poll(() => eventsOf(phone)).toEqual(["Dentiste"])
})

/** Stops all the work of a tab, as a browser does. Only Chromium has a way. */
const fallAsleep = async (page: Page, isChromium: boolean) => {
  if (!isChromium) return () => page.bringToFront()
  const session = await page.context().newCDPSession(page)
  await session.send("Page.setWebLifecycleState", { state: "frozen" })
  return async () => {
    await session.send("Page.setWebLifecycleState", { state: "active" })
    await page.bringToFront()
  }
}

test("a tab asleep with an unsent edit wakes for nobody once another student is signed in", async ({
  page,
  context,
  site,
  student,
  phone,
  browserName,
}) => {
  await phone.edit(newEvent("Révisions", `${today()}T10:00:00.000Z`))
  await joinEmpty(page, student.email)
  await expect(tile(page, "Révisions")).toBeVisible()
  const isDraft = (body: string) => body.includes("Brouillon")
  site.server.way.close(isDraft)
  await createEvent(page, "Brouillon")
  const wake = await fallAsleep(page, browserName === "chromium")

  const second = await site.newStudent()
  const phoneOfSecond = await startPhone(site, second.email)
  await phoneOfSecond.join()
  await phoneOfSecond.edit(newEvent("Entraînement", `${today()}T12:00:00.000Z`))
  const tab = await context.newPage()
  await tab.goto("/app")
  await signOutHere(tab)
  await loadAgain(tab)
  await joinEmpty(tab, second.email)
  await expect(tile(tab, "Entraînement")).toBeVisible()

  site.server.way.open()
  const from = site.server.way.passed().length
  await wake()
  await expect(
    page.getByRole("heading", {
      name: /^(Un autre compte est connecté|Vous êtes déconnecté\.)$/,
    }),
  ).toBeVisible()
  await expect(
    page.getByText(/^1 modification faite dans cet onglet/),
  ).toBeVisible()
  for (const title of ["Révisions", "Brouillon", "Entraînement"])
    await expect(page.getByText(title)).toHaveCount(0)
  // The second student goes on, and nothing of the first one comes.
  await createEvent(tab, "Piscine")
  await expect
    .poll(() => eventsOf(phoneOfSecond))
    .toEqual(["Entraînement", "Piscine"])
  await expect(tile(tab, "Révisions")).toBeHidden()
  await expect(tile(tab, "Brouillon")).toBeHidden()
  expect(await eventsOf(phone)).toEqual(["Révisions"])
  const sent = site.server.way.passed().slice(from)
  expect(sent.filter(({ body }) => isDraft(body))).toEqual([])
})

for (const choice of ["Annuler", "Retirer quand même"] as const)
  test(`a kept account and another student: [${choice}]`, async ({
    page,
    context,
    site,
    student,
    phone,
  }) => {
    await phone.edit(newEvent("Révisions", `${today()}T10:00:00.000Z`))
    await joinEmpty(page, student.email, { stays: true })
    await expect(tile(page, "Révisions")).toBeVisible()
    // The session is over, and an edit waits.
    for (const { name } of await ownCookies(context))
      await context.clearCookies({ name })
    await page.reload()
    await createEvent(page, "Brouillon")

    const second = await site.newStudent()
    await openAccountSheet(page)
    await accountSheet(page)
      .getByRole("link", { name: "Se reconnecter" })
      .click()
    await fillPassword(page, second.email)
    await expect(
      page.getByRole("heading", {
        name: "Ce navigateur garde déjà un autre compte",
      }),
    ).toBeVisible()
    await expect(
      page.getByText(/^1 modification n’est pas dans l’autre compte/),
    ).toBeVisible()
    for (const text of ["Révisions", "Brouillon", student.email])
      await expect(page.getByText(text)).toHaveCount(0)

    await page.getByRole("button", { name: choice, exact: true }).click()
    if (choice === "Annuler") {
      await expect(tile(page, "Brouillon")).toBeVisible()
      await openAccountSheet(page)
      await accountSheet(page)
        .getByRole("link", { name: "Se reconnecter" })
        .click()
      await fillPassword(page, student.email)
      await expect
        .poll(() => eventsOf(phone))
        .toEqual(["Brouillon", "Révisions"])
      return
    }
    await expect(
      page.getByRole("dialog", { name: "Ce compte est vide" }),
    ).toBeVisible()
    await expectNothingStored(page, ["Révisions", "Brouillon", student.email])
    expect(await eventsOf(phone)).toEqual(["Révisions"])
  })
