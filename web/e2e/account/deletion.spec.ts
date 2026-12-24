import { admin } from "../../../server/keycloak/tokens.mjs"
import {
  cookieOf,
  deleteButton,
  deleteWithoutApple,
  expect,
  expectNoCookies,
  HOUR,
  SESSION_COOKIE,
  signIn,
  signInLink,
  signOutButton,
  test,
} from "./bench/bench"
import { newTask, schoolClass } from "./bench/content"

// Deleting the account when something else happens at the same time: a pause,
// another device, a login server that is away, a session that ended.

const PHYSICS = schoolClass("Physique TD", "2027-01-12T09:00:00Z")

/** The phone holds something before each test. */
test.beforeEach(({ phone }) =>
  phone.edit(newTask("Finir l’exercice 4", { class: PHYSICS })),
)

test("deletes the account during a pause of everything", async ({
  page,
  context,
  site,
  student,
  phone,
}) => {
  const account = await phone.idOfAccount()
  expect(await site.server.recordsOf(account)).toHaveLength(1)
  await site.server.pause("account-sync")
  await site.server.pause("account-creation")
  await signIn(page, student.email)
  await deleteWithoutApple(page)
  await expect(page.getByText("Compte supprimé.")).toBeVisible()
  await expectNoCookies(context)
  expect(await site.server.recordsOf(account)).toEqual([])

  // The phone hears it after the pause, and keeps what it holds.
  await site.server.resume()
  const { records } = await phone.read()
  expect(phone.client.getState()).toMatchObject({ status: "accountDeleted" })
  expect(records).toHaveLength(1)
})

test("says that another device deleted the account", async ({
  page,
  context,
  student,
  phone,
}) => {
  await signIn(page, student.email)
  await expect(deleteButton(page)).toBeVisible()
  await phone.deleteAccount()

  // The page is from before: what the student asks for is already done.
  await deleteWithoutApple(page)
  await expect(page.getByText("Compte supprimé.")).toBeVisible()
  await expectNoCookies(context)
})

test("keeps the session while the login server is away", async ({
  page,
  context,
  site,
  student,
}) => {
  await site.setClock(-HOUR)
  await signIn(page, student.email)
  const session = await cookieOf(context, SESSION_COOKIE)
  // The token has expired, and nobody can renew it.
  await site.setClock(0)
  await site.setLoginServerAway(true)
  await page.reload()
  await expect(
    page.getByText("La connexion est indisponible pour le moment"),
  ).toBeVisible()
  expect(await cookieOf(context, SESSION_COOKIE)).toEqual(session)

  await site.setLoginServerAway(false)
  await page.reload()
  await expect(signOutButton(page)).toBeVisible()
  await expect(deleteButton(page)).toBeVisible()
})

test("deletes nothing after the login server ended the session", async ({
  page,
  context,
  site,
  student,
  phone,
}) => {
  await site.setClock(-HOUR)
  await signIn(page, student.email)
  const [user] = await admin<{ id: string }[]>(
    "GET",
    `/${site.realm}/users?email=${encodeURIComponent(student.email)}`,
  )
  await admin("POST", `/${site.realm}/users/${user?.id}/logout`)
  await site.setClock(0)
  await deleteWithoutApple(page)
  await expect(
    page.getByText("Votre session est terminée, ou une autre personne"),
  ).toBeVisible()
  expect(await phone.idOfAccount()).not.toBeNull()

  await page.reload()
  await expect(signInLink(page)).toBeVisible()
  await expectNoCookies(context)
})

test("too many requests: nothing is deleted, and the page works again later", async ({
  page,
  site,
  student,
  phone,
}) => {
  await signIn(page, student.email)
  const answers = await Promise.all(
    Array.from({ length: 61 }, () => phone.readAccount()),
  )
  expect(answers).toContainEqual(
    expect.objectContaining({ code: "TOO_MANY_REQUESTS" }),
  )
  await page.reload()
  await expect(
    page.getByText("Votre compte ne peut pas être affiché pour le moment"),
  ).toBeVisible()
  await expect(deleteButton(page)).toBeHidden()

  await site.server.forgetRequests()
  await page.reload()
  await deleteWithoutApple(page)
  await expect(page.getByText("Compte supprimé.")).toBeVisible()
})
