import { fileURLToPath } from "node:url"
import {
  expect as baseExpect,
  test,
  type BrowserContext,
  type Page,
} from "@playwright/test"
import { build, type Rolldown } from "vite"
import type { AccountPage } from "./account-page.ts"

// What an account leaves in the browser, in tabs that close, sleep or write at
// the same time. The store is the one of the site, in a page without a screen
// (`account-page.ts`), because no screen signs in yet.

declare global {
  interface Window {
    accountPage: AccountPage
    /** What a test keeps in a page. */
    kept: Record<string, unknown>
  }
}

const expect = baseExpect.configure({ timeout: 20_000 })
test.describe.configure({ timeout: 90_000 })

const LOCAL = "tc-local"

/** Who is signed in on our server, in the browser of the test. */
type Student = { person: string; keep: boolean }
let session: Student | null

const bundle = async () => {
  const built = (await build({
    configFile: false,
    logLevel: "silent",
    define: { "process.env.NODE_ENV": '"production"' },
    resolve: { tsconfigPaths: true },
    build: {
      write: false,
      lib: {
        entry: fileURLToPath(new URL("account-page.ts", import.meta.url)),
        formats: ["iife"],
        name: "page",
      },
    },
  })) as Rolldown.RolldownOutput[]
  return built[0]!.output[0].code
}
let script: Promise<string> | undefined

test.beforeEach(async ({ context }) => {
  const body = await (script ??= bundle())
  session = null
  await context.route(/\/account-page(\?.*)?$/, (route) =>
    route.fulfill({
      contentType: "text/html",
      body: `<!doctype html>
        <script>__TIMECALENDAR_ENV__ = { VITE_ACCOUNT_SIGN_IN: "on" }</script>
        <script src="/account-page.js"></script>`,
    }),
  )
  await context.route("**/account-page/session", (route) => {
    const isEnd = route.request().method() === "DELETE"
    if (isEnd && route.request().postData() === session?.person) session = null
    return route.fulfill({
      json: session ? { status: "signedIn", ...session } : { status: "none" },
    })
  })
  await context.route("**/account-page.js", (route) =>
    route.fulfill({ contentType: "text/javascript", body }),
  )
})

const open = (page: Page) =>
  page.evaluate(() => {
    window.kept = {}
    return window.accountPage.open()
  })
/** Opens the page as a student who comes back. */
async function visit(page: Page) {
  await page.goto("/account-page")
  await open(page)
  return page
}
/** The page that the sign-in page sends back to, which did not start yet. */
async function comeBackAs(page: Page, student: Partial<Student> = {}) {
  session = { person: "student", keep: true, ...student }
  await page.goto("/account-page?signedIn=1")
}
const newTab = async (context: BrowserContext) => visit(await context.newPage())

const shown = (page: Page) => page.evaluate(() => window.accountPage.shown())
const storageOf = (page: Page) =>
  page.evaluate(() => window.accountPage.storage())
const databasesOf = (page: Page) =>
  page.evaluate(async () =>
    (await indexedDB.databases()).map(({ name }) => name),
  )

/** What this browser held before any account. */
const fill = (page: Page) =>
  page.evaluate(async () => {
    await window.accountPage.addCalendar("Before")
    await window.accountPage.saveSubject({ note: "Note of before" })
  })

/** Signs in, joins the account, then adds a calendar to it. */
async function signIn(page: Page, name = "Mine", student?: Partial<Student>) {
  await comeBackAs(page, student)
  await open(page)
  await page.evaluate(async (calendar) => {
    await window.accountPage.join()
    await window.accountPage.addCalendar(calendar)
  }, name)
}

/** The page runs nothing at all for a while, as one that the browser froze. */
async function sleep(page: Page, milliseconds: number) {
  await page.evaluate((duration) => {
    setTimeout(() => {
      const end = Date.now() + duration
      while (Date.now() < end);
    }, 50)
  }, milliseconds)
  const waking = page.evaluate(() => {})
  await new Promise((resolve) => setTimeout(resolve, 200))
  return { woken: () => waking }
}

test.describe("one tab sends at a time", () => {
  test("another one takes over when it closes", async ({ page, context }) => {
    const first = await visit(page)
    const second = await newTab(context)
    await first.evaluate(
      () =>
        new Promise<void>((started) => {
          void window.accountPage.withLock("test", 45_000, () => {
            started()
            return new Promise(() => {})
          })
        }),
    )
    await second.evaluate(() => {
      void window.accountPage
        .withLock("test", 45_000, () => Promise.resolve())
        .then(() => (window.kept.sent = true))
    })
    const hasSent = () => second.evaluate(() => window.kept.sent ?? false)
    await second.waitForTimeout(500)
    expect(await hasSent()).toBe(false)
    await first.close()
    await expect.poll(hasSent).toBe(true)
  })

  test("another one takes over when it sleeps, and it knows", async ({
    page,
    context,
  }) => {
    const first = await visit(page)
    const second = await newTab(context)
    await first.evaluate(
      () =>
        new Promise<void>((started) => {
          void window.accountPage.withLock("test", 1000, (isMine) => {
            window.kept.isMine = isMine
            started()
            return new Promise(() => {})
          })
        }),
    )
    const isMine = () =>
      first.evaluate(() => (window.kept.isMine as () => boolean)())
    expect(await isMine()).toBe(true)
    const isSecondsOwn = await second.evaluate(() =>
      window.accountPage.withLock("test", 1000, (mine) =>
        Promise.resolve(mine()),
      ),
    )
    expect(isSecondsOwn).toBe(true)
    await expect.poll(isMine).toBe(false)
  })
})

test.describe("two tabs of one account", () => {
  test("both keep their edits of one item", async ({ page, context }) => {
    await visit(page)
    await signIn(page)
    const other = await newTab(context)
    const edits = (tab: Page, name: "note" | "emoji") =>
      tab.evaluate(async (field) => {
        for (let count = 1; count <= 20; count += 1)
          if (!(await window.accountPage.saveSubject({ [field]: `${count}` })))
            throw new Error("Not saved")
      }, name)
    await Promise.all([edits(page, "note"), edits(other, "emoji")])
    for (const tab of [page, other])
      await expect
        .poll(async () => (await shown(tab)).subjects)
        .toMatchObject([{ note: "20", emoji: "20" }])
    const { queue } = await other.evaluate(() => window.accountPage.read())
    const fields = queue
      .filter(({ kind, action }) => kind === "subject" && action === "set")
      .flatMap((row) => row.fields)
    // One of the two fields can be in the row that created the subject.
    expect(new Set(fields).size).toBe(fields.length)
    expect(fields.length).toBeGreaterThan(0)
  })

  test("a sign-out erases nothing when the other edits after the warning", async ({
    page,
    context,
  }) => {
    await visit(page)
    await signIn(page)
    const other = await newTab(context)
    const erase = (revision: string | number) =>
      page.evaluate(
        (seen) =>
          window.accountPage.apply(
            [{ do: "erase", parts: ["records", "queue", "memory"] }],
            seen,
          ),
        revision,
      )
    const warned = await page.evaluate(() => window.accountPage.read())
    await other.evaluate(() =>
      window.accountPage.saveSubject({ note: "After the warning" }),
    )
    expect(await erase(warned.revision)).toBe("stale")
    const again = await page.evaluate(() => window.accountPage.read())
    expect(again.queue).toHaveLength(warned.queue.length + 1)
    expect((await shown(page)).subjects).toMatchObject([
      { note: "After the warning" },
    ])
    expect(await erase(again.revision)).toBe("applied")
    await expect.poll(async () => (await shown(other)).calendars).toEqual([])
  })
})

test.describe("a sign-out", () => {
  test("empties a tab that slept, which keeps no row", async ({
    page,
    context,
  }) => {
    await visit(page)
    await fill(page)
    await signIn(page, "Secret")
    const asleep = await newTab(context)
    expect((await shown(asleep)).calendars).toEqual(["Before", "Secret"])
    const { woken } = await sleep(asleep, 5000)

    await page.evaluate(() => window.accountPage.signOut())
    const left = await storageOf(page)
    for (const text of ["Secret", "Note of before", "token-", "Réseaux"])
      expect(left).not.toContain(text)

    await woken()
    await expect
      .poll(() => shown(asleep))
      .toMatchObject({ calendars: [], subjects: [], left: "signedOut" })
    await asleep.evaluate(() =>
      window.accountPage.saveSubject({ note: "Late" }),
    )
    expect(await storageOf(page)).not.toContain("Late")
    // A tab let go of the database: the next page that opens deletes it.
    await newTab(context)
    await expect.poll(() => databasesOf(page)).toEqual([LOCAL])
  })

  test("erases the rows of a database that a tab never closes", async ({
    page,
    context,
  }) => {
    await visit(page)
    await signIn(page, "Secret")
    const holder = await context.newPage()
    await holder.goto("/robots.txt")
    await holder.evaluate(async (local) => {
      const databases = await indexedDB.databases()
      const { name } = databases.find((one) => one.name !== local)!
      await new Promise<void>((resolve) => {
        const request = indexedDB.open(name!)
        request.addEventListener("success", () => {
          // Kept open, and deaf to the deletion.
          window.kept = { database: request.result }
          resolve()
        })
      })
    }, LOCAL)

    await page.evaluate(() => window.accountPage.signOut())
    expect((await shown(page)).left).toBe("signedOut")
    const rows = await holder.evaluate(async () => {
      const database = window.kept.database as IDBDatabase
      const stores = [...database.objectStoreNames]
      const transaction = database.transaction(stores)
      const counts = stores.map(
        (store) =>
          new Promise<number>((resolve) => {
            const request = transaction.objectStore(store).count()
            request.addEventListener("success", () => resolve(request.result))
          }),
      )
      return (await Promise.all(counts)).reduce((sum, count) => sum + count, 0)
    })
    expect(rows).toBe(0)
    await holder.close()
    await newTab(context)
    await expect.poll(() => databasesOf(page)).toEqual([LOCAL])
  })

  test("empties a page that comes back as it was left", async ({
    page,
    context,
  }) => {
    await visit(page)
    await signIn(page, "Secret")
    const away = await newTab(context)
    await away.goto("/robots.txt")
    await page.evaluate(() => window.accountPage.signOut())
    await away.goBack()
    await away.evaluate(() => window.accountPage.open())
    await expect
      .poll(async () => (await shown(away)).calendars)
      .not.toContain("Secret")
  })

  test("leaves nothing of the first student to the second one", async ({
    page,
    context,
  }) => {
    await visit(page)
    await signIn(page, "First")
    const asleep = await newTab(context)
    const { woken } = await sleep(asleep, 5000)
    await page.evaluate(async () => {
      await window.accountPage.signOut()
      await window.accountPage.closeLeft()
    })
    await signIn(page, "Second", { person: "another student" })

    await woken()
    await asleep.evaluate(() => window.accountPage.addCalendar("Late"))
    await expect
      .poll(() => shown(asleep))
      .toMatchObject({ left: "otherAccount", keeps: null })
    expect((await shown(asleep)).calendars).toEqual([])
    expect((await shown(page)).calendars).toEqual(["Second"])
    const left = await storageOf(page)
    expect(left).toContain("Second")
    expect(left).not.toMatch(/First|Late/)
  })

  test("another student removes the account only after a question", async ({
    page,
    context,
  }) => {
    await visit(page)
    await signIn(page)
    const other = await newTab(context)
    const another = { person: "another student" }
    // Our server answers a page of the first student.
    session = { ...another, keep: true }
    await page.evaluate(() => window.accountPage.sync())
    const asked = {
      calendars: [],
      subjects: [],
      keeps: null,
      question: { unsent: 1 },
    }
    expect(await shown(page)).toMatchObject(asked)

    await page.evaluate(() => window.accountPage.cancel())
    expect(session).toBeNull()
    for (const tab of [page, await newTab(context)])
      expect((await shown(tab)).calendars).toEqual(["Mine"])

    await comeBackAs(page, another)
    await open(page)
    expect(await shown(page)).toMatchObject(asked)
    await other.evaluate(() => window.accountPage.saveSubject({ note: "New" }))
    const remove = (confirmed: number) =>
      page.evaluate((count) => window.accountPage.remove(count), confirmed)
    expect(await remove(1)).toEqual({ status: "ask", unsent: 2 })
    expect(await storageOf(page)).toContain("Mine")
    expect(await remove(2)).toEqual({ status: "done" })
    expect(await shown(page)).toMatchObject({
      calendars: [],
      question: null,
      keeps: "device",
    })
    await expect
      .poll(() => shown(other))
      .toMatchObject({ calendars: [], left: "otherAccount" })
    expect(await storageOf(page)).not.toMatch(/Mine|New/)
  })
})

test.describe("signed in with the box unticked", () => {
  test("the browser keeps what it held, and nothing else", async ({
    page,
    context,
  }) => {
    await visit(page)
    await fill(page)
    const before = await storageOf(page)
    const useAccount = async (tab: Page) => {
      await signIn(tab, "Mine", { keep: false })
      await tab.evaluate(() =>
        window.accountPage.saveSubject({ note: "Mine too" }),
      )
    }
    await useAccount(page)
    expect(await shown(page)).toMatchObject({
      calendars: ["Mine"],
      keeps: "nothing",
    })
    expect(await storageOf(page)).toBe(before)
    await page.evaluate(() => window.accountPage.signOut())
    expect(await storageOf(page)).toBe(before)
    await page.evaluate(() => window.accountPage.closeLeft())
    expect((await shown(page)).calendars).toEqual(["Before"])
    expect(await storageOf(page)).toBe(before)

    // A tab that ends in the middle leaves nothing either.
    const crashed = await newTab(context)
    await useAccount(crashed)
    await crashed.close()
    expect(await storageOf(page)).toBe(before)
    expect((await shown(await visit(page))).calendars).toEqual([])
    expect(await storageOf(page)).toBe(before)
    // The session of our server ends with the browser.
    session = null
    expect((await shown(await visit(page))).calendars).toEqual(["Before"])
    expect(await storageOf(page)).toBe(before)
  })

  test("a sign-out reaches the other tabs", async ({ page, context }) => {
    await visit(page)
    const other = await newTab(context)
    for (const tab of [page, other]) await signIn(tab, "Mine", { keep: false })
    await page.evaluate(() => window.accountPage.signOut())
    await expect
      .poll(() => shown(other))
      .toMatchObject({ calendars: [], left: "signedOut" })
  })
})

test.describe("a storage that is full", () => {
  /** Refuses the rows of the tables named, as a full disk does. */
  const fillUp = (page: Page, tables: string[]) =>
    page.addInitScript((full) => {
      const put = Reflect.get(IDBObjectStore.prototype, "put") as (
        this: IDBObjectStore,
        ...args: unknown[]
      ) => IDBRequest<IDBValidKey>
      IDBObjectStore.prototype.put = function (...args) {
        if ("isFull" in window && full.includes(this.name))
          throw new DOMException("full", "QuotaExceededError")
        return put.apply(this, args)
      }
    }, tables)
  const becomeFull = (page: Page) =>
    page.evaluate(() => Object.assign(window, { isFull: true }) && undefined)

  test("keeps the edits, without the timetables", async ({ page }) => {
    await fillUp(page, ["timetables"])
    await visit(page)
    await signIn(page)
    await becomeFull(page)
    expect(
      await page.evaluate(() => window.accountPage.addCalendar("Second")),
    ).toBe(true)
    const { queue } = await page.evaluate(() => window.accountPage.read())
    expect(queue.filter(({ kind }) => kind === "calendar")).toHaveLength(2)
    await visit(page)
    expect((await shown(page)).calendars).toEqual(["Mine", "Second"])
  })

  test("refuses the sign-in and changes nothing", async ({ page }) => {
    await fillUp(page, ["calendar"])
    await visit(page)
    await fill(page)
    const before = await storageOf(page)
    await comeBackAs(page)
    await becomeFull(page)
    const refused = await page.evaluate(() =>
      window.accountPage.open().then(
        () => false,
        () => true,
      ),
    )
    expect(refused).toBe(true)
    expect(await shown(page)).toMatchObject({
      calendars: ["Before"],
      left: null,
      keeps: null,
    })
    await expect.poll(() => storageOf(page)).toBe(before)
  })
})

test("the site itself shows the account, then lets it go", async ({
  page,
  context,
}) => {
  await visit(page)
  await fill(page)
  await signIn(page)
  const site = await context.newPage()
  await site.goto("/app")
  const toggles = site.getByRole("checkbox", { name: /^Afficher / })
  await expect(toggles).toHaveCount(2)
  await page.evaluate(() => window.accountPage.signOut())
  await expect(toggles).toHaveCount(0)
  await site.reload()
  await expect(
    site.getByRole("heading", { name: /Ajoutez votre emploi du temps/i }),
  ).toBeVisible()
  await expect.poll(() => databasesOf(page)).toEqual([LOCAL])
})
