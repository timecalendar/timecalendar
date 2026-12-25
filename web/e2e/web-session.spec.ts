import { createServer } from "node:http"
import type { AddressInfo } from "node:net"
import {
  expect,
  test as base,
  type BrowserContext,
  type Page,
  type Request,
} from "@playwright/test"
import { PERSON_COOKIE, findSignedIn } from "../src/lib/session/signedIn"
import { PASSWORD, newAddress } from "../../server/keycloak/tokens.mjs"
import { hasLoginServer, startSite, type Site } from "./session/site"

// Signing in on the built website, with the real local login server and Redis,
// in three browsers. The account routes are a stand-in (session/accountRoutes).

const HOUR = 3_600_000
const DAY = 24 * HOUR
const SESSION_COOKIE = "__Host-tc_session"

const test = base.extend<{ student: Student }, { site: Site }>({
  site: [
    // eslint-disable-next-line no-empty-pattern -- Playwright reads the pattern
    async ({}, provide) => {
      const site = await startSite()
      await provide(site)
      await site.stop()
    },
    { scope: "worker", timeout: 60_000 },
  ],
  student: async ({ site }, provide) => {
    const student = await site.newStudent()
    const account = site.accounts.open(student.person)
    await provide({ ...student, account })
    // The page shows the address to the student, and nothing else holds it.
    expect(site.output()).not.toMatch(/@example\.test/)
    // Whatever the test did, the next one starts from here.
    site.redis.open()
    site.accounts.offer(true)
    await site.setClock(0)
  },
  baseURL: ({ site }, provide) => provide(site.origin),
  ignoreHTTPSErrors: true,
})

interface Student {
  email: string
  person: string
  account: string
}

test.beforeAll(async () => {
  if (await hasLoginServer()) return
  if (process.env.CI) throw new Error("The local login server does not run")
  test.skip(true, "Start the local login server first: pnpm worker up")
})

const signInLink = (page: Page) =>
  page.getByRole("link", { name: "Se connecter et supprimer" })
const deleteButton = (page: Page) =>
  page.getByRole("button", { name: "Supprimer mon compte" })
const signOutButton = (page: Page) =>
  page.getByRole("button", { name: "Se déconnecter" })

const fillPassword = async (page: Page, email: string) => {
  await page.locator("input[name=username]").fill(email)
  await page.locator("input[name=password]").fill(PASSWORD)
  await page.locator("input[name=password]").press("Enter")
}

const signIn = async (page: Page, email: string) => {
  await page.goto("/account-deletion")
  await signInLink(page).click()
  await fillPassword(page, email)
  await expect(signOutButton(page)).toBeVisible()
}

/** A new student, who signs in with Apple and has an account. */
const signInWithApple = async (page: Page, site: Site) => {
  const email = newAddress()
  await page.goto("/account-deletion")
  await signInLink(page).click()
  await page.locator("a[href*='/broker/apple/']").click()
  await answerAsApple(page, email)
  await expect(
    page.getByText("vous n’avez pas de compte TimeCalendar"),
  ).toBeVisible()
  const token = [...site.accounts.tokens].at(-1) ?? ""
  const person = site.accounts.personOf(token)
  const account = site.accounts.open(person)
  await page.reload()
  return { email, person, account }
}

/** From the page to the step with Apple, not yet answered. */
const continueWithApple = async (page: Page) => {
  await deleteButton(page).click()
  const dialog = page.getByRole("dialog")
  await dialog.getByRole("button", { name: "Supprimer mon compte" }).click()
  await dialog.getByRole("link", { name: "Continuer avec Apple" }).click()
}

/** The answer of the stand-in for Apple, as this student. */
const answerAsApple = async (page: Page, email: string) => {
  const form = page.locator("form#other")
  await form.locator("input[name=email]").fill(email)
  await form.getByRole("button", { name: "Continue" }).click()
}

/** Nobody at the site, but still somebody at the login server. */
const leaveSignInHalfway = async (
  page: Page,
  answer: () => Promise<unknown>,
) => {
  await page.goto("/auth/sign-in?to=/account-deletion&lang=fr")
  await expect(page.locator("input[name=password]")).toBeVisible()
  await page.context().clearCookies({ name: "__Host-tc_signing_in" })
  await answer()
  await expect(
    page.getByText("La connexion n’a pas abouti. Réessayez."),
  ).toBeVisible()
  // Keycloak counts in whole seconds: it asks again from the next one.
  await page.waitForTimeout(1100)
}

const cookieOf = async (context: BrowserContext, wanted: string) =>
  (await context.cookies()).find(({ name }) => name === wanted)

/** Both cookies say the same and end together. Returns when, in seconds. */
const expectCookiesOf = async (context: BrowserContext, person: string) => {
  const session = await cookieOf(context, SESSION_COOKIE)
  const readable = await cookieOf(context, PERSON_COOKIE)
  const attributes = { secure: true, sameSite: "Lax", path: "/" }
  expect(session).toMatchObject({ ...attributes, httpOnly: true })
  expect(readable).toMatchObject({ ...attributes, httpOnly: false })
  const signedIn = findSignedIn(`${PERSON_COOKIE}=${readable?.value}`)
  const expires = session?.expires ?? 0
  expect(signedIn).toMatchObject({ person, isLong: expires !== -1 })
  // Whole seconds, in one answer.
  expect(Math.abs((readable?.expires ?? 0) - expires)).toBeLessThanOrEqual(1)
  return expires
}
/** Those of our server. The login server has its own. */
const ownCookies = async (context: BrowserContext) =>
  (await context.cookies()).filter(({ name }) => name.startsWith("__Host-tc_"))
const expectNoCookies = async (context: BrowserContext) =>
  expect(await ownCookies(context)).toEqual([])

const deleteWithoutApple = async (page: Page) => {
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

test("signs in, deletes the account after two questions, and is signed out", async ({
  page,
  context,
  site,
  student,
}) => {
  await signIn(page, student.email)
  await deleteWithoutApple(page)
  await expect(page.getByText("Compte supprimé.")).toBeVisible()
  expect(site.accounts.deletions).toContainEqual({
    person: student.person,
    account: student.account,
    confirmedBy: null,
  })
  expect(await cookieOf(context, PERSON_COOKIE)).toBeUndefined()
  await page.reload()
  await expect(signInLink(page)).toBeVisible()
  await expectNoCookies(context)
})

test("ends the session 12 hours after the sign-in", async ({
  page,
  context,
  site,
  student,
}) => {
  // The clock is behind at the sign-in: from there, 11 then 12 hours pass.
  await site.setClock(-11 * HOUR)
  await signIn(page, student.email)
  // A cookie without a date ends with the browser.
  expect(await expectCookiesOf(context, student.person)).toBe(-1)
  await site.setClock(0)
  await page.reload()
  await expect(signOutButton(page)).toBeVisible()
  // The token was renewed.
  expect(await expectCookiesOf(context, student.person)).toBe(-1)
  await site.setClock(HOUR)
  await page.reload()
  await expect(signInLink(page)).toBeVisible()
  await expectNoCookies(context)
})

test("lasts 30 days without use when the student stays signed in", async ({
  page,
  context,
  site,
  student,
}) => {
  const signInFor = async (offset: number) => {
    await site.setClock(offset)
    // No screen offers it yet (T44): the link it will use, from a page of ours.
    await page.goto("/")
    await page.evaluate(() => {
      location.href = "/auth/sign-in?to=/app&stay=1"
    })
    await fillPassword(page, student.email)
    await page.waitForURL("**/app")
    await site.setClock(0)
    await page.goto("/account-deletion")
  }
  await signInFor(-29 * DAY)
  await expect(signOutButton(page)).toBeVisible()
  expect(await expectCookiesOf(context, student.person)).toBeGreaterThan(
    Date.now() / 1000 + 30 * 24 * 3600,
  )
  await signOutButton(page).click()
  await expect(page.getByText("Vous êtes déconnecté.")).toBeVisible()

  await signInFor(-30 * DAY)
  await expect(signInLink(page)).toBeVisible()
  await expectNoCookies(context)
})

test("signs out here and at the login server", async ({
  page,
  context,
  student,
}) => {
  await signIn(page, student.email)
  const before = await ownCookies(context)
  await signOutButton(page).click()
  await expect(page.getByText("Vous êtes déconnecté.")).toBeVisible()
  expect(await cookieOf(context, PERSON_COOKIE)).toBeUndefined()
  await page.reload()
  await expectNoCookies(context)

  // The old cookies open nothing.
  await context.addCookies(before)
  await page.reload()
  await signInLink(page).click()
  // The login server asks who it is: nobody is signed in there any more.
  await expect(page.locator("input[name=password]")).toBeVisible()
})

test("the next request ends a session that a page left without network", async ({
  page,
  context,
  student,
}) => {
  await signIn(page, student.email)
  const before = await ownCookies(context)
  await page.evaluate((name) => {
    document.cookie = `${name}=; Path=/; Max-Age=0; Secure; SameSite=Lax`
  }, PERSON_COOKIE)
  expect(await cookieOf(context, SESSION_COOKIE)).toBeDefined()
  await page.goto("/")
  await expectNoCookies(context)
  await context.addCookies(before)
  await page.goto("/account-deletion")
  await expect(signInLink(page)).toBeVisible()
})

test("a tab that stayed open neither signs out nor deletes the next student", async ({
  page,
  context,
  site,
  student,
}) => {
  await signIn(page, student.email)
  const oldTab = await context.newPage()
  await oldTab.goto("/account-deletion")
  await expect(signOutButton(oldTab)).toBeVisible()
  await signOutButton(page).click()
  await expect(page.getByText("Vous êtes déconnecté.")).toBeVisible()
  const next = await site.newStudent()
  site.accounts.open(next.person)
  await signIn(page, next.email)

  const deletions = site.accounts.deletions.length
  await deleteWithoutApple(oldTab)
  await expect(
    oldTab.getByText("ou une autre personne s’est connectée"),
  ).toBeVisible()
  expect(site.accounts.deletions).toHaveLength(deletions)
  // Both tabs now show the next student, on the page and in the dialog.
  for (const tab of [page, oldTab]) {
    await tab.reload()
    await expect(
      tab.getByText(`Vous êtes connecté avec l’adresse ${next.email}.`),
    ).toBeVisible()
    await deleteButton(tab).click()
    await expect(
      tab.getByRole("dialog").getByText(`Compte : ${next.email}`),
    ).toBeVisible()
    await expect(tab.getByText(student.email)).toHaveCount(0)
  }
})

test("a cancelled sign-in returns to the page, without an error", async ({
  page,
  student,
}) => {
  await page.goto("/account-deletion/en")
  await page.getByRole("link", { name: "Sign in and delete" }).click()
  await expect(page.locator("input[name=password]")).toBeVisible()
  // What the login server answers when the student gives up.
  const state = new URL(page.url()).searchParams.get("state") ?? "state"
  await page.goto(`/auth/callback?error=access_denied&state=${state}`)
  await expect(page).toHaveURL(/\/account-deletion\/en$/)
  await expect(page.getByRole("alert")).toHaveCount(0)
  await expect(
    page.getByRole("link", { name: "Sign in and delete" }),
  ).toBeVisible()
  // The sign-in before was given up, and this one works.
  await signIn(page, student.email)
})

test("asks Apple, then waits for the student before deleting", async ({
  page,
  site,
}) => {
  const { email, person, account } = await signInWithApple(page, site)
  await continueWithApple(page)
  await answerAsApple(page, email)
  const dialog = page.getByRole("dialog")
  await expect(dialog.getByText(/Apple a confirmé/)).toBeVisible()
  expect(site.accounts.deletions).not.toContainEqual(
    expect.objectContaining({ person }),
  )
  await dialog.getByRole("button", { name: "Supprimer mon compte" }).click()
  await expect(page.getByText("Compte supprimé.")).toBeVisible()
  expect(site.accounts.deletions).toContainEqual({
    person,
    account,
    confirmedBy: person,
  })
})

for (const [when, isBobFirst] of [
  ["during the step with Apple", false],
  ["before an old tab asks Apple", true],
] as const)
  test(`never deletes for the next student, who signs in ${when}`, async ({
    page,
    context,
    site,
    student: bob,
  }) => {
    const alice = await signInWithApple(page, site)
    const deletions = site.accounts.deletions.length
    const bobSignsIn = async () => {
      const tab = await context.newPage()
      await tab.goto("/account-deletion")
      await signOutButton(tab).click()
      await expect(tab.getByText("Vous êtes déconnecté.")).toBeVisible()
      await signIn(tab, bob.email)
      return tab
    }

    let tab: Page
    if (isBobFirst) {
      tab = await bobSignsIn()
      await continueWithApple(page)
    } else {
      await continueWithApple(page)
      await expect(page.locator("form#other")).toBeVisible()
      tab = await bobSignsIn()
      await answerAsApple(page, alice.email)
      // The login server begins again, because Bob signed in meanwhile.
      await page.locator("a[href*='/broker/apple/']").click()
      await answerAsApple(page, alice.email)
    }
    await expect(
      page.getByText("ou une autre personne s’est connectée"),
    ).toBeVisible()
    await expect(page.getByText("Rien n’a été supprimé.")).toBeVisible()
    await expect(page.getByRole("dialog")).toHaveCount(0)
    // The page now shows Bob, and a reload opens nothing either.
    await page.reload()
    await expect(signOutButton(page)).toBeVisible()
    await expect(page.getByRole("dialog")).toHaveCount(0)
    expect(site.accounts.deletions).toHaveLength(deletions)
    await tab.reload()
    await expect(signOutButton(tab)).toBeVisible()
  })

for (const method of ["a password", "Apple"])
  test(`never signs in as the student before, whose sign-in with ${method} did not finish`, async ({
    page,
    site,
    student: bob,
  }) => {
    let alice = newAddress()
    await leaveSignInHalfway(page, async () => {
      if (method === "Apple") {
        await page.locator("a[href*='/broker/apple/']").click()
        return answerAsApple(page, alice)
      }
      alice = (await site.newStudent()).email
      return fillPassword(page, alice)
    })
    await signInLink(page).click()
    // The login server asks for Alice again, and shows who it asks for.
    await expect(page.locator("#kc-attempted-username")).toHaveValue(alice)
    // "Utiliser un autre compte" in our theme, which this login server lacks.
    await page.locator("#reset-login").click()
    await fillPassword(page, bob.email)
    await expect(
      page.getByText(`Vous êtes connecté avec l’adresse ${bob.email}.`),
    ).toBeVisible()
    await expect(page.getByText(alice)).toHaveCount(0)
  })

for (const answersAs of ["Bob", "Alice"])
  test(`confirms nothing with Apple as ${answersAs} while the login server still knows Alice`, async ({
    page,
    context,
    site,
  }) => {
    const bob = await signInWithApple(page, site)
    const deletions = site.accounts.deletions.length
    const alice = newAddress()
    const tab = await context.newPage()
    await leaveSignInHalfway(tab, async () => {
      await tab.locator("a[href*='/broker/apple/']").click()
      await answerAsApple(tab, alice)
    })

    await continueWithApple(page)
    await answerAsApple(page, answersAs === "Bob" ? bob.email : alice)
    if (answersAs === "Bob") {
      // The login server stops there, on an error page of its own.
      await expect(page.locator("#kc-error-message")).toBeVisible()
      await page.goto("/account-deletion")
    } else
      await expect(
        page.getByText("Apple a répondu pour un autre compte."),
      ).toBeVisible()
    await expect(page.getByText(bob.email)).toBeVisible()
    await expect(page.getByRole("dialog")).toHaveCount(0)
    expect(site.accounts.deletions).toHaveLength(deletions)
  })

test("asks one press at Google for an ordinary sign-in", async ({ page }) => {
  const email = newAddress()
  await page.goto("/account-deletion")
  await signInLink(page).click()
  await page.locator("a[href*='/broker/google/']").click()
  await answerAsApple(page, email)
  await expect(
    page.getByText("vous n’avez pas de compte TimeCalendar"),
  ).toBeVisible()
})

test("a deletion or a sign-out without network never goes by itself later", async ({
  page,
  context,
  site,
  student,
}) => {
  await signIn(page, student.email)
  const deletions = site.accounts.deletions.length
  const sent: string[] = []
  context.on("request", (request) => {
    if (request.method() === "POST") sent.push(request.url())
  })
  await context.setOffline(true)
  await deleteWithoutApple(page)
  await expect(page.getByText("Nous ne savons pas")).toBeVisible()
  await signOutButton(page).click()
  await expect(page.getByText("La déconnexion n’a pas abouti")).toBeVisible()

  sent.length = 0
  await context.setOffline(false)
  await page.waitForTimeout(1500)
  expect(sent).toEqual([])
  expect(site.accounts.deletions).toHaveLength(deletions)
  await page.reload()
  await expect(signOutButton(page)).toBeVisible()
})

test("refuses the requests of another site", async ({
  page,
  context,
  site,
  student,
}) => {
  await signIn(page, student.email)
  // The request that deletes, written by our page and stopped on its way. The
  // page then reads the account again, with a GET that is not the one wanted.
  let captured: Request | undefined
  await page.route("**/_serverFn/**", (route) => {
    if (route.request().method() === "POST") captured = route.request()
    return route.abort()
  })
  await deleteWithoutApple(page)
  await expect.poll(() => captured).toBeDefined()
  if (!captured) return
  const url = captured.url()
  const data = captured.postData() ?? ""
  const { origin: _origin, referer: _referer, ...headers } = captured.headers()
  const deletions = site.accounts.deletions.length

  // A page of another site, in the browser of this student.
  const otherSite = createServer((_, response) => {
    response.setHeader("content-type", "text/html")
    response.end("<!doctype html><title>Another site</title>")
  })
  await new Promise<void>((resolve) =>
    otherSite.listen(0, "127.0.0.1", () => resolve()),
  )
  const { port } = otherSite.address() as AddressInfo
  const otherPage = await context.newPage()
  await otherPage.goto(`http://127.0.0.1:${port}/`)
  await otherPage.evaluate(
    ([address, body]) =>
      fetch(address ?? "", {
        method: "POST",
        mode: "no-cors",
        credentials: "include",
        body,
      }).catch(() => undefined),
    [url, data],
  )
  await otherPage.evaluate((address) => {
    const form = document.createElement("form")
    form.method = "post"
    form.action = address
    document.body.append(form)
    form.submit()
  }, url)
  await otherPage.waitForURL(url)
  otherSite.close()

  // The same request with the cookie, as if the browser had sent it.
  const send = (from: Record<string, string>) =>
    context.request.post(url, { headers: { ...headers, ...from }, data })
  const otherSites: Record<string, string>[] = [
    { "sec-fetch-site": "cross-site" },
    { "sec-fetch-site": "same-site" },
    { "sec-fetch-site": "", origin: "http://127.0.0.1" },
  ]
  for (const from of otherSites) expect((await send(from)).status()).toBe(403)
  expect(site.accounts.deletions).toHaveLength(deletions)

  // From our own page, it deletes: what refused was the other site.
  expect((await send({ "sec-fetch-site": "same-origin" })).status()).toBe(200)
  expect(site.accounts.deletions).toHaveLength(deletions + 1)
})

test("gives no token to the browser, and writes none in its log", async ({
  page,
  context,
  site,
  student,
}) => {
  const answers: string[] = []
  const elsewhere: string[] = []
  const stored: string[] = []
  const reads: Promise<void>[] = []
  page.on("response", (response) => {
    if (!response.url().startsWith(site.origin)) return
    reads.push(
      (async () => {
        const headers = await response.allHeaders()
        const isOfStudent = /^\/(account-deletion|_serverFn|auth)/.test(
          new URL(response.url()).pathname,
        )
        if (isOfStudent) stored.push(headers["cache-control"] ?? "nothing said")
        // A redirection has no text to read.
        const text = await response.text().catch(() => "")
        answers.push(response.url(), JSON.stringify(headers), text)
        elsewhere.push(response.url(), JSON.stringify(headers))
        if (!isOfStudent) elsewhere.push(text)
      })(),
    )
  })
  await signIn(page, student.email)
  await page.reload()
  await expect(signOutButton(page)).toBeVisible()
  const kept = await page.evaluate(async () => {
    const databases = await indexedDB.databases()
    return JSON.stringify([
      Object.entries(localStorage),
      Object.entries(sessionStorage),
      document.cookie,
      databases.map(({ name }) => name),
    ])
  })
  const cookies = JSON.stringify(await context.cookies(site.origin))
  const readable = await cookieOf(context, PERSON_COOKIE)
  await signOutButton(page).click()
  await expect(page.getByText("Vous êtes déconnecté.")).toBeVisible()
  await Promise.all(reads)

  expect(site.accounts.tokens.size).toBeGreaterThan(0)
  // The page of the student shows their address, and nothing stores it.
  expect(answers.join()).toContain(student.email)
  for (const text of [answers.join("\n"), kept, cookies, site.output()])
    // Every token of the login server is a JWT.
    expect(text).not.toMatch(/eyJ[\w-]+\.[\w-]+\.[\w-]+/)
  // Without its domain: a web address writes "@" another way.
  const name = student.email.split("@")[0]
  for (const text of [elsewhere.join("\n"), kept, cookies, site.output()])
    expect(text).not.toContain(name)
  expect(new Set(stored)).toEqual(new Set(["no-store"]))

  // Who is signed in goes to the page alone: not to a log, nor to our API.
  const [, number = "none"] = readable?.value.split(".") ?? []
  expect(kept).toContain(number)
  for (const text of [site.output(), site.accounts.received()]) {
    expect(text).not.toContain(PERSON_COOKIE)
    expect(text).not.toContain(number)
    expect(text).not.toContain(student.person)
  }
})

test("says when Redis is away, and goes on when it is back", async ({
  page,
  site,
  student,
}) => {
  await signIn(page, student.email)
  site.redis.close()
  await page.reload()
  await expect(
    page.getByText("La connexion est indisponible pour le moment"),
  ).toBeVisible()
  // The rest of the website does not need it.
  expect((await page.goto("/"))?.status()).toBe(200)

  site.redis.open()
  await page.goto("/account-deletion")
  await expect(async () => {
    await page.reload()
    await expect(signOutButton(page)).toBeVisible({ timeout: 1000 })
  }).toPass()
  expect(site.output()).toContain("The Redis of the web sessions is away")
  expect(site.output()).not.toContain("redis://")
})

test("renews the token once for requests that arrive together", async ({
  page,
  context,
  site,
  student,
}) => {
  await site.setClock(-HOUR)
  await signIn(page, student.email)
  await site.setClock(0)
  const before = new Set(site.accounts.tokens)
  const pages = await Promise.all(
    Array.from({ length: 5 }, async () =>
      (await context.request.get("/account-deletion")).text(),
    ),
  )
  for (const text of pages) expect(text).toContain(student.email)
  const renewed = [...site.accounts.tokens].filter((it) => !before.has(it))
  expect(renewed).toHaveLength(1)
})

test("deletes nothing while our server cannot delete yet", async ({
  page,
  site,
  student,
}) => {
  site.accounts.offer(false)
  const deletions = site.accounts.deletions.length
  await signIn(page, student.email)
  await deleteWithoutApple(page)
  await expect(
    page.getByText("La suppression n’est pas encore possible"),
  ).toBeVisible()
  await expect(signOutButton(page)).toBeVisible()
  expect(site.accounts.deletions).toHaveLength(deletions)
})

base.describe("without the settings of a sign-in", () => {
  base("the page only says where to write", async ({ page, request }) => {
    await page.goto("/account-deletion")
    await expect(
      page.getByRole("heading", { level: 2, name: "Écrivez-nous" }),
    ).toBeVisible()
    await expect(page.locator("main").getByRole("button")).toHaveCount(0)
    await expect(page.locator("a[href^='/auth/']")).toHaveCount(0)
    for (const path of ["/auth/sign-in", "/auth/callback"])
      expect((await request.get(path)).status()).toBe(404)
  })
})
