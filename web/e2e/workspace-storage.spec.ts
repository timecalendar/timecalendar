import { readdirSync, readFileSync } from "node:fs"
import { expect as baseExpect, test, type Page } from "@playwright/test"
import { normalizeSubjectKey } from "@timecalendar/client-core/subjects"

// What a student saved survives: the update from the version that kept one
// block in localStorage, two tabs, and a browser that cannot save.

// Three browsers share a CI machine: a slow page is not lost data.
const expect = baseExpect.configure({ timeout: 20_000 })
test.describe.configure({ timeout: 90_000 })

const BLOCK = "tc_web_workspace_v1"
const DATABASE = "tc-local"
const RECORDINGS = new URL(
  "../src/modules/calendar/store/fixtures/v1/",
  import.meta.url,
)

type SavedCalendar = {
  id: string
  token: string
  name: string
  color: string
  visible: boolean
  lastSyncedAt?: string
  missingAt?: string | null
}

/** What the previous version wrote, and what it showed when reopened. */
type Recording = {
  raw: string
  shown: {
    calendars: SavedCalendar[]
    subjects: Record<string, unknown>
    eventCache: Record<string, { events: { uid: string }[] }>
  }
}

const recording = (name: string) =>
  JSON.parse(readFileSync(new URL(name, RECORDINGS), "utf8")) as Recording

const TWELVE = recording("04-twelve-calendars.json")

const welcome = (page: Page) =>
  page.getByRole("heading", { name: /Ajoutez votre emploi du temps/i })

const toggleOf = (page: Page, name: string) =>
  page.getByRole("checkbox", { name: `Afficher ${name}`, exact: true })

const toggles = (page: Page) =>
  page.getByRole("checkbox", { name: /^Afficher / })

/** Leaves the previous version's block in the browser, app closed. */
async function leaveBlock(page: Page, raw: string) {
  await page.goto("/robots.txt")
  await page.evaluate(([key, value]) => localStorage.setItem(key, value), [
    BLOCK,
    raw,
  ] as const)
}

const readBlock = (page: Page) =>
  page.evaluate((key) => localStorage.getItem(key), BLOCK)

const readRows = <T>(page: Page, table: string) =>
  page.evaluate(
    ([database, name]) =>
      new Promise<unknown[]>((resolve, reject) => {
        const request = indexedDB.open(database)
        request.onerror = () => reject(request.error!)
        request.onsuccess = () => {
          const rows = request.result
            .transaction(name)
            .objectStore(name)
            .getAll()
          rows.onsuccess = () => {
            request.result.close()
            resolve(rows.result as unknown[])
          }
        }
      }),
    [DATABASE, table] as const,
  ) as Promise<T[]>

/** Waits until every calendar is refreshed, or known to be missing, since. */
const expectRefreshed = (page: Page, since: string) =>
  expect
    .poll(async () =>
      (await readRows<SavedCalendar>(page, "calendars")).filter(
        ({ lastSyncedAt = "", missingAt }) =>
          (missingAt ?? lastSyncedAt) < since,
      ),
    )
    .toEqual([])

/** The ids of the saved classes, by calendar. */
const classesOf = async (page: Page) =>
  Object.fromEntries(
    (
      await readRows<{ token: string; events: { uid: string }[] }>(
        page,
        "timetables",
      )
    ).map(({ token, events }) => [token, events.map(({ uid }) => uid)]),
  )

/** Those of a recording. One saved nothing, for want of room. */
const recordedClasses = ({ calendars, eventCache }: Recording["shown"]) =>
  Object.fromEntries(
    calendars.map(({ token }) => [
      token,
      (eventCache[token]?.events ?? []).map(({ uid }) => uid),
    ]),
  )

/** Clicks every calendar's checkbox, `rounds` times, as fast as it can. */
const toggleAll = (page: Page, rounds: number) =>
  page.evaluate(async (count) => {
    for (let round = 0; round < count; round += 1) {
      const boxes = document.querySelectorAll<HTMLInputElement>(
        'input[type="checkbox"][aria-label^="Afficher "]',
      )
      for (const box of boxes) box.click()
      await new Promise((resolve) => setTimeout(resolve))
    }
  }, rounds)

/** Records every time the page welcomes a student who has no calendar. */
const recordWelcomes = (page: Page) =>
  page.addInitScript(() => {
    const flashes: string[] = []
    Object.assign(window, { flashes })
    new MutationObserver(() => {
      const title = document.querySelector("main h1, main h2")?.textContent
      if (title?.startsWith("Ajoutez votre")) flashes.push(title)
    }).observe(document, { childList: true, subtree: true })
  })

const welcomesOf = (page: Page) =>
  page.evaluate(() => (window as unknown as { flashes: string[] }).flashes)

test.describe("the update from the previous version", () => {
  for (const file of readdirSync(RECORDINGS).sort()) {
    test(`finds everything of ${file}`, async ({ page }) => {
      const { raw, shown } = recording(file)
      await recordWelcomes(page)
      await leaveBlock(page, raw)

      // The first time, and again once it is imported.
      for (const visit of ["first", "second"]) {
        const since = new Date().toISOString()
        await page.goto("/app")
        if (shown.calendars.length === 0) {
          await expect(welcome(page)).toBeVisible()
        } else {
          await expect(toggles(page)).toHaveCount(shown.calendars.length)
          for (const { name, visible } of shown.calendars)
            await expect(toggleOf(page, name)).toBeChecked({ checked: visible })
          expect(await welcomesOf(page), `the ${visit} visit`).toEqual([])
        }
        const calendars = await readRows<SavedCalendar>(page, "calendars")
        for (const { id, token, name, color, visible } of shown.calendars)
          expect(calendars).toContainEqual(
            expect.objectContaining({ id, token, name, color, visible }),
          )
        const subjects = await readRows<{ key: string }>(page, "subjects")
        expect(subjects.map(({ key }) => key)).toEqual(
          expect.arrayContaining(Object.keys(shown.subjects)),
        )
        expect(await readBlock(page)).toBe(raw)
        await expectRefreshed(page, since)
        expect(await classesOf(page)).toEqual(recordedClasses(shown))
      }
    })
  }

  test("opens on a damaged block, and can save", async ({ page }) => {
    const { raw } = recording("01-one-calendar.json")
    await leaveBlock(page, raw.slice(0, raw.length / 2))
    await page.goto("/app")
    await expect(welcome(page)).toBeVisible()
    await importCalendar(page)
    await expect(toggles(page)).toHaveCount(1)
    await page.reload()
    await expect(toggles(page)).toHaveCount(1)
  })

  test("finds what the old version saved after a return to it", async ({
    page,
    context,
  }) => {
    await leaveBlock(page, JSON.stringify({ calendars: [] }))
    await page.goto("/app")
    await expect(welcome(page)).toBeVisible()
    await page.close()

    const later = await context.newPage()
    await recordWelcomes(later)
    await leaveBlock(later, TWELVE.raw)
    await later.goto("/app")
    await expect(toggles(later)).toHaveCount(12)
    expect(await welcomesOf(later)).toEqual([])
  })

  test("brings in what an old tab still saves", async ({ page, context }) => {
    await leaveBlock(page, TWELVE.raw)
    const since = new Date().toISOString()
    await page.goto("/app")
    await expect(toggles(page)).toHaveCount(12)
    await expectRefreshed(page, since)
    await toggleOf(page, "Calendrier 2").click()

    // An old tab writes its whole block again, with its own edit.
    const oldTab = await context.newPage()
    const block = JSON.parse(TWELVE.raw) as { calendars: SavedCalendar[] }
    const first = block.calendars[0]!
    const second = block.calendars[1]!
    first.name = "Renommé ailleurs"
    await leaveBlock(oldTab, JSON.stringify(block))

    await expect(toggleOf(page, "Renommé ailleurs")).toBeVisible()
    await expect(toggles(page)).toHaveCount(12)
    await expect(toggleOf(page, "Calendrier 2")).toBeChecked({
      checked: !second.visible,
    })
  })
})

async function importCalendar(page: Page) {
  await page.getByRole("button", { name: /Importer un lien iCal/i }).click()
  const dialog = page.getByRole("dialog", { name: /Ajouter un calendrier/i })
  await dialog
    .getByRole("textbox", { name: /Lien iCal/i })
    .fill("https://ent.example.com/l3-info.ics")
  await dialog.getByRole("button", { name: /Importer le calendrier/i }).click()
}

type Write = { id: string; before: boolean; after: boolean }

/**
 * Records every write of a calendar with what the database held just before,
 * read in the same transaction. A toggle that writes the value already there
 * was decided on an old one: the edit in between is lost.
 */
const recordWrites = (page: Page) =>
  page.addInitScript(() => {
    const writes: Write[] = []
    Object.assign(window, { writes })
    const put = Reflect.get(IDBObjectStore.prototype, "put") as (
      this: IDBObjectStore,
      ...args: unknown[]
    ) => IDBRequest<IDBValidKey>
    IDBObjectStore.prototype.put = function (...args) {
      if (this.name === "calendars") {
        const row = args[0] as SavedCalendar
        const read = this.get(row.id) as IDBRequest<SavedCalendar | undefined>
        read.addEventListener("success", () => {
          // A refresh writes the calendar too, with its own date.
          const before = read.result
          if (!before || before.lastSyncedAt !== row.lastSyncedAt) return
          if (before.missingAt !== row.missingAt) return
          const write = {
            id: row.id,
            before: before.visible,
            after: row.visible,
          }
          this.transaction.addEventListener("complete", () => {
            writes.push(write)
          })
        })
      }
      return put.apply(this, args)
    }
  })

const writesOf = (page: Page) =>
  page.evaluate(() => (window as unknown as { writes: Write[] }).writes)

/** Keeps the `nth` write of a calendar unfinished for ever, and says so. */
async function holdWrite(page: Page, nth: number) {
  let onHeld = () => {}
  const held = new Promise<void>((resolve) => (onHeld = resolve))
  await page.exposeFunction("writeIsHeld", () => onHeld())
  await page.addInitScript((target) => {
    let count = 0
    const put = Reflect.get(IDBObjectStore.prototype, "put") as (
      this: IDBObjectStore,
      ...args: unknown[]
    ) => IDBRequest<IDBValidKey>
    IDBObjectStore.prototype.put = function (...args) {
      const request = put.apply(this, args)
      if (this.name !== "calendars" || !("holds" in window)) return request
      count += 1
      if (count !== target) return request
      // A transaction lives as long as it is asked something.
      const again = () => {
        this.get("nothing").addEventListener("success", again)
      }
      request.addEventListener("success", () => {
        again()
        ;(window as unknown as { writeIsHeld: () => void }).writeIsHeld()
      })
      return request
    }
  }, nth)
  // In an object: awaiting this function must not wait for the write.
  return { held }
}

test.describe("the update of subjects saved under a cut title", () => {
  const WHOLE = `${"groupe ".repeat(50)}a`
  const CUT = `${WHOLE.slice(0, 299)}…`
  const [first] = recording("01-one-calendar.json").shown.calendars
  const EVENT = {
    uid: "class-1",
    title: WHOLE,
    start: "2026-12-14T08:30:00.000Z",
    end: "2026-12-14T10:30:00.000Z",
    allDay: false,
    type: "cm",
    color: "#0EA5E9",
    location: null,
    description: null,
    teachers: [],
    tags: [],
    canceled: false,
  }
  const ROWS = {
    calendars: [{ ...first!, position: 0 }],
    subjects: [{ key: normalizeSubjectKey(CUT), rawTitle: CUT, note: "PC" }],
    timetables: [
      {
        token: first!.token,
        events: [EVENT],
        syncedAt: "2026-12-14T08:00:00Z",
      },
    ],
    classMarks: [],
    meta: [],
    personalEvents: [],
    tasks: [],
  }
  const KEYS = {
    calendars: "id",
    subjects: "key",
    timetables: "token",
    classMarks: "key",
    meta: "key",
    personalEvents: "id",
    tasks: "id",
  }

  /** A tab of the version before, which closes its connection when asked to. */
  async function openOldTab(page: Page) {
    await page.goto("/robots.txt")
    await page.evaluate(
      ([name, tables, keys]) =>
        new Promise<void>((resolve, reject) => {
          const request = indexedDB.open(name, 10)
          request.onupgradeneeded = () => {
            for (const [table, rows] of Object.entries(tables)) {
              const store = request.result.createObjectStore(table, {
                keyPath: keys[table as keyof typeof keys],
              })
              if (table === "calendars")
                store.createIndex("token", "token", { unique: true })
              for (const row of rows) store.put(row)
            }
          }
          request.onerror = () => reject(request.error!)
          request.onsuccess = () => {
            const database = request.result
            database.onversionchange = () => database.close()
            resolve()
          }
        }),
      [DATABASE, ROWS, KEYS] as const,
    )
  }
  const versionOf = (page: Page) =>
    page.evaluate(
      async (database) =>
        (await indexedDB.databases()).find(({ name }) => name === database)
          ?.version,
      DATABASE,
    )
  const notes = async (page: Page) =>
    Object.fromEntries(
      (
        await readRows<{ rawTitle: string; note: string }>(page, "subjects")
      ).map(({ rawTitle, note }) => [rawTitle, note]),
    )

  test("copies them, and an old tab writes nothing more", async ({
    page,
    context,
  }) => {
    const oldTab = await context.newPage()
    await openOldTab(oldTab)
    await page.goto("/app")
    await expect(toggles(page)).toHaveCount(1)
    expect(await notes(page)).toEqual({ [CUT]: "PC", [WHOLE]: "PC" })
    const refusal = await oldTab.evaluate(
      (name) =>
        new Promise((resolve) => {
          const request = indexedDB.open(name, 10)
          request.onsuccess = () => resolve(null)
          request.onerror = () => resolve(request.error?.name)
        }),
      DATABASE,
    )
    expect(refusal).toBe("VersionError")
  })

  test("is done by the next page when this one closes in the middle", async ({
    page,
    context,
  }) => {
    await openOldTab(page)
    const closed = await context.newPage()
    let onHeld = () => {}
    const held = new Promise<void>((resolve) => (onHeld = resolve))
    await closed.exposeFunction("updateIsHeld", () => onHeld())
    await closed.addInitScript(() => {
      const put = Reflect.get(IDBObjectStore.prototype, "put") as (
        this: IDBObjectStore,
        ...args: unknown[]
      ) => IDBRequest<IDBValidKey>
      IDBObjectStore.prototype.put = function (...args) {
        const request = put.apply(this, args)
        if (this.transaction.mode !== "versionchange") return request
        // A transaction lives as long as it is asked something.
        const again = () => {
          this.get("nothing").addEventListener("success", again)
        }
        request.addEventListener("success", () => {
          again()
          ;(window as unknown as { updateIsHeld: () => void }).updateIsHeld()
        })
        return request
      }
    })
    await closed.goto("/app")
    await held
    await closed.close()
    await expect.poll(() => versionOf(page)).toBe(10)
    expect(await notes(page)).toEqual({ [CUT]: "PC" })

    await page.goto("/app")
    await expect(toggles(page)).toHaveCount(1)
    expect(await notes(page)).toEqual({ [CUT]: "PC", [WHOLE]: "PC" })
    expect(await versionOf(page)).toBe(30)
  })
})

test.describe("two tabs", () => {
  // The refreshes of the second one write every calendar too, as missing.
  for (const { when, rename, isMissing } of [
    { when: "", rename: (text: string) => text, isMissing: false },
    {
      when: ", with calendars that the server no longer has",
      rename: (text: string) => text.replaceAll("tok_twelve", "gone_twelve"),
      isMissing: true,
    },
  ])
    test(`keep 84 edits made at the same time${when}`, async ({
      page,
      context,
    }) => {
      await leaveBlock(page, rename(TWELVE.raw))
      const other = await context.newPage()
      const tabs = [page, other]
      for (const tab of tabs) await recordWrites(tab)
      await Promise.all(tabs.map((tab) => tab.goto("/app")))
      for (const tab of tabs) await expect(toggles(tab)).toHaveCount(12)
      const before = await readRows<SavedCalendar>(page, "calendars")
      expect(before).toHaveLength(12)

      await Promise.all([toggleAll(page, 3), toggleAll(other, 4)])

      const allWrites = async () =>
        (await Promise.all(tabs.map(writesOf)))
          .flat()
          .filter(({ id }) => before.some((calendar) => calendar.id === id))
      await expect.poll(async () => (await allWrites()).length).toBe(84)
      const lost = (await allWrites()).filter(
        (write) => write.before === write.after,
      )
      expect(lost).toEqual([])

      // Seven edits of each calendar.
      for (const tab of tabs)
        for (const { name, visible } of before)
          await expect(toggleOf(tab, name)).toBeChecked({ checked: !visible })
      const since = new Date().toISOString()
      await page.reload()
      for (const { name, visible } of before)
        await expect(toggleOf(page, name)).toBeChecked({ checked: !visible })
      await expectRefreshed(page, since)
      const after = await readRows<SavedCalendar>(page, "calendars")
      expect(after.filter(({ missingAt }) => missingAt)).toHaveLength(
        isMissing ? 12 : 0,
      )
      const { shown } = JSON.parse(rename(JSON.stringify(TWELVE))) as Recording
      expect(await classesOf(page)).toEqual(recordedClasses(shown))
    })

  for (const nth of [1, 7]) {
    test(`a tab closed during its write number ${nth} loses that one only`, async ({
      page,
      context,
    }) => {
      await leaveBlock(page, TWELVE.raw)
      await page.goto("/app")
      await expect(toggles(page)).toHaveCount(12)
      const byName = async () =>
        Object.fromEntries(
          (await readRows<SavedCalendar>(page, "calendars")).map((row) => [
            row.name,
            row,
          ]),
        )

      const closed = await context.newPage()
      const { held } = await holdWrite(closed, nth)
      const since = new Date().toISOString()
      await closed.goto("/app")
      await expect(toggles(closed)).toHaveCount(12)
      // Only the edits write from now on.
      await expectRefreshed(closed, since)
      const before = await byName()
      const order = await toggles(closed).evaluateAll((boxes) =>
        boxes.map((box) =>
          (box.getAttribute("aria-label") ?? "").replace("Afficher ", ""),
        ),
      )
      await closed.evaluate(() => Object.assign(window, { holds: true }))
      await toggleAll(closed, 1)
      await held
      await closed.close()

      // The calendars come one after the other: those before the held one.
      const expected = { ...before }
      for (const name of order.slice(0, nth - 1))
        expected[name] = { ...before[name]!, visible: !before[name]!.visible }
      expect(await byName()).toEqual(expected)

      // The tab that stays can still save.
      const toggle = toggleOf(page, "Calendrier 5")
      const checked = await toggle.isChecked()
      await toggle.click()
      await expect(toggle).toBeChecked({ checked: !checked })
      await page.reload()
      await expect(toggles(page)).toHaveCount(12)
      await expect(toggle).toBeChecked({ checked: !checked })
    })
  }

  test("a page older than the data stops saving and offers to reload", async ({
    page,
    context,
  }) => {
    await leaveBlock(page, TWELVE.raw)
    await page.goto("/app")
    await expect(toggles(page)).toHaveCount(12)

    const newer = await context.newPage()
    await newer.goto("/robots.txt")
    await newer.evaluate(
      (database) =>
        new Promise<void>((resolve, reject) => {
          const request = indexedDB.open(database, 1000)
          request.onupgradeneeded = () =>
            request.result.createObjectStore("later", { keyPath: "id" })
          request.onsuccess = () => {
            request.result.close()
            resolve()
          }
          request.onerror = () => reject(request.error!)
        }),
      DATABASE,
    )

    const banner = page.getByRole("alert").filter({ hasText: "plus à jour" })
    await expect(banner).toBeVisible()
    const toggle = toggleOf(page, "Calendrier 3")
    const checked = await toggle.isChecked()
    await toggle.click()
    await expect(page.getByText(/n’a pas été enregistrée/)).toBeVisible()
    await expect(toggle).toBeChecked({ checked })

    await banner.getByRole("button", { name: "Recharger" }).click()
    // The page cannot read whether an account has the calendars: it shows none.
    await expect(
      page.getByRole("progressbar", {
        name: "Ouverture de votre emploi du temps",
      }),
    ).toBeVisible()
    await expect(banner).toBeVisible()
    await expect(
      banner.getByRole("button", { name: "Recharger" }),
    ).toBeVisible()
    await expect(toggles(page)).toHaveCount(0)
  })
})

test.describe("a browser that cannot save", () => {
  test("says so when it has no database, and still shows the calendars", async ({
    page,
  }) => {
    await leaveBlock(page, TWELVE.raw)
    await page.addInitScript(() =>
      Object.defineProperty(window, "indexedDB", {
        get: () => {
          throw new DOMException("denied", "SecurityError")
        },
      }),
    )
    await page.goto("/app")
    await expect(toggles(page)).toHaveCount(12)
    await expect(
      page.getByRole("alert").filter({ hasText: "bloque l’enregistrement" }),
    ).toBeVisible()
    // Edits last for the visit.
    const toggle = toggleOf(page, "Calendrier 3")
    const checked = await toggle.isChecked()
    await toggle.click()
    await expect(toggle).toBeChecked({ checked: !checked })
  })

  test("does not show an edit that does not fit as saved", async ({ page }) => {
    await leaveBlock(page, TWELVE.raw)
    await page.addInitScript(() => {
      const put = Reflect.get(IDBObjectStore.prototype, "put") as (
        this: IDBObjectStore,
        ...args: unknown[]
      ) => IDBRequest<IDBValidKey>
      IDBObjectStore.prototype.put = function (...args) {
        if ("storageFull" in window)
          throw new DOMException("full", "QuotaExceededError")
        return put.apply(this, args)
      }
    })
    await page.goto("/app")
    await expect(toggles(page)).toHaveCount(12)
    await page.evaluate(() => Object.assign(window, { storageFull: true }))
    const toggle = toggleOf(page, "Calendrier 3")
    const checked = await toggle.isChecked()
    await toggle.click()
    await expect(
      page.getByText(/stockage de ce navigateur est plein/),
    ).toBeVisible()
    await expect(toggle).toBeChecked({ checked })
    await page.reload()
    await expect(toggle).toBeChecked({ checked })
  })
})
