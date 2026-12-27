import {
  cookieOf,
  expect,
  fillPassword,
  HOUR,
  PERSON_COOKIE,
  test,
} from "../bench/bench"
import {
  addTask,
  createEvent,
  importCalendar,
  MATHS,
  renameSubject,
  tile,
  today,
} from "../bench/calendar"
import { newEvent, newTask, schoolClass, styleSubject } from "../bench/content"
import {
  accountSheet,
  answer,
  changesSent,
  finishJoining,
  hasChanges,
  joinAndAdd,
  JOINED,
  JOINED_NOTHING,
  joinEmpty,
  loadAgain,
  openAccountSheet,
  question,
  readStored,
  sheetOf,
  signInHere,
  SIGNED_OUT,
  signOutHere,
} from "../bench/joined"

// The first sign-in in a browser: what it holds and what the account holds. The
// numbers are the cases of docs/projects/cloud-sync/edge-cases.md.

const EVENT = newEvent("Révisions", `${today()}T10:00:00.000Z`)
const EXERCISE = newTask("Finir l’exercice 4", {
  class: schoolClass(MATHS, `${today()}T08:00:00Z`),
})

test("2: an empty browser shows the account, and never empties it", async ({
  page,
  site,
  student,
  phone,
}) => {
  await phone.edit(EVENT)
  const account = await phone.idOfAccount()
  const before = await site.server.recordsOf(account)
  await joinEmpty(page, student.email, { stays: true })
  await expect(tile(page, "Révisions")).toBeVisible()
  expect(await site.server.recordsOf(account)).toEqual(before)
})

test("Back after a sign-in, then a second one: the calendar says who is signed in", async ({
  page,
  site,
  student,
  phone,
}) => {
  expect(phone.person).toBe(student.person)
  await joinEmpty(page, student.email, { stays: true })
  await page.goBack()
  // Another student types a password: the first one is still signed in here.
  const other = await site.newStudent()
  await fillPassword(page, other.email)
  await expect(accountSheet(page)).toContainText(student.email)
  await expect(accountSheet(page)).toContainText(JOINED_NOTHING)
  await expect(accountSheet(page)).not.toContainText("n’a pas abouti")
  await expect(page).toHaveURL(/\/app$/)
  await finishJoining(page)
  await expect(page.getByRole("main")).toBeFocused()
})

test("another sign-in after an empty account: signs out first, asks how, once", async ({
  page,
  context,
  site,
  student,
}) => {
  await page.goto("/app")
  await signInHere(page, student.email)
  await expect(sheetOf(page, "Ce compte est vide")).toBeVisible()
  await page
    .getByRole("button", { name: "Essayer une autre connexion" })
    .click()
  const byEmail = accountSheet(page).getByRole("link", {
    name: /une adresse e-mail/,
  })
  await expect(byEmail).toBeVisible()
  expect(await cookieOf(context, PERSON_COOKIE)).toBeUndefined()
  await expect(page).toHaveURL(/\/app$/)
  await page.reload()
  await expect(page.getByRole("button", { name: "Menu" })).toBeVisible()
  await expect(page.getByRole("dialog")).toHaveCount(0)

  const other = await site.newStudent()
  await signInHere(page, other.email)
  const sheet = sheetOf(page, "Ce compte est vide")
  await expect(sheet).toContainText(other.email)
  await sheet.getByRole("button", { name: "Utiliser ce compte" }).click()
  await finishJoining(page)
})

test("a login page left open for an hour ends on the calendar", async ({
  page,
  site,
  student,
}) => {
  await page.goto("/app")
  await openAccountSheet(page)
  await accountSheet(page)
    .getByRole("link", { name: /une adresse e-mail/ })
    .click()
  await expect(page.locator("input[name=password]")).toBeVisible()
  await site.setClock(HOUR + 1000)
  await fillPassword(page, student.email)
  await expect(accountSheet(page)).toContainText("La connexion n’a pas abouti.")
  await expect(page).toHaveURL(/\/app$/)
})

test("1: a new account gets what the browser holds, while nobody touches the page", async ({
  page,
  laptop,
  site,
  student,
}) => {
  await importCalendar(page, site.server.feed("joining").url)
  await createEvent(page, "Révisions")
  await addTask(page, MATHS, "Finir l’exercice 4")
  await signInHere(page, student.email, { stays: true })
  // 4: the names and the numbers say whose data it is.
  await expect(question(page)).toContainText("Mon emploi du temps")
  await expect(question(page)).toContainText("1 événement personnel, 1 tâche")
  await expect(question(page)).toContainText("Vous partagez cet appareil ?")
  await expect(question(page)).toContainText(student.email)
  await answer(page, "Ajouter")
  await expect(page.getByText(JOINED)).toBeVisible()

  // No edit and no return to the page: the last screen is still there.
  await joinEmpty(laptop, student.email)
  await expect(async () => {
    await laptop.reload()
    await expect(tile(laptop, "Révisions")).toBeVisible({ timeout: 3000 })
    await expect(tile(laptop, MATHS)).toBeVisible({ timeout: 3000 })
  }).toPass()
  await expect(accountSheet(page)).toContainText(JOINED)
})

for (const [how, leave] of [
  ["closed", "close"],
  ["loaded again", "reload"],
] as const)
  test(`a page ${how} just after the answers sends at the next opening`, async ({
    page,
    context,
    site,
    student,
    phone,
  }) => {
    await page.goto("/app")
    await createEvent(page, "Dentiste")
    await signInHere(page, student.email, { stays: true })
    const first = site.server.way.next(
      "POST /v1/sync",
      "requestLost",
      hasChanges,
    )
    await answer(page, "Ajouter")
    await expect(page.getByText(JOINED)).toBeVisible()
    await first.arrival
    expect((await phone.read()).of("personalEvent")).toEqual([])

    if (leave === "close") await page.close()
    const next = leave === "close" ? await context.newPage() : page
    await next.goto("/app")
    await expect(tile(next, "Dentiste")).toBeVisible()
    await expect
      .poll(async () => (await phone.read()).of("personalEvent"))
      .toMatchObject([{ fields: { title: "Dentiste" } }])
  })

test("3, 5, 11, 12: two full sides make one, and the account keeps its values", async ({
  page,
  site,
  student,
  phone,
}) => {
  const { url } = site.server.feed("joining")
  await phone.edit(
    await phone.importCalendar(url, "L3 Info"),
    EVENT,
    EXERCISE,
    styleSubject(MATHS, { title: "Maths" }),
  )
  await importCalendar(page, url)
  await createEvent(page, "Révisions")
  await createEvent(page, "Dentiste")
  await addTask(page, "Dentiste", "Finir l’exercice 4")
  await renameSubject(page, MATHS, { to: "Analyse", color: "Vert" })
  await signInHere(page, student.email, { stays: true })
  await expect(question(page)).toContainText("Dans votre compte : L3 Info")
  await expect(question(page)).toContainText("1 événement personnel, 1 tâche")
  await answer(page, "Ajouter")
  // The names of the calendar and of the subject, and the colour of the event.
  await expect(page.getByText(/^3 éléments étaient différents\./)).toBeVisible()
  await page.getByRole("button", { name: "Comparer" }).click()
  const compared = page.getByRole("dialog", { name: "Comparer" })
  await expect(compared).toContainText("Analyse")
  await compared.getByRole("button", { name: "Fermer" }).click()
  await finishJoining(page)
  await expect(tile(page, "Maths")).toBeVisible()

  await expect.poll(async () => (await phone.read()).of("task").length).toBe(2)
  const { of } = await phone.read()
  // The same link is one calendar, and the same event one event. Tasks are
  // never guessed.
  expect(of("calendar")).toHaveLength(1)
  expect(of("personalEvent")).toHaveLength(2)
  expect(of("subject")).toMatchObject([{ fields: { title: "Maths" } }])
})

test("6: the same group through two links stays two calendars", async ({
  page,
  site,
  student,
  phone,
}) => {
  const other = site.server.feed("joining-other").url
  await phone.edit(await phone.importCalendar(other, "L3 Info"))
  await importCalendar(page, site.server.feed("joining").url)
  await joinAndAdd(page, student.email)
  await expect
    .poll(async () => (await phone.read()).of("calendar").length)
    .toBe(2)
})

test("8: two browsers that join at the same moment make one account with one calendar", async ({
  page,
  laptop,
  site,
  student,
}) => {
  const { url } = site.server.feed("joining")
  const both = [page, laptop]
  await Promise.all(
    both.map(async (one, index) => {
      await importCalendar(one, url)
      await createEvent(one, `Rendez-vous ${index}`)
      await signInHere(one, student.email, { stays: true })
      await expect(question(one)).toBeVisible()
    }),
  )
  await Promise.all(both.map((one) => answer(one, "Ajouter")))
  await Promise.all(both.map(finishJoining))
  for (const one of both)
    await expect(async () => {
      await one.reload()
      for (const title of ["Rendez-vous 0", "Rendez-vous 1"])
        await expect(tile(one, title)).toBeVisible({ timeout: 3000 })
      await expect(
        one.getByRole("checkbox", { name: /^Afficher / }),
      ).toHaveCount(1)
    }).toPass()
})

test("9: a page closed in the middle of joining changed nothing, and starts again", async ({
  page,
  context,
  site,
  student,
  phone,
}) => {
  await phone.edit(EVENT)
  const account = await phone.idOfAccount()
  const before = await site.server.recordsOf(account)
  await page.goto("/app")
  await createEvent(page, "Dentiste")
  const download = site.server.way.next("POST /v1/sync", "held")
  await signInHere(page, student.email, { stays: true })
  await download.arrival
  await page.close()
  download.release()
  expect(await site.server.recordsOf(account)).toEqual(before)

  const next = await context.newPage()
  await next.goto("/app")
  await answer(next, "Ajouter")
  await finishJoining(next)
  await expect(tile(next, "Dentiste")).toBeVisible()
  await expect(tile(next, "Révisions")).toBeVisible()
})

test("10: what another tab adds during the sign-in goes with the rest", async ({
  page,
  context,
  student,
  phone,
}) => {
  await page.goto("/app")
  await createEvent(page, "Dentiste")
  const other = await context.newPage()
  await other.goto("/app")
  await openAccountSheet(page)
  await accountSheet(page)
    .getByRole("checkbox", { name: /^Rester/ })
    .check()
  await accountSheet(page)
    .getByRole("link", { name: /une adresse/ })
    .click()
  await createEvent(other, "Coiffeur")
  await fillPassword(page, student.email)
  await expect(question(page)).toContainText("2 événements personnels")
  await answer(page, "Ajouter")
  await finishJoining(page)
  await expect
    .poll(async () => (await phone.read()).of("personalEvent").length)
    .toBe(2)
})

test("[Annuler] changes nothing here, nor in the account", async ({
  page,
  context,
  site,
  student,
  phone,
}) => {
  await phone.edit(EVENT)
  const account = await phone.idOfAccount()
  const before = await site.server.recordsOf(account)
  const sent = changesSent(site).length
  await page.goto("/app")
  await createEvent(page, "Dentiste")
  await signInHere(page, student.email, { stays: true })
  await answer(page, "Annuler")
  await expect(page.getByRole("heading", { name: SIGNED_OUT })).toBeVisible()
  await loadAgain(page)
  await expect(tile(page, "Dentiste")).toBeVisible()
  await expect(tile(page, "Révisions")).toBeHidden()
  expect(changesSent(site)).toHaveLength(sent)
  expect(await site.server.recordsOf(account)).toEqual(before)
  expect(await context.cookies(site.origin)).toEqual([])
  expect(await readStored(page)).not.toContain("Révisions")

  // The calendar is the student's again: it takes edits.
  await createEvent(page, "Coiffeur")
  await page.reload()
  await expect(tile(page, "Coiffeur")).toBeVisible()
})

test("[Annuler] before an account exists starts none", async ({
  page,
  site,
  student,
}) => {
  const starts = site.server.way.passed("POST /v1/account").length
  await page.goto("/app")
  await createEvent(page, "Dentiste")
  await signInHere(page, student.email, { stays: true })
  await answer(page, "Annuler")
  await expect(page.getByRole("heading", { name: SIGNED_OUT })).toBeVisible()
  expect(site.server.way.passed("POST /v1/account")).toHaveLength(starts)
})

test("[Ne pas ajouter] shows the account alone, and a sign-out gives the rest back", async ({
  page,
  student,
  phone,
}) => {
  await phone.edit(EVENT)
  await page.goto("/app")
  await createEvent(page, "Dentiste")
  await signInHere(page, student.email, { stays: true })
  await answer(page, "Ne pas ajouter")
  await finishJoining(page)
  await expect(tile(page, "Révisions")).toBeVisible()
  await expect(tile(page, "Dentiste")).toBeHidden()
  await signOutHere(page)
  await loadAgain(page)
  await expect(tile(page, "Révisions")).toBeHidden()
  expect((await phone.read()).of("personalEvent")).toHaveLength(1)
})
