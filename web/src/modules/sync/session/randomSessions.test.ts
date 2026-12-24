import "fake-indexeddb/auto"
import { afterEach, describe, expect, it, vi } from "vitest"
import { GIVEN_KEY } from "../../calendar/store/givenToAccount"
import { readBrowserStorage } from "../testing/browserStorage"
import { installBrowserLocks } from "../testing/browserLocks"
import {
  emptyBrowser,
  openTab,
  server,
  type Tab,
  tellTabs,
  wakeTabs,
} from "../testing/tabs"

// Three pages of one browser and two students, at random. Pages fall asleep in
// the middle of anything, are closed between any two writes, lose the lock that
// lets them send, and cannot always open a database. After each step:
//
// - a page only shows, and only sends, what is of its own student;
// - an edit that was confirmed is in the account, or still in this browser, or
//   was counted when the student agreed to lose it;
// - an edit that was refused is nowhere;
// - what a page keeps in memory is nowhere in the browser.
//
// Nothing here follows how the pages do it: each edit writes a text of its own,
// and the test reads which texts are where.

const env = import.meta.env as Record<string, string | undefined>
const STEPS = Number(env.VITE_RANDOM_STEPS ?? 60)
const SEEDS = (env.VITE_RANDOM_SEEDS ?? "1,2,3,4,5,6").split(",").map(Number)

const PEOPLE = ["A", "B"]

/** Where edits go together: this browser without an account, or an account. */
type Place = {
  /** Null without an account. */
  person: string | null
  isInBrowser: boolean
  /** The confirmed texts, by the name of their subject. */
  notes: Map<string, string>
  /** What this browser held when the account came. Null until it is read. */
  given: ReadonlySet<string> | null
  /** Whether that was added to the account, once the student answered. */
  isAdded: boolean | null
  /** The student agreed that it goes away: only what is counted can be lost. */
  isEnding: boolean
  /** The pages that sign it out: the first one counted, the last one knows. */
  leaving: Set<Page>
  counted: number
  /** All that can be read in it. */
  all: Set<string>
}

const newPlace = (person: string | null, isInBrowser: boolean): Place => ({
  person,
  isInBrowser,
  notes: new Map(),
  given: null,
  isAdded: null,
  isEnding: false,
  leaving: new Set(),
  counted: 0,
  all: new Set(),
})

type Page = {
  /** Each one has subjects of its own: the last text of one is known. */
  name: string
  tab: Tab
  /** Ends once what the page was doing is over. */
  work: Promise<void>
  /** Set while it sleeps. */
  wakeUp: (() => void) | null
  isDead: boolean
  /** Forms that are open, to save later. */
  forms: (() => Promise<void>)[]
  /** Its last account in memory: it says how many edits went with it. */
  memory: Place | null
}

const newPage = (name: string, tab: Tab): Page => ({
  name,
  tab,
  work: Promise.resolve(),
  wakeUp: null,
  isDead: false,
  forms: [],
  memory: null,
})

/** Mulberry32: the same steps for the same seed. */
function createRandom(seed: number) {
  let state = seed
  return () => {
    state = (state + 0x6d2b79f5) | 0
    let t = Math.imul(state ^ (state >>> 15), 1 | state)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const textsIn = (text: string) => new Set(text.match(/note-\d+\./g) ?? [])

/** Which texts are where, whatever the pages think. */
async function readTexts() {
  const all = await readBrowserStorage()
  const { databases } = JSON.parse(all) as {
    databases: [name: string, version: number, tables: unknown][]
  }
  const given = new RegExp(`${GIVEN_KEY}","value":\\{"database":"([^"]+)`)
  return {
    all: textsIn(all),
    of: (name: string) =>
      textsIn(JSON.stringify(databases.find(([one]) => one === name) ?? [])),
    kept: given.exec(all)?.[1] ?? null,
  }
}

const SENDING = "tc-web-sync"
const heldLocks = async () =>
  ((await navigator.locks.query()).held ?? []).map(({ name }) => name!)
const steal = (name: string) =>
  navigator.locks.request(name, { steal: true }, () => {})

/** Whether it is the lock of the account in memory of this page. */
const holds = ({ tab }: Page, lock: string) => {
  const id = tab.account()?.id
  return id !== undefined && lock.includes(id)
}

const FAULTS = ["sleep", "die", "refuse"] as const

/**
 * What happens to a page once it did `after` steps in its databases. Resolves
 * when it stops there.
 */
function injectFault(
  page: Page,
  fault: (typeof FAULTS)[number],
  after: number,
) {
  const stopped = Promise.withResolvers<void>()
  const gate = Promise.withResolvers<void>()
  let left = after
  page.tab.onStep((step) => {
    if (left > 0) {
      left -= 1
      return
    }
    if (fault === "refuse") {
      if (step === "open") throw new Error("This database cannot be opened")
      return
    }
    if (fault === "die") {
      page.isDead = true
      stopped.resolve()
      // Nothing can wait inside a transaction: it is given up.
      if (step === "save") throw new Error("This page is closed")
      return new Promise(() => {})
    }
    if (step === "save") return
    page.wakeUp ??= () => {
      page.wakeUp = null
      page.tab.onStep(null)
      gate.resolve()
    }
    stopped.resolve()
    return gate.promise
  })
  return stopped.promise
}

function openModel(seed: number) {
  const random = createRandom(seed)
  const pick = <T>(items: readonly T[]) =>
    items[Math.floor(random() * items.length)]!

  const local = newPlace(null, true)
  const places = new Map<string, Place>()
  const pages: Page[] = []
  /** What our server has. */
  const accepted = new Set<string>()
  const refused = new Set<string>()
  const failures: unknown[] = []
  const log: string[] = []
  let texts = 0

  const unsentOf = ({ notes }: Place) =>
    [...notes.values()].filter((note) => !accepted.has(note))

  /** Where the edits of a page go now; null when it shows no calendar. */
  const placeOf = ({ tab }: Page): Place | null => {
    const account = tab.account()
    if (account) {
      const { id, person, storage } = account
      const place =
        places.get(id) ?? newPlace(person, storage.keeps === "device")
      places.set(id, place)
      return place
    }
    const { left, question } = tab.state()
    const { status, storage } = tab.workspace()
    if (left || question || status === "loading") return null
    // When the browser keeps nothing, the edits are of this visit.
    return storage === "saved" ? local : null
  }

  const save = async (
    { tab, name }: Page,
    place: Place,
    subject: string,
    { saveSubject }: Pick<ReturnType<Tab["actions"]>, "saveSubject">,
  ) => {
    const note = `note-${(texts += 1)}.`
    log.push(`      ${note} of ${name} in ${place.person}`)
    const isThere = placeOf({ tab } as Page) === place
    if (isThere) place.all.add(note)
    if (await saveSubject({ rawTitle: subject, note })) {
      expect(isThere, "a form was saved in another calendar").toBe(true)
      place.notes.set(subject, note)
    } else refused.add(note)
  }

  /** `end` resolves to how many edits the student agreed to lose. */
  const leave = async (
    page: Page,
    place: Place,
    end: () => Promise<number | null>,
  ) => {
    place.isEnding = true
    place.leaving.add(page)
    const counted = await end()
    place.leaving.delete(page)
    if (counted === null) return
    place.counted = Math.max(place.counted, counted)
    const lost = unsentOf(place)
    if (place.leaving.size === 0)
      expect(place.counted, `lost ${lost.join()}`).toBeGreaterThanOrEqual(
        lost.length,
      )
  }

  const confirmRemoval = async (page: Page) => {
    const { kept } = await readTexts()
    const { question } = page.tab.state()
    const place = kept && places.get(kept)
    if (!question || !place) return
    await leave(page, place, async () => {
      let { unsent } = question
      for (;;) {
        log.push(`      loses ${unsent}`)
        const answer = await question.remove(unsent)
        // Its own student can be back meanwhile: nothing is removed then.
        if (answer.status === "done" && (await readTexts()).kept !== kept)
          return unsent
        if (answer.status !== "ask") return null
        ;({ unsent } = answer)
      }
    })
  }

  const ops = {
    edit: async (page: Page) => {
      const place = placeOf(page)
      const isAgain = random() < 0.2
      const subject = `${page.name}${isAgain ? "" : ` ${texts}`}`
      if (place) await save(page, place, subject, page.tab.actions())
    },
    openForm: (page: Page) => {
      const place = placeOf(page)
      const actions = page.tab.openForm()
      const subject = `${page.name} form ${texts}`
      if (place) page.forms.push(() => save(page, place, subject, actions))
      return Promise.resolve()
    },
    saveForm: async (page: Page) => page.forms.shift()?.(),
    signIn: async (
      page: Page,
      person = pick(PEOPLE),
      keep = random() < 0.6,
    ) => {
      log.push(`      as ${person}, kept: ${keep}`)
      page.forms = []
      page.memory = null
      await page.tab.signIn(person, keep)
    },
    reload: async (page: Page) => {
      page.forms = []
      page.memory = null
      await page.tab.reload()
    },
    join: async (page: Page) => {
      const place = placeOf(page)
      if (!place?.person || place.isAdded !== null) return
      const isAdded = random() < 0.6
      log.push(`      added: ${isAdded}`)
      const { join, joinWithoutAdding } = page.tab
      if ((await (isAdded ? join() : joinWithoutAdding())) !== "applied") return
      place.isAdded = isAdded
      if (!isAdded) for (const note of place.given ?? []) place.all.delete(note)
    },
    signOut: async (page: Page) => {
      const place = placeOf(page)
      if (!place?.person) return
      page.memory = null
      // The one that this browser keeps goes too, and the page says so.
      if (!place.isInBrowser && (await page.tab.account()!.hasOtherTabs()))
        for (const one of places.values())
          if (one.person === place.person) one.isEnding = true
      await leave(page, place, async () => (await page.tab.signOut()).confirmed)
    },
    answer: async (page: Page) => {
      if (random() < 0.6) return confirmRemoval(page)
      log.push("      cancels")
      await page.tab.state().question?.cancel()
    },
    send: async (page: Page) => {
      const place = placeOf(page)
      if (!place?.person || place.isAdded === null) return
      // The page that sends has been asleep for too long.
      if ((await heldLocks()).includes(SENDING)) await steal(SENDING)
      const isLate = random() < 0.4
      await page.tab.send(async (notes) => {
        const { session } = server
        const isSignedIn = session.status === "signedIn"
        const isTheirs = isSignedIn && session.person === place.person
        for (const note of notes as string[]) {
          expect(place.all, "sent for somebody else").toContain(note)
          if (isTheirs) accepted.add(note)
        }
        if (isLate) await new Promise((resolve) => setTimeout(resolve, 15))
        if (isTheirs) return "accepted"
        if (isSignedIn)
          return { status: "error", code: "OTHER_ACCOUNT", retryAfter: null }
        return { status: "none", isOffline: session.status === "unknown" }
      })
    },
    closeLeft: async (page: Page) => {
      if (random() < 0.5) await page.tab.cleanLeft()
      await page.tab.closeLeft()
    },
    follow: (page: Page) => page.tab.follow(),
  }
  type Op = keyof typeof ops
  const choose = (page: Page): Op => {
    const place = placeOf(page)
    const { question, left } = page.tab.state()
    const often: Op[] = question
      ? ["answer", "answer", "answer"]
      : left
        ? ["closeLeft", "closeLeft", "closeLeft"]
        : place?.person && place.isAdded === null
          ? ["join", "join", "join", "edit"]
          : place
            ? ["edit", "edit", "edit", "openForm", "saveForm"]
            : ["reload"]
    if (place?.isAdded !== null && place?.person)
      often.push("send", "send", "signOut")
    return pick([...often, "signIn", "signIn", "reload", "follow", "saveForm"])
  }
  /**
   * Two pages cannot load at the same time here: they would share their code.
   * And a page would wait too long for one that sleeps while it sends.
   */
  const ALONE: readonly Op[][] = [["signIn", "reload"], ["send"]]

  const run = async (page: Page, name: Op) => {
    const fault = random() < 0.35 ? pick(FAULTS) : null
    log.push(`    ${page.name} ${name} ${fault ?? ""}`)
    const stopped = fault && injectFault(page, fault, Math.floor(random() * 12))
    page.work = ops[name](page).catch((error: unknown) => {
      // A page can say that it failed, and nothing can be lost or mixed up.
      if (!fault || (error as Error).name === "AssertionError")
        failures.push(error)
      else log.push(`      failed: ${String(error)}`)
    })
    await Promise.race([page.work, stopped ?? page.work])
    if (!page.wakeUp && !page.isDead) page.tab.onStep(null)
  }

  /** Reads what came with each account, and what went with it. */
  const learn = async () => {
    const { of } = await readTexts()
    const isLocal = of("tc-local")
    // What was added to an account goes with it.
    const isErased = [...places.values()].filter(
      ({ isEnding, isAdded }) => isEnding && isAdded !== false,
    )
    for (const [subject, note] of local.notes)
      if (!isLocal.has(note) && isErased.some(({ given }) => given?.has(note)))
        local.notes.delete(subject)
    for (const page of pages) {
      const place = placeOf(page)
      if (!place?.person) continue
      if (!place.isInBrowser) page.memory = place
      const { id } = page.tab.account()!
      if (!place.isInBrowser || place.given) continue
      place.given = of(id)
      for (const note of place.given) place.all.add(note)
      for (const note of local.notes.values())
        expect(place.given, "it came without an edit").toContain(note)
    }
  }

  const shownBy = ({ tab }: Page) =>
    Object.values(tab.workspace().subjects).flatMap(({ note }) => note ?? [])

  const check = async () => {
    if (failures.length > 0) throw failures[0]
    await new Promise((resolve) => setTimeout(resolve, 5))
    await learn()
    for (const page of pages) {
      const place = placeOf(page)
      const { left } = page.tab.state()
      for (const note of place ? shownBy(page) : [])
        expect(place?.all, `${page.name} shows another one's`).toContain(note)
      if (!place && page.tab.workspace().storage === "saved")
        expect(shownBy(page), `${page.name} is not empty`).toEqual([])
      if (!left || !page.memory || page.wakeUp) continue
      const lost = unsentOf(page.memory).length
      expect(left.lost, "lost and not said").toBeGreaterThanOrEqual(lost)
      page.memory = null
    }
    const { all } = await readTexts()
    for (const { notes, isInBrowser, isEnding } of [local, ...places.values()])
      for (const note of notes.values())
        if (!isInBrowser)
          expect(all, "written in the browser").not.toContain(note)
        else if (!isEnding)
          expect(all, "a confirmed edit is gone").toContain(note)
    for (const note of refused)
      expect(all, "refused, and saved").not.toContain(note)
  }

  /** Every page that is awake shows what is there now. */
  const checkAwake = async () => {
    wakeTabs()
    for (const page of pages.filter(({ wakeUp }) => !wakeUp))
      await vi.waitFor(
        async () => {
          const place = placeOf(page)
          if (!place) return
          const { kept } = await readTexts()
          const { name, tab } = page
          if (!place.person) expect(kept, `${name} did not hear`).toBeNull()
          if (place.isInBrowser && place.person)
            expect(tab.account()!.id, `${name} did not hear`).toBe(kept)
          const notes = [...place.notes.values()]
          if (place.isAdded === null) notes.push(...(place.given ?? []))
          expect(shownBy(page), `${name}`).toEqual(
            expect.arrayContaining(notes),
          )
        },
        { interval: 5, timeout: 1000 },
      )
  }

  const wake = async (page: Page) => {
    if (!page.wakeUp) return
    log.push(`    ${page.name} wakes`)
    page.wakeUp()
    await page.work
    await learn()
  }

  let online: typeof server.session | null = null
  const setOnline = (isOnline: boolean) => {
    if (isOnline === !online) return
    log.push(`    online: ${isOnline}`)
    if (online && server.session.status === "unknown") server.session = online
    online = isOnline ? null : server.session
    if (!isOnline) server.session = { status: "unknown" }
  }

  const step = async () => {
    const locks = await heldLocks()
    const awake = pages.filter(({ wakeUp }) => !wakeUp)
    for (const page of pages)
      if (awake.length === 0 || random() < 0.25) await wake(page)
    if (random() < 0.1) setOnline(online !== null)
    const free = pages.filter(({ wakeUp }) => !wakeUp)
    const first = pick(free)
    const op = choose(first)
    const second = pick(free)
    const other = choose(second)
    const isPair =
      random() < 0.3 &&
      second !== first &&
      !ALONE.some((ones) => ones.includes(op) && ones.includes(other))
    await Promise.all([run(first, op), isPair ? run(second, other) : undefined])
    for (const [i, dead] of pages.entries()) {
      if (!dead.isDead) continue
      const { name } = dead
      log.push(`      ${name} is closed`)
      // The browser gives back what a closed page held.
      for (const lock of await heldLocks())
        if (!locks.includes(lock) || holds(dead, lock))
          if (!pages.some((one) => !one.isDead && holds(one, lock)))
            await steal(lock)
      pages[i] = newPage(`${name}'`, await openTab())
    }
    if (random() < 0.2) tellTabs()
  }

  /** Each student comes back in a new page, finds everything, and leaves. */
  const comeBack = async (person: string) => {
    const page = newPage(person, await openTab())
    pages.splice(0, pages.length, page)
    await ops.signIn(page, person, false)
    await confirmRemoval(page)
    await check()
    const place = placeOf(page)!
    expect(place.person).toBe(person)
    expect(shownBy(page)).toEqual(
      expect.arrayContaining([...place.notes.values()]),
    )
    await ops.signOut(page)
    await page.tab.closeLeft()
    await check()
    await page.tab.close()
  }

  return {
    log,
    pages,
    run: async () => {
      for (const name of ["one", "two", "three"])
        pages.push(newPage(name, await openTab()))
      for (let i = 0; i < STEPS; i += 1) {
        log.push(`  ${i}`)
        await step()
        await check()
        if (random() < 0.3) await checkAwake()
      }
      for (const page of pages) await wake(page)
      setOnline(true)
      await check()
      for (const { tab } of pages) await tab.close()
      for (const lock of await heldLocks()) await steal(lock)
      const { kept } = await readTexts()
      const isFirst = (person: string) =>
        kept !== null && places.get(kept)?.person === person
      for (const person of PEOPLE.toSorted(
        (a, b) => Number(isFirst(b)) - Number(isFirst(a)),
      ))
        await comeBack(person)
      const last = newPage("last", await openTab())
      pages.splice(0, pages.length, last)
      await check()
      expect(shownBy(last)).toEqual(
        expect.arrayContaining([...local.notes.values()]),
      )
      expect([...(await readTexts()).all]).toEqual(
        expect.arrayContaining(shownBy(last)),
      )
      // The last page still removes what a closed one left.
      await vi.waitFor(async () =>
        expect([...local.all]).toEqual(
          expect.arrayContaining([...(await readTexts()).all]),
        ),
      )
    },
  }
}

afterEach(() => vi.restoreAllMocks())

describe("the pages and the students of one browser, at random", () => {
  it.each(SEEDS)(
    "lose and mix up nothing, seed %i",
    async (seed) => {
      installBrowserLocks()
      vi.spyOn(console, "error").mockImplementation(() => {})
      const { run, pages, log } = openModel(seed)
      try {
        await run()
      } catch (error) {
        const steps = log.slice(-60).join("\n")
        throw new Error(`${String(error)}\n${steps}`, { cause: error })
      } finally {
        for (const { tab, wakeUp } of pages) {
          wakeUp?.()
          await tab.close()
        }
        await emptyBrowser()
      }
    },
    20_000,
  )
})
