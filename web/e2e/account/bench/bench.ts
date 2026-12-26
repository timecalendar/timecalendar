import {
  expect as baseExpect,
  test as base,
  type BrowserContext,
  type Page,
} from "@playwright/test"
import { admin, PASSWORD } from "../../../../server/keycloak/tokens.mjs"
import { PERSON_COOKIE } from "../../../src/lib/session/signedIn"
import { type Phone, startPhone } from "./phone"
import { type Site, startSite } from "./website"

export const HOUR = 3_600_000
export const DAY = 24 * HOUR
export const SESSION_COOKIE = "__Host-tc_session"
export { PERSON_COOKIE }
export const expect = baseExpect

export interface Student {
  email: string
  person: string
}

interface Fixtures {
  /** Nobody knows this student yet, except the login server. */
  student: Student
  /** The student's phone, whose account is started and empty. */
  phone: Phone
  /** A page of another browser, which shares nothing with `page`. */
  laptop: Page
}

export const test = base.extend<Fixtures & { asItWas: void }, { site: Site }>({
  site: [
    // eslint-disable-next-line no-empty-pattern -- Playwright reads the pattern
    async ({}, provide, { parallelIndex }) => {
      const site = await startSite(parallelIndex)
      await provide(site)
      await site.stop()
    },
    { scope: "worker", timeout: 120_000 },
  ],
  baseURL: ({ site }, provide) => provide(site.origin),
  student: async ({ site }, provide) => provide(await site.newStudent()),
  phone: async ({ site, student }, provide) => {
    const phone = await startPhone(site, student.email)
    await phone.join()
    await provide(phone)
  },
  laptop: async ({ browser }, provide) => {
    const context = await browser.newContext()
    await provide(await context.newPage())
    await context.close()
  },
  /** Whatever a test did to the servers, the next one finds them as new. */
  asItWas: [
    async ({ site }, provide, testInfo) => {
      const { server } = site
      const from = {
        server: server.output().length,
        website: site.output().length,
        passed: server.way.passed().length,
      }
      await provide()
      const website = site.output().slice(from.website)
      // The page shows the address to the student, and nothing else holds it.
      expect(website).not.toMatch(/@example\.test/)
      if (testInfo.status !== testInfo.expectedStatus) {
        const passed = server.way
          .passed()
          .slice(from.passed)
          .map(({ method, path, status }) => `${method} ${path} ${status}`)
        const logs = {
          "website.log": website,
          "server.log": server.output().slice(from.server),
          "requests.log": passed.join("\n"),
        }
        for (const [name, body] of Object.entries(logs))
          await testInfo.attach(name, { body, contentType: "text/plain" })
      }
      site.redis.open()
      server.way.open()
      await site.setClock(0)
      await site.setLoginServerAway(false)
      await server.resume()
    },
    { auto: true },
  ],
})

export const signInLink = (page: Page) =>
  page.getByRole("link", { name: "Se connecter et supprimer" })
export const deleteButton = (page: Page) =>
  page.getByRole("button", { name: "Supprimer mon compte" })
export const signOutButton = (page: Page) =>
  page.getByRole("button", { name: "Se déconnecter" })

export const fillPassword = async (page: Page, email: string) => {
  await page.locator("input[name=username]").fill(email)
  await page.locator("input[name=password]").fill(PASSWORD)
  await page.locator("input[name=password]").press("Enter")
}

/** Signs in on the page that deletes an account. */
export const signIn = async (page: Page, email: string) => {
  await page.goto("/account-deletion")
  await signInLink(page).click()
  await fillPassword(page, email)
  await expect(signOutButton(page)).toBeVisible()
}

/** The login server ends each session of this student. */
export const signOutEverywhere = async ({ realm }: Site, email: string) => {
  const [user] = await admin<{ id: string }[]>(
    "GET",
    `/${realm}/users?email=${encodeURIComponent(email)}`,
  )
  await admin("POST", `/${realm}/users/${user?.id}/logout`)
}

export const deleteWithoutApple = async (page: Page) => {
  await deleteButton(page).click()
  const dialog = page.getByRole("dialog")
  await dialog.getByRole("button", { name: "Supprimer mon compte" }).click()
  const skipApple = dialog.getByRole("button", {
    name: "Supprimer sans cette étape",
  })
  await expect(skipApple).toBeVisible()
  // The page ignores a second press that comes too fast.
  await page.waitForTimeout(600)
  await skipApple.click()
}

export const cookieOf = async (context: BrowserContext, wanted: string) =>
  (await context.cookies()).find(({ name }) => name === wanted)
/** Those of our server. The login server has its own. */
export const ownCookies = async (context: BrowserContext) =>
  (await context.cookies()).filter(({ name }) => name.startsWith("__Host-tc_"))
/** The readable cookie is gone, and the other one opens nothing any more. */
export const expectSessionEnded = async (
  context: BrowserContext,
  { origin }: Site,
) => {
  expect(await cookieOf(context, PERSON_COOKIE)).toBeUndefined()
  const page = await context.newPage()
  await page.goto(`${origin}/account-deletion`)
  await expect(signInLink(page)).toBeVisible()
  await page.close()
}
export const expectNoCookies = async (context: BrowserContext) =>
  expect(await ownCookies(context)).toEqual([])
