import type { Page } from "@playwright/test"
import {
  expect,
  expectSessionEnded,
  fillPassword,
  HOUR,
  signOutEverywhere,
  test,
} from "../bench/bench"
import { createEvent, renameEvent, tile, today } from "../bench/calendar"
import { newEvent, newTask, schoolClass } from "../bench/content"
import {
  accountSheet,
  deleteHere,
  expectNothingStored,
  finishJoining,
  joinEmpty,
  openAccountSheet,
  SIGNED_OUT,
} from "../bench/joined"
import { eventsOf } from "../bench/phone"

// A pause, a session that ends, a login server that is away, too many requests,
// and the deletion of the account, from here or from elsewhere.

const EVENT = newEvent("Révisions", `${today()}T10:00:00.000Z`)
const PHYSICS = schoolClass("Physique TD", "2027-01-12T09:00:00Z")

test.beforeEach(({ phone }) => phone.edit(EVENT))

const DELETED = /^Ce compte a été supprimé\./
const BOTH = ["Dentiste", "Révisions"]

/** The page counts the time of a new try with this clock. */
const useFakeClock = async (page: Page) => {
  await page.clock.install()
  await page.reload()
  await expect(tile(page, "Révisions")).toBeVisible()
}
const expectState = async (page: Page, text: string) => {
  await openAccountSheet(page)
  await expect(accountSheet(page)).toContainText(text)
  await page.keyboard.press("Escape")
  await expect(accountSheet(page)).toHaveCount(0)
}

for (const stays of [true, false]) {
  const box = `box ${stays ? "ticked" : "unticked"}`

  test(`${box}: an edit made during a pause goes after it`, async ({
    page,
    site,
    student,
    phone,
  }) => {
    await joinEmpty(page, student.email, { stays })
    await useFakeClock(page)
    await site.server.pause("account-sync")
    await createEvent(page, "Dentiste")
    await page.clock.runFor(3000)
    await expectState(page, "La synchronisation n’a pas abouti.")
    await site.server.resume()
    await page.clock.fastForward(HOUR)
    await expect.poll(() => eventsOf(phone)).toEqual(BOTH)
  })

  for (const how of ["here", "from another device", "during a pause"] as const)
    test(`${box}: a deletion ${how} leaves nothing`, async ({
      page,
      context,
      site,
      student,
      phone,
    }) => {
      const account = await phone.idOfAccount()
      await joinEmpty(page, student.email, { stays })
      const other = await context.newPage()
      await other.goto("/app")
      await expect(tile(other, "Révisions")).toBeVisible()
      if (how === "from another device") {
        await phone.deleteAccount()
        await createEvent(page, "Dentiste")
        // Either tab can be the one that sends.
        const told = [page, other].map((tab) => tab.getByText(DELETED))
        await expect
          .poll(async () =>
            (await Promise.all(told.map((one) => one.count()))).includes(1),
          )
          .toBe(true)
      } else {
        if (how === "during a pause") {
          await site.server.pause("account-sync")
          await site.server.pause("account-creation")
        }
        await deleteHere(page)
        await expect(
          page.getByText(
            "Compte supprimé. Vos données ont été retirées de ce navigateur.",
          ),
        ).toBeVisible()
      }
      await expect(page.getByText("Révisions")).toHaveCount(0)
      await expect(other.getByText("Révisions")).toHaveCount(0)
      await expectNothingStored(page, ["Révisions", "Dentiste", student.email])
      await expectSessionEnded(context, site)
      expect(await site.server.recordsOf(account)).toEqual([])
    })
}

// The tab that hears it from our server says so, and the others only say that the
// student is signed out. The edit can then be counted in the wrong tab.
test.fixme("box ticked: each tab says that the account was deleted elsewhere", async ({
  page,
  context,
  student,
  phone,
}) => {
  await joinEmpty(page, student.email, { stays: true })
  const other = await context.newPage()
  await other.goto("/app")
  await expect(tile(other, "Révisions")).toBeVisible()
  await phone.deleteAccount()
  await createEvent(page, "Dentiste")
  for (const tab of [page, other])
    await expect(tab.getByText(DELETED)).toBeVisible()
  await expect(
    page.getByText(/^1 modification faite dans cet onglet/),
  ).toBeVisible()
})

test("box ticked: the session ended, the edits wait for the next sign-in", async ({
  page,
  site,
  student,
  phone,
}) => {
  await site.setClock(-HOUR)
  await joinEmpty(page, student.email, { stays: true })
  await signOutEverywhere(site, student.email)
  await site.setClock(0)
  await createEvent(page, "Dentiste")
  await expect(
    page.getByText("Enregistré dans ce navigateur, pas encore envoyé."),
  ).toBeVisible()
  await openAccountSheet(page)
  const sheet = accountSheet(page)
  await expect(sheet).toContainText("Synchronisation en pause depuis le")
  await sheet.getByRole("link", { name: "Se reconnecter" }).click()
  await fillPassword(page, student.email)
  await finishJoining(page)
  await expect(tile(page, "Dentiste")).toBeVisible()
  await expect.poll(() => eventsOf(phone)).toEqual(BOTH)
})

test("box unticked: the session ended, the page is empty and says what is lost", async ({
  page,
  site,
  student,
  phone,
}) => {
  await site.setClock(-HOUR)
  await joinEmpty(page, student.email)
  await signOutEverywhere(site, student.email)
  await site.setClock(0)
  await createEvent(page, "Dentiste")
  await expect(page.getByRole("heading", { name: SIGNED_OUT })).toBeVisible()
  await expect(
    page.getByText(/^1 modification faite dans cet onglet/),
  ).toBeVisible()
  await expect(page.getByText("Révisions")).toHaveCount(0)
  expect(await eventsOf(phone)).toEqual(["Révisions"])
})

test("the login server is away: the student stays signed in, and the edit goes later", async ({
  page,
  site,
  student,
  phone,
}) => {
  await site.setClock(-HOUR)
  await joinEmpty(page, student.email, { stays: true })
  await useFakeClock(page)
  // The token is over, and nobody can renew it.
  await site.setClock(0)
  await site.setLoginServerAway(true)
  await createEvent(page, "Dentiste")
  await page.clock.runFor(3000)
  await expectState(page, "La synchronisation n’a pas abouti.")
  await site.setLoginServerAway(false)
  await page.clock.fastForward(HOUR)
  await expect.poll(() => eventsOf(phone)).toEqual(BOTH)
})

test("too many requests: nothing is asked before the time that our server gave", async ({
  page,
  site,
  student,
  phone,
}) => {
  await joinEmpty(page, student.email, { stays: true })
  await useFakeClock(page)
  const { memory } = await phone.storage.read([])
  if (!memory) throw new Error("The phone has not joined")
  const { account, epoch, position, format } = memory
  const sentAt = new Date().toISOString()
  const empty = { account, epoch, position, format, sentAt, changes: [] }
  await Promise.all(Array.from({ length: 61 }, () => phone.send(empty)))
  const refused = () =>
    site.server.way
      .passed("POST /v1/sync")
      .filter(({ status }) => status === 429).length
  const before = refused()

  await createEvent(page, "Dentiste")
  await page.clock.runFor(3000)
  await expect.poll(refused).toBe(before + 1)
  const all = site.server.way.passed("POST /v1/sync").length
  await createEvent(page, "Coiffeur")
  await page.clock.runFor(10_000)
  expect(site.server.way.passed("POST /v1/sync")).toHaveLength(all)

  await site.server.forgetRequests()
  await page.clock.fastForward(2 * 60_000)
  await expect
    .poll(() => eventsOf(phone))
    .toEqual(["Coiffeur", "Dentiste", "Révisions"])
})

test("without network the edits wait, and go when it is back", async ({
  page,
  context,
  student,
  phone,
}) => {
  await joinEmpty(page, student.email, { stays: true })
  await context.setOffline(true)
  await createEvent(page, "Dentiste")
  await expectState(page, "Hors ligne.")
  await context.setOffline(false)
  await expect.poll(() => eventsOf(phone)).toEqual(BOTH)
})

test("an edit that meets a deletion is offered back", async ({
  page,
  context,
  student,
  phone,
}) => {
  await joinEmpty(page, student.email, { stays: true })
  await expect(tile(page, "Révisions")).toBeVisible()
  await context.setOffline(true)
  await renameEvent(page, "Révisions", "Révisions de physique")
  await phone.edit(
    { do: "delete", kind: "personalEvent", record: EVENT.record },
    newTask("Finir l’exercice 4", { class: PHYSICS }),
  )
  await context.setOffline(false)
  await expect(
    page.getByText(
      "« Révisions de physique » a été supprimé sur un autre appareil.",
    ),
  ).toBeVisible()
  await expect(tile(page, "Révisions de physique")).toBeHidden()
  await page.getByRole("button", { name: "Restaurer" }).click()
  await expect(tile(page, "Révisions de physique")).toBeVisible()
  await expect.poll(() => eventsOf(phone)).toEqual(["Révisions de physique"])
})
