import type { Page } from "@playwright/test"
import {
  cookieOf,
  deleteWithoutApple,
  expect,
  expectSessionEnded,
  PERSON_COOKIE,
  signOutButton,
  test,
} from "../bench/bench"
import { createEvent, tile, today } from "../bench/calendar"
import { newEvent } from "../bench/content"
import {
  accountSheet,
  answer,
  DELETED,
  expectNothingStored,
  expectStored,
  finishJoining,
  joinAndAdd,
  joinEmpty,
  openAccountSheet,
  question,
  signInHere,
  SIGNED_OUT,
  signOutQuestion,
} from "../bench/joined"
import { eventsOf, startPhone } from "../bench/phone"

// The other ways out of an account: the public page that deletes it, and [Annuler]
// when the account is already in this browser.

const EVENT = newEvent("Révisions", `${today()}T10:00:00.000Z`)

const openCalendar = async (page: Page) => {
  await page.goto("/app")
  await expect(page.getByRole("button", { name: "Menu" })).toBeVisible()
}

/** Also under a sheet, which hides the rest of the page from the roles. */
const titled = (page: Page, title: string) =>
  page.getByText(title, { exact: true }).first()

test.describe("from the public page", () => {
  test.beforeEach(({ phone }) => phone.edit(EVENT))

  test("box ticked: a sign-out asks the question of the calendar, and leaves nothing", async ({
    page,
    context,
    site,
    student,
    phone,
  }) => {
    await joinEmpty(page, student.email, { stays: true })
    const other = await context.newPage()
    await openCalendar(other)
    await expect(tile(other, "Révisions")).toBeVisible()
    site.server.way.close()
    await createEvent(page, "Brouillon")

    await page.goto("/account-deletion")
    await signOutButton(page).click()
    await expect(signOutQuestion(page)).toContainText(
      "1 modification n’est pas dans votre compte.",
    )
    expect(await cookieOf(context, PERSON_COOKIE)).toBeDefined()
    // A try to send that fails between the question and the press makes the page
    // ask again: the student then presses a second time.
    const remove = signOutQuestion(page).getByRole("button", {
      name: "Retirer quand même",
    })
    await expect(async () => {
      if (await remove.isVisible()) await remove.click({ timeout: 1000 })
      await expect(page.getByRole("heading", { name: SIGNED_OUT })).toBeVisible(
        { timeout: 3000 },
      )
    }).toPass()
    await expect(other.getByText("Révisions")).toHaveCount(0)

    await openCalendar(page)
    const texts = ["Révisions", "Brouillon", student.email]
    for (const text of texts) await expect(page.getByText(text)).toHaveCount(0)
    await expectNothingStored(page, texts)
    await expectSessionEnded(context, site)
    site.server.way.open()
    expect(await eventsOf(phone)).toEqual(["Révisions"])
  })

  test("box unticked: a sign-out ends the session there, and empties the calendar", async ({
    page,
    context,
    site,
    student,
  }) => {
    await joinEmpty(page, student.email)
    const other = await context.newPage()
    await other.goto("/account-deletion")
    await signOutButton(other).click()
    await expect(other.getByText(SIGNED_OUT)).toBeVisible()

    // Tabs without a window never lose the focus, so none of them gets it back.
    await page.evaluate(() => window.dispatchEvent(new Event("focus")))
    await expect(page.getByRole("heading", { name: SIGNED_OUT })).toBeVisible()
    await expect(page.getByText("Révisions")).toHaveCount(0)
    await expectNothingStored(page, ["Révisions", student.email])
    await expectSessionEnded(context, site)
  })

  test("box ticked: a deletion leaves nothing, also when no later question is answered", async ({
    page,
    context,
    site,
    student,
    phone,
  }) => {
    const account = await phone.idOfAccount()
    await joinEmpty(page, student.email, { stays: true })
    const other = await context.newPage()
    await openCalendar(other)
    await expect(tile(other, "Révisions")).toBeVisible()

    await page.goto("/account-deletion")
    await deleteWithoutApple(page)
    await expect(page.getByText("Compte supprimé.")).toBeVisible()
    expect(await site.server.recordsOf(account)).toEqual([])
    site.server.way.close()
    await expect(other.getByText(DELETED)).toBeVisible()
    await expect(other.getByText("Révisions")).toHaveCount(0)
    await expectNothingStored(page, ["Révisions", student.email])

    await openCalendar(page)
    await expect(page.getByText("Révisions")).toHaveCount(0)
    await expectSessionEnded(context, site)
  })
})

test("[Annuler] after a restore of our server keeps the only copy", async ({
  page,
  context,
  site,
  student,
  phone,
}) => {
  await openCalendar(page)
  await createEvent(page, "Dentiste")
  await joinAndAdd(page, student.email)
  await expect.poll(() => eventsOf(phone)).toEqual(["Dentiste"])
  await site.server.restoreWithout(await phone.idOfAccount())
  await createEvent(page, "Révisions")

  const expectAllHere = async () => {
    await openAccountSheet(page)
    await expect(accountSheet(page)).toContainText(
      "Votre compte n’a plus vos données",
    )
    for (const title of ["Dentiste", "Révisions"]) {
      await expect(titled(page, title)).toBeVisible()
      await expectStored(page, title)
    }
    expect(await cookieOf(context, PERSON_COOKIE)).toBeDefined()
  }
  const startAgain = () =>
    accountSheet(page)
      .getByRole("button", { name: "Utiliser ce compte" })
      .click()

  await expectAllHere()
  await startAgain()
  await expect(question(page)).toContainText("Rien ne change.")
  await answer(page, "Annuler")
  await expect(question(page)).toHaveCount(0)
  await page.reload()
  await expectAllHere()

  // The student changes their mind, and the account gets all of it back.
  await startAgain()
  await answer(page, "Ajouter")
  await finishJoining(page)
  const newPhone = await startPhone(site, student.email)
  await newPhone.join()
  await expect.poll(() => eventsOf(newPhone)).toEqual(["Dentiste", "Révisions"])
})

test.describe("two tabs ask the same question", () => {
  const askTwice = async (page: Page, email: string) => {
    await openCalendar(page)
    await createEvent(page, "Dentiste")
    await signInHere(page, email, { stays: true })
    await expect(question(page)).toBeVisible()
    const other = await page.context().newPage()
    await other.goto("/app?signedIn=1")
    await expect(question(other)).toBeVisible()
    return other
  }

  for (const choice of ["Annuler", "Ajouter", "Ne pas ajouter"] as const)
    test(`[${choice}] in the second one, once the first one joined, changes nothing`, async ({
      page,
      context,
      student,
      phone,
    }) => {
      const other = await askTwice(page, student.email)
      await answer(page, "Ajouter")
      await finishJoining(page)
      await createEvent(page, "Piscine")

      await answer(other, choice)
      await expect(question(other)).toHaveCount(0)
      for (const tab of [page, other]) {
        await expect(titled(tab, "Dentiste")).toBeVisible()
        await expect(titled(tab, "Piscine")).toBeVisible()
        await expect(tab.getByText(SIGNED_OUT)).toHaveCount(0)
      }
      expect(await cookieOf(context, PERSON_COOKIE)).toBeDefined()
      await other.reload()
      await expect(tile(other, "Piscine")).toBeVisible()
      await expect.poll(() => eventsOf(phone)).toEqual(["Dentiste", "Piscine"])
    })

  test("[Annuler] while the other one still asks signs out, and both are as before", async ({
    page,
    context,
    site,
    student,
    phone,
  }) => {
    const other = await askTwice(page, student.email)
    await answer(other, "Annuler")
    await expect(question(other)).toHaveCount(0)
    await expect(question(page)).toHaveCount(0)
    await expectSessionEnded(context, site)
    for (const tab of [page, other]) {
      await openCalendar(tab)
      await expect(tile(tab, "Dentiste")).toBeVisible()
    }
    expect(await eventsOf(phone)).toEqual([])
  })
})
