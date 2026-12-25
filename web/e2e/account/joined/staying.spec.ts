import type { Browser, BrowserContext, Page } from "@playwright/test"
import { expect, expectSessionEnded, HOUR, test } from "../bench/bench"
import { createEvent, tile, today } from "../bench/calendar"
import { newEvent } from "../bench/content"
import {
  expectNothingStored,
  joinEmpty,
  loadAgain,
  readStored,
  SIGNED_OUT,
  signOutHere,
  TEMPORARY,
} from "../bench/joined"

// How long a browser keeps the account: the box "Rester connecté" and the end of
// the session.

const EVENT = newEvent("Révisions", `${today()}T10:00:00.000Z`)

test.beforeEach(({ phone }) => phone.edit(EVENT))

/**
 * The browser is closed and opened again. The cookies without a date are there
 * only when it brings back its tabs.
 */
const restart = async (
  browser: Browser,
  context: BrowserContext,
  { bringsBackTabs }: { bringsBackTabs: boolean },
): Promise<Page> => {
  const state = await context.storageState({ indexedDB: true })
  await context.close()
  const cookies = state.cookies.filter(
    ({ expires }) => bringsBackTabs || expires !== -1,
  )
  const next = await browser.newContext({ storageState: { ...state, cookies } })
  const page = await next.newPage()
  await page.goto("/app")
  return page
}

test("box ticked: the account is there after a restart, with what was not sent", async ({
  page,
  context,
  browser,
  site,
  student,
  phone,
}) => {
  await joinEmpty(page, student.email, { stays: true })
  site.server.way.close()
  await createEvent(page, "Dentiste")
  const next = await restart(browser, context, { bringsBackTabs: false })
  await expect(tile(next, "Révisions")).toBeVisible()
  await expect(tile(next, "Dentiste")).toBeVisible()
  await expect(
    next.getByText("Enregistré dans ce navigateur, pas encore envoyé."),
  ).toBeVisible()

  site.server.way.open()
  await next.reload()
  await expect
    .poll(async () => (await phone.read()).of("personalEvent").length)
    .toBe(2)
  await next.context().close()
})

test("box unticked: the browser keeps nothing, and its own calendar is as before", async ({
  page,
  context,
  browser,
  student,
}) => {
  await page.goto("/app")
  await createEvent(page, "Dentiste")
  const before = await readStored(page)
  await joinEmpty(page, student.email)
  await expect(page.getByText(TEMPORARY)).toBeVisible()
  await expect(tile(page, "Révisions")).toBeVisible()
  await expect(tile(page, "Dentiste")).toBeHidden()
  await createEvent(page, "Coiffeur")
  await expectNothingStored(page, ["Révisions", "Coiffeur", student.email])

  const next = await restart(browser, context, { bringsBackTabs: false })
  await expect(tile(next, "Dentiste")).toBeVisible()
  await expect(tile(next, "Révisions")).toBeHidden()
  expect(await readStored(next)).toBe(before)
  await next.context().close()
})

test("box unticked: tabs brought back show the account until its 12 hours are over", async ({
  page,
  context,
  browser,
  site,
  student,
}) => {
  await joinEmpty(page, student.email)
  const next = await restart(browser, context, { bringsBackTabs: true })
  await expect(tile(next, "Révisions")).toBeVisible()
  await expect(next.getByText(TEMPORARY)).toBeVisible()

  await site.setClock(12 * HOUR)
  const later = await restart(browser, next.context(), { bringsBackTabs: true })
  await expect(later.getByRole("heading", { name: SIGNED_OUT })).toBeVisible()
  await expect(later.getByText("Révisions")).toHaveCount(0)
  await expectSessionEnded(later.context(), site)
  await expectNothingStored(later, ["Révisions", student.email])
  await later.context().close()
})

for (const isOffline of [false, true])
  test(`box unticked: a page left open is empty after 12 hours${isOffline ? ", also offline" : ""}`, async ({
    page,
    context,
    student,
  }) => {
    await joinEmpty(page, student.email)
    await page.clock.install()
    await page.reload()
    await expect(tile(page, "Révisions")).toBeVisible()
    await context.setOffline(isOffline)
    await page.clock.fastForward(11.9 * HOUR)
    await expect(tile(page, "Révisions")).toBeVisible()
    await page.clock.fastForward(0.2 * HOUR)
    await expect(page.getByRole("heading", { name: SIGNED_OUT })).toBeVisible()
    await expect(page.getByText(/une session dure 12 heures/)).toBeVisible()
    await expect(page.getByText("Révisions")).toHaveCount(0)
    await expectNothingStored(page, ["Révisions", student.email])
  })

for (const stays of [true, false])
  test(`box ${stays ? "ticked" : "unticked"}: the back button shows nothing after a sign-out in another tab`, async ({
    page,
    context,
    student,
  }) => {
    await joinEmpty(page, student.email, { stays })
    await expect(tile(page, "Révisions")).toBeVisible()
    const other = await context.newPage()
    await other.goto("/app")
    await expect(tile(other, "Révisions")).toBeVisible()
    await page.goto("/privacy-policy")
    await signOutHere(other)
    await page.goBack()
    await expect(page.getByRole("button").first()).toBeVisible()
    await expect(page.getByText("Révisions")).toHaveCount(0)
    await expectNothingStored(page, ["Révisions", student.email])
  })

for (const stays of [true, false])
  test(`box ${stays ? "ticked" : "unticked"}: a sign-out empties each tab, and the browser`, async ({
    page,
    context,
    site,
    student,
    phone,
  }) => {
    await joinEmpty(page, student.email, { stays })
    const other = await context.newPage()
    await other.goto("/app")
    await expect(tile(other, "Révisions")).toBeVisible()
    await signOutHere(page)
    for (const tab of [page, other]) {
      await expect(tab.getByRole("heading", { name: SIGNED_OUT })).toBeVisible()
      await expect(tab.getByText("Révisions")).toHaveCount(0)
    }
    await expectSessionEnded(context, site)
    await expectNothingStored(page, ["Révisions", student.email])
    await loadAgain(other)
    await expect(tile(other, "Révisions")).toBeHidden()
    // The account and the other devices keep everything.
    expect(await site.server.recordsOf(await phone.idOfAccount())).toHaveLength(
      1,
    )
  })
