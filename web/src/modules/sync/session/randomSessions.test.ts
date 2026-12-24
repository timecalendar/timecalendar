import "fake-indexeddb/auto"
import { afterEach, describe, expect, it, vi } from "vitest"
import { readBrowserStorage } from "../testing/browserStorage"
import { installBrowserLocks } from "../testing/browserLocks"
import {
  emptyBrowser,
  openTab,
  type Tab,
  tellTabs,
  wakeTabs,
} from "../testing/tabs"

// Three pages of one browser and two students, at random: edits, sign-ins that
// keep the account here or not, sign-outs, answers of the server that come late
// or for somebody else, pages that hear nothing, close, or cannot write. What
// must hold after each step:
//
// - a page only shows, and only sends, what is of its own student;
// - an edit that was confirmed is in the account, or still in this browser for
//   its owner, or was counted when the student agreed to lose it.

const env = import.meta.env as Record<string, string | undefined>
const STEPS = Number(env.VITE_RANDOM_STEPS ?? 60)
const SEEDS = (env.VITE_RANDOM_SEEDS ?? "1,2,3,4,5,6").split(",").map(Number)

const PEOPLE = ["A", "B"]
const SUBJECTS = ["Algo", "Maths", "Droit"]

/** Notes that are kept together: of this browser, or of one account in it. */
type Place = {
  person: string | null
  /** An account that lives in one page only. */
  isInMemory: boolean
  isJoined: boolean
  notes: Map<string, string>
}

function openModel(seed: number) {
  let state = seed
  /** Mulberry32: the same steps for the same seed. */
  const random = () => {
    state = (state + 0x6d2b79f5) | 0
    let t = Math.imul(state ^ (state >>> 15), 1 | state)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
  const pick = <T>(items: readonly T[]) =>
    items[Math.floor(random() * items.length)]!

  const newPlace = (person: string | null, isInMemory = false): Place => ({
    person,
    isInMemory,
    isJoined: false,
    notes: new Map(),
  })
  const browser = newPlace(null)
  /** The account of each student in this browser, on hold or not. */
  const kept = new Map<string, Place>()
  let shownPerson: string | null = null
  const places = new Map<string, Place>()
  /** All that a student wrote or was given, to tell it from what others did. */
  const own = new Map<string | null, Set<string>>()
  const sent = new Set<string>()
  /** Whose session the browser has with the server. */
  let session: string | null = null
  const tabs: Tab[] = []
  let texts = 0
  type Late = { resolve: () => void; done: Promise<unknown>; notes: unknown[] }
  let late: Late | null = null
  const log: string[] = []

  const allow = (person: string | null, notes: Iterable<string>) => {
    const all = own.get(person) ?? new Set()
    for (const note of notes) all.add(note)
    own.set(person, all)
  }
  const placeOf = (tab: Tab): Place | null => {
    const account = tab.account()
    if (!account) return tab.state().left ? null : browser
    const known = places.get(account.id)
    if (known) return known
    const isKept = account.storage.keeps === "device"
    const place = isKept
      ? kept.get(account.person)
      : newPlace(account.person, true)
    if (!place) throw new Error(`${account.person} shows an unknown account`)
    places.set(account.id, place)
    return place
  }
  const unsentOf = (place: Place | undefined) =>
    place?.isJoined
      ? [...place.notes.values()].filter((note) => !sent.has(note))
      : []
  const memoryOf = (person: string) =>
    tabs
      .map(placeOf)
      .filter((place) => place?.isInMemory && place.person === person)
  /**
   * A page that keeps nothing counts the edits of the one that does just before
   * it ends it, and not in one step with it as everywhere else.
   */
  const canMissEdit = (leaving: Tab, editing: Tab) =>
    placeOf(leaving)?.isInMemory === true &&
    placeOf(editing)?.isInMemory === false &&
    placeOf(editing)?.person === placeOf(leaving)?.person
  const move = (from: Place, to: Place) => {
    for (const [subject, note] of from.notes) to.notes.set(subject, note)
    allow(to.person, from.notes.values())
    from.notes.clear()
  }
  /** Somebody else is there now: an account that never joined gives all back. */
  const putOnHold = (person: string) => {
    const place = kept.get(person)
    if (shownPerson === person) shownPerson = null
    if (!place || place.isJoined) return
    move(place, browser)
    kept.delete(person)
  }

  const steps = {
    edit: async (tab: Tab, meanwhile?: () => Promise<() => void>) => {
      const before = placeOf(tab)
      if (before?.isInMemory && !before.isJoined) return
      const subject = pick(SUBJECTS)
      const note = `note-${(texts += 1)}.`
      const other = meanwhile?.()
      const edit = await tab.note(subject, note)
      const isLeft = tab.state().left !== null
      const id = tab.account()?.id
      const isNew = id !== undefined && before === browser
      const save = () => {
        if (!edit) return
        let place = isLeft || !isNew ? before : (places.get(id) ?? placeOf(tab))
        if (before && !id && !isLeft) place = browser
        if (!place) throw new Error("An edit was confirmed on an empty page")
        log.push(`  ${note} for ${place.person}`)
        place.notes.set(subject, note)
        allow(place.person, [note])
      }
      const follow = await other
      if (isNew) follow?.()
      save()
      if (!isNew) follow?.()
    },
    signIn: async (
      tab: Tab,
      person = pick(PEOPLE),
      keep = random() < 0.6,
    ): Promise<() => void> => {
      log.push(`  as ${person}, kept: ${keep}`)
      const before = tab.account() && placeOf(tab)
      const shown = tab.account()?.id
      const unsent = before?.isInMemory ? unsentOf(before).length : 0
      const unheard = late?.notes.length ?? 0
      await tab.signIn(person, keep)
      return () => {
        session = person
        if (shown && tab.account()?.id === shown) return
        if (before?.isInMemory) {
          // The server has those of a late answer, and the page does not know.
          const { lost } = tab.state()
          expect(lost).toBeGreaterThanOrEqual(unsent)
          expect(lost).toBeLessThanOrEqual(unsent + unheard)
        } else if (before) putOnHold(before.person!)
        if (keep || kept.size > 0)
          if (shownPerson !== person && shownPerson) putOnHold(shownPerson)
        if (keep && !kept.has(person)) {
          const place = newPlace(person)
          move(browser, place)
          kept.set(person, place)
        }
        if (kept.has(person)) shownPerson = person
        expect(tab.account()?.person).toBe(person)
        placeOf(tab)
      }
    },
    join: async (tab: Tab) => {
      const place = tab.account() && placeOf(tab)
      if (!place || place.isJoined) return
      if ((await tab.join()) === "stale") return
      place.isJoined = true
      // The question was answered: what this browser held went with it.
      for (const note of place.notes.values()) sent.add(note)
    },
    signOut: async (tab: Tab): Promise<() => void> => {
      const place = tab.account() && placeOf(tab)
      if (!place) return () => {}
      const person = place.person!
      const isMemory = place.isInMemory
      const before = place.isJoined ? "erase" : "putBack"
      const mine = isMemory ? kept.get(person) : place
      const isShown = shownPerson === person && kept.get(person) === mine
      const pages = memoryOf(person)
      const { confirmed } = await tab.signOut(before)
      return () => {
        const ended = [...pages, isShown ? mine : undefined]
        const lost = ended.flatMap((one) => unsentOf(one ?? undefined))
        expect(confirmed, `lost ${lost.join()}`).toBeGreaterThanOrEqual(
          lost.length,
        )
        if (isShown && mine) {
          if (!mine.isJoined) move(mine, browser)
          kept.delete(person)
          shownPerson = null
        }
        if (session === person) session = null
        expect(tab.state()).toMatchObject({ account: null, left: "signedOut" })
      }
    },
    send: async (tab: Tab) => {
      const place = tab.account() && placeOf(tab)
      if (!place?.isJoined || late) return
      const person = place.person!
      const isLate = random() < 0.4
      const waiting = Promise.withResolvers<void>()
      const { lost } = tab.state()
      const unsent = unsentOf(place).length
      const underWay: unknown[] = []
      const done = tab.send(async (notes) => {
        underWay.push(...notes)
        const isTheirs = session === person
        for (const note of notes) {
          expect(own.get(person), "sent for somebody else").toContain(note)
          if (isTheirs) sent.add(note as string)
        }
        if (isLate) await waiting.promise
        if (isTheirs) return "accepted"
        if (session === null) return { status: "none", isOffline: false }
        return { status: "error", code: "OTHER_ACCOUNT", retryAfter: null }
      })
      const settle = async () => {
        await done
        if (tab.state().left !== "otherAccount") return
        if (place.isInMemory)
          expect(tab.state().lost).toBeGreaterThanOrEqual(unsent - lost)
        else putOnHold(person)
      }
      if (isLate) {
        late = { resolve: waiting.resolve, done: settle(), notes: underWay }
      } else await settle()
    },
    answer: async () => {
      late?.resolve()
      await late?.done
      late = null
    },
    closeLeft: async (tab: Tab) => {
      await tab.closeLeft()
    },
    reload: async (tab: Tab) => {
      await tab.close()
      tabs[tabs.indexOf(tab)] = await openTab()
    },
    tell: () => {
      tellTabs()
      return Promise.resolve()
    },
    wake: () => {
      wakeTabs()
      return Promise.resolve()
    },
    /** Nothing to read is left, whatever the page managed to clean up. */
    signOutBlocked: async (tab: Tab) => {
      // Without the marker, this page cannot know of the pages that keep it.
      if (placeOf(tab)?.isInMemory) return
      const spies = (["getItem", "setItem", "removeItem"] as const).map(
        (name) =>
          vi.spyOn(Storage.prototype, name).mockImplementation(() => {
            throw new DOMException("blocked", "SecurityError")
          }),
      )
      const follow = await steps.signOut(tab)
      spies.forEach((spy) => spy.mockRestore())
      follow()
    },
  }

  /** Each page shows notes of its own student; all of them once it is awake. */
  const check = async (isAwake: boolean) => {
    for (const tab of tabs) {
      const shown = await tab.notes()
      const place = placeOf(tab)
      const their = own.get(place?.person ?? null) ?? new Set()
      for (const note of place ? shown : [])
        expect(their, "a page shows what is not its own").toContain(note)
      if (!place) expect(shown, "a signed-out page shows notes").toEqual([])
      if (!isAwake) continue
      await vi.waitFor(
        async () => {
          const now = await tab.notes()
          const its = placeOf(tab)
          if (shownPerson) expect(its, "a page that heard").not.toBe(browser)
          expect(now, `the page of ${its?.person}`).toEqual(
            [...(its?.notes.values() ?? [])].toSorted(),
          )
        },
        { interval: 5, timeout: 500 },
      )
    }
    const all = await readBrowserStorage()
    for (const place of [browser, ...kept.values()])
      for (const note of place.notes.values())
        expect(all, "a confirmed edit is gone").toContain(note)
    for (const place of places.values())
      if (place.isInMemory)
        for (const note of place.notes.values())
          expect(all, "a note was written in the browser").not.toContain(note)
  }

  const run = async () => {
    for (let i = 0; i < 3; i += 1) tabs.push(await openTab())
    await tabs[0]!.addCalendar("one", "L3")
    for (let i = 0; i < STEPS; i += 1) {
      const tab = pick(tabs)
      const other = pick(tabs.filter((one) => one !== tab))
      const chance = random()
      const step = async (
        name: string,
        work: () => Promise<void | (() => void)>,
      ) => {
        log.push(`${i} ${name} (${tabs.indexOf(tab)})`)
        const follow = await work()
        follow?.()
      }
      if (chance < 0.3) await step("edit", () => steps.edit(tab))
      else if (chance < 0.42) await step("sign in", () => steps.signIn(tab))
      else if (chance < 0.5)
        await step("edit during a sign-in", () =>
          steps.edit(tab, () => steps.signIn(other)),
        )
      else if (chance < 0.6) await step("join", () => steps.join(tab))
      else if (chance < 0.7) await step("send", () => steps.send(tab))
      else if (chance < 0.75) await step("answer", steps.answer)
      else if (chance < 0.8) await step("sign out", () => steps.signOut(tab))
      else if (chance < 0.84)
        await step("edit during a sign-out", () =>
          steps.edit(tab, () =>
            canMissEdit(other, tab)
              ? Promise.resolve(() => {})
              : steps.signOut(other),
          ),
        )
      else if (chance < 0.86)
        await step("sign out, blocked", () => steps.signOutBlocked(tab))
      else if (chance < 0.91) await step("done", () => steps.closeLeft(tab))
      else if (chance < 0.95) await step("reload", () => steps.reload(tab))
      else await step("tell", steps.tell)
      const isAwake = random() < 0.3
      if (isAwake) {
        log.push("  all awake")
        await steps.wake()
      }
      await check(isAwake)
    }
    await steps.answer()

    // Each student comes back in a new page, and finds everything.
    for (const tab of tabs) await tab.close()
    for (const person of PEOPLE) {
      const tab = await openTab()
      tabs.splice(0, tabs.length, tab)
      ;(await steps.signIn(tab, person, false))()
      const place = placeOf(tab)!
      expect(await tab.notes()).toEqual([...place.notes.values()].toSorted())
      const { queue } = await tab.storage().read([])
      expect(queue.length).toBeGreaterThanOrEqual(unsentOf(place).length)
      ;(await steps.signOut(tab))()
      await tab.close()
    }
    const last = await openTab()
    tabs.splice(0, tabs.length, last)
    const left = [...browser.notes.values()].toSorted()
    expect(await last.notes()).toEqual(left)
    const all = await readBrowserStorage()
    expect([...new Set(all.match(/note-\d+\./g) ?? [])].toSorted()).toEqual(
      left,
    )
  }
  return { run, tabs, log }
}

afterEach(() => vi.restoreAllMocks())

describe("the pages and the students of one browser, at random", () => {
  it.each(SEEDS)(
    "lose and mix up nothing, seed %i",
    async (seed) => {
      installBrowserLocks()
      vi.spyOn(console, "error").mockImplementation(() => {})
      const { run, tabs, log } = openModel(seed)
      try {
        await run()
      } catch (error) {
        ;(error as Error).message += `\n${log.slice(-25).join("\n")}`
        throw error
      } finally {
        vi.restoreAllMocks()
        for (const tab of tabs) await tab.close()
        await emptyBrowser()
      }
    },
    20_000,
  )
})
