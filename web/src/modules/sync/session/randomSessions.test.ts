import "fake-indexeddb/auto"
import { afterEach, describe, expect, it, vi } from "vitest"
import { LEGACY_STORAGE_KEY } from "../../calendar/store/legacyWorkspace"
import { readBrowserStorage } from "../testing/browserStorage"
import { installBrowserLocks } from "../testing/browserLocks"
import {
  emptyBrowser,
  openTab,
  server,
  type Tab,
  tellTabs,
} from "../testing/tabs"
import { ACCOUNT_STORAGE_KEY, readSignedIn } from "./accountMarker"

// Three pages of one browser and two students, at random. Pages fall asleep in
// the middle of anything, are closed between any two writes, cannot always open
// a database or save in it, and hear an answer of our server late.
//
// The test writes down itself who signed in, with which box, who joined, what
// was confirmed and who left. What a page must show comes from this record and
// from the table of `whatToShow.ts`, never from what the page says it is:
//
// - a page shows one student in its whole life, and only what is theirs. Once it
//   is empty, it is empty for good;
// - an edit that was confirmed is on the screen of its student when they come
//   back, and waits to be sent or was sent;
// - it is lost only when a warning counted it, or when the page said so;
// - an edit that was refused is nowhere, and what a page keeps in memory is
//   nowhere in the browser.

const env = import.meta.env as Record<string, string | undefined>
const STEPS = Number(env.VITE_RANDOM_STEPS ?? 60)
const SEEDS = (() => {
  const [first, last] = (env.VITE_RANDOM_SEEDS ?? "1-50").split("-").map(Number)
  return Array.from({ length: last! - first! + 1 }, (_, i) => first! + i)
})()

const PEOPLE = ["A", "B"]
const HOUR = 3_600_000
const SHORT_SESSION = 12 * HOUR
const DAY = 24 * HOUR

type SignIn = { person: string; keep: boolean }
/** Who is signed in, and the joined account that this browser keeps. */
type Facts = { who: SignIn | null; kept: Stay | null }

/** The calendar of one student, or of this browser, from its start to its end. */
type Stay = {
  /** Null without an account. */
  person: string | null
  /** Only one page has it. */
  isInPage: boolean
  /** The confirmed texts, by the name of their subject. */
  notes: Map<string, string>
  /** Those of them that an account must have or wait for. */
  typed: Set<string>
  /** All that can be read in it. */
  all: Set<string>
  /** Whether the calendar of this browser went into it. */
  isAdded: boolean
  joinedAt: number
  /** When a page began to remove it. */
  leftAt: number | null
  isOver: boolean
  /** A page that removes it did not say yet that it is gone. */
  isUnsure: boolean
  /** The student confirmed, and its rows are erased: nobody sees it again. */
  isErased: boolean
}

const newStay = (person: string | null, isInPage: boolean): Stay => ({
  person,
  isInPage,
  notes: new Map(),
  typed: new Set(),
  all: new Set(),
  isAdded: false,
  joinedAt: 0,
  leftAt: null,
  isOver: false,
  isUnsure: false,
  isErased: false,
})

/** What a page must show, from the record. */
type Seen =
  | { kind: "stay"; stay: Stay }
  /** The student did not say yet what to do with the calendar of before. */
  | { kind: "joining"; person: string; isInPage: boolean }
  | {
      kind: "question"
      /** What it can be about: other facts end it. */
      asked: Facts[]
      /** It removes the account already, and goes on with that. */
      isEnded: boolean
    }
  | { kind: "empty" }
  /** It could not open, and says so. */
  | { kind: "blank" }

type Page = {
  /** Each one has subjects of its own: the last text of one is known. */
  name: string
  tab: Tab
  sees: Seen
  openedAt: number
  /** The box of the sign-in that it was opened with. */
  keep: boolean
  /** Ends once what the page was doing is over. */
  work: Promise<void>
  /** The same, or once it fell asleep in the middle of it. */
  step: Promise<void>
  /** Set while it sleeps. */
  wakeUp: (() => void) | null
  isDead: boolean
  /** It could have been refused something while it did that. */
  hadFault: boolean
  /** Lets an answer of our server come. */
  answer: (() => Promise<void>) | null
  /** What a page takes away while it signs out. */
  leaving: { person: string; of: Stay[]; since: number } | null
  /** Whose account it could not remove yet, with what only this page had. */
  owes: { person: string; own: Stay[] } | null
  /** What was in the calendar of this browser when it began to load. */
  found: string[]
  /** Its browser could not tell which account it keeps. */
  isBlind: boolean
  /** How much of the history it was judged with. */
  judged: number
  /** Forms that are open, to save later. */
  forms: (() => Promise<void>)[]
}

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

const OLD_NOTE = "note-0."
const textsIn = (text: string) => new Set(text.match(/note-\d+\./g) ?? [])
const readTexts = async () => textsIn(await readBrowserStorage())
const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

const SENDING = "tc-web-sync"
const heldLocks = async () =>
  ((await navigator.locks.query()).held ?? []).map(({ name }) => name!)
const steal = (name: string) =>
  navigator.locks.request(name, { steal: true }, () => {})

const FAULTS = ["sleep", "sleep", "die", "refuse", "full", "blind"] as const
type Fault = (typeof FAULTS)[number]

/** Ends the fault of a browser that cannot read its storage. */
let seeAgain = () => {}

/**
 * What happens to a page once it did `after` steps in its databases. Resolves
 * when it stops there.
 */
function injectFault(page: Page, fault: Fault, after: number) {
  const stopped = Promise.withResolvers<void>()
  const gate = Promise.withResolvers<void>()
  let left = fault === "blind" ? 0 : after
  if (fault === "blind") {
    // eslint-disable-next-line @typescript-eslint/unbound-method
    const { getItem } = Storage.prototype
    const spy = vi.spyOn(Storage.prototype, "getItem")
    seeAgain = () => spy.mockRestore()
    spy.mockImplementation(function (this: Storage, key) {
      if (key === ACCOUNT_STORAGE_KEY) throw new Error("Blocked")
      return getItem.call(this, key)
    })
  }
  page.tab.onStep((step, database) => {
    if (left > 0) {
      left -= 1
      return
    }
    if (fault === "blind") {
      if (step === "open" && database === "tc-local") throw new Error("Blocked")
      return
    }
    if (fault === "refuse") {
      if (step === "open") throw new Error("This database cannot be opened")
      return
    }
    if (fault === "full") {
      if (step === "save") throw new DOMException("Full", "QuotaExceededError")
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

  const local = newStay(null, false)
  const stays: Stay[] = [local]
  let facts: Facts = { who: null, kept: null }
  const history: Facts[] = [facts]
  const learn = (next: Partial<Facts>) => {
    facts = { ...facts, ...next }
    if ("who" in next)
      log.push(`      signed in: ${next.who?.person ?? "nobody"}`)
    history.push(facts)
  }
  /** What the student agreed to lose, or was told. */
  const losses: { of: Stay[]; counted: number | null }[] = []
  const pages: Page[] = []
  /** What our server has. */
  const accepted = new Set<string>()
  const refused = new Set<string>()
  const failures: unknown[] = []
  const log: string[] = []
  let texts = 0
  let steps = 0

  const unsentOf = ({ notes, typed }: Stay) =>
    [...notes.values()].filter((note) => typed.has(note) && !accepted.has(note))
  const fail = (message: string) => expect.fail(message)

  server.receive = (person, notes) => {
    for (const note of notes) {
      const isTheirs = stays.some(
        (stay) => stay.person === person && stay.all.has(note),
      )
      if (!isTheirs) fail(`${note} was sent for somebody else, ${person}`)
      accepted.add(note)
    }
  }

  /** The account that this browser kept is gone. */
  const endKept = (kept: Stay) => {
    if (kept.isOver) return
    log.push(`      the account kept for ${kept.person} is over`)
    kept.isOver = true
    kept.isUnsure = false
    const isOld = (at: number) => at - kept.joinedAt > 30 * DAY
    if (kept.isAdded || isOld(Date.now())) local.notes.clear()
    // It can be back since the moment that the student left.
    if (kept.isAdded || isOld(kept.leftAt ?? Date.now())) local.all.clear()
    if (facts.kept === kept) learn({ kept: null })
  }
  /** A page in memory goes: the student was told, or closed it. */
  const drop = ({ sees }: Page, counted = Infinity) => {
    if (sees.kind !== "stay" || !sees.stay.isInPage || sees.stay.isOver) return
    sees.stay.isOver = true
    losses.push({ of: [sees.stay], counted })
  }

  const newPage = async (name: string) => {
    const start = now()
    const page: Page = {
      name,
      tab: await openTab(),
      sees: { kind: "blank" },
      openedAt: Date.now(),
      keep: facts.who?.keep ?? false,
      work: Promise.resolve(),
      step: Promise.resolve(),
      wakeUp: null,
      isDead: false,
      hadFault: false,
      answer: null,
      leaving: null,
      owes: null,
      found: [...local.all],
      isBlind: false,
      judged: 0,
      forms: [],
    }
    await arrive(page, start)
    return page
  }

  // --- What a page shows, and what it must show ------------------------------

  const personOf = ({ sees }: Page) =>
    sees.kind === "stay"
      ? sees.stay.person
      : sees.kind === "joining"
        ? sees.person
        : null

  const isTooOld = ({ keep, openedAt }: Page) =>
    !keep && Date.now() - openedAt >= SHORT_SESSION
  const isInMemory = ({ sees }: Page) =>
    sees.kind === "stay"
      ? sees.stay.isInPage
      : sees.kind === "joining" && sees.isInPage
  /** A page removes the cookie after 12 hours, or in what it did not finish. */
  const hearCookie = () => {
    if (!facts.who || readSignedIn()) return
    const isRight = pages.some(
      (page) =>
        page.wakeUp || page.isDead || (isInMemory(page) && isTooOld(page)),
    )
    if (isRight) learn({ who: null })
  }

  const view = ({ tab }: Page) => {
    const { left, question, account } = tab.state()
    const { status, storage } = tab.workspace()
    if (left)
      return {
        kind: "empty",
        lost: left.lost,
        isCleaned: left.isCleaned,
        because: left.because,
      } as const
    if (question) return { kind: "question" } as const
    if (account) {
      const isInPage = account.storage.keeps !== "device"
      return { kind: "account", person: tab.student()!, isInPage } as const
    }
    if (status === "loading") return { kind: "blank" } as const
    return { kind: "local", isVisit: storage !== "saved" } as const
  }
  const shownBy = ({ tab }: Page) =>
    Object.values(tab.workspace().subjects).flatMap(({ note }) => note ?? [])
  const tell = ({ who, kept }: Facts) =>
    `signed in: ${who?.person ?? "nobody"}, kept: ${kept?.person ?? "nothing"}`

  /** Another page is still removing it, or said that it has to try again. */
  const isUnderWay = (kept: Stay) =>
    kept.isErased ||
    pages.some(
      ({ leaving, owes }) =>
        leaving?.of.includes(kept) || owes?.person === kept.person,
    )

  /** Where the history is, and the clock, when a page begins to load. */
  const now = () => ({ from: history.length - 1, at: Date.now() })

  /** The page chose what to show: one cell of the table, since it began. */
  const arrive = async (page: Page, { from, at }: ReturnType<typeof now>) => {
    // A page that closed does nothing more.
    if (page.isDead) return new Promise<void>(() => {})
    page.openedAt = Date.now()
    page.keep = readSignedIn()?.isLong ?? false
    page.judged = from
    page.owes = null
    // What another page does at the same time is written down first.
    for (const other of pages) if (other !== page) await other.step
    hearCookie()
    // It can be over already, and does not say why yet.
    if (view(page).kind === "blank") await pause(10)
    const { kept } = facts
    const showsKept = async () => {
      const shown = view(page)
      return (
        shown.kind === "account" &&
        shown.person === kept?.person &&
        !shown.isInPage &&
        !(await page.tab.isAsked())
      )
    }
    // It was loading: it finds this at once, and has nothing to show until then.
    if (kept?.isErased && !page.isBlind) {
      const seen: string[] = []
      await vi.waitFor(
        async () => {
          if (!(await showsKept())) return
          seen.push(...shownBy(page))
          fail("an account that was erased comes back")
        },
        { interval: 5, timeout: 600 },
      )
      expect(seen, "erased, and on the screen").toEqual([])
    }
    // The page can sleep, and be emptied, while this looks at it.
    const isIts = kept?.isUnsure && !page.isBlind && (await showsKept())
    const shown = view(page)
    if (kept?.isUnsure && !page.isBlind) {
      if (isIts || shown.kind === "question") kept.isUnsure = isUnderWay(kept)
      // In memory, its student can have a page that could not read it.
      const isUnread =
        shown.kind === "account" &&
        shown.person === kept.person &&
        shown.isInPage &&
        page.hadFault
      const isOther = shown.kind === "local" || shown.kind === "account"
      if (isOther && !isIts && !isUnread) endKept(kept)
    }
    const possible = [...history.slice(from), facts]
    const isPossible = (test: (one: Facts) => boolean) => possible.some(test)
    const wrong = () =>
      fail(
        `${page.name} opens ${JSON.stringify(shown)}, but ${possible.map(tell).join("; then ")}`,
      )
    if (shown.kind === "blank") {
      if (!page.hadFault) wrong()
      page.sees = shown
    } else if (shown.kind === "empty") {
      // It slept for 12 hours while it was loading, and signed out.
      const isTooLate =
        shown.because === "sessionOver" &&
        Date.now() - at >= SHORT_SESSION &&
        isPossible(({ who }) => who?.keep === false)
      if (isTooLate && !readSignedIn()) learn({ who: null })
      // Else another page ended this account while this one was loading, or did
      // not finish it.
      const isEnding = kept?.isUnsure || new Set(possible).size > 1
      // Or its browser refused to finish the end of an account.
      const isRefused = shown.isCleaned === false && page.hadFault
      if (!isTooLate && !isEnding && !isRefused) wrong()
      page.sees = { kind: "empty" }
    } else if (shown.kind === "question") {
      const isRight = ({ who, kept: one }: Facts) =>
        who !== null && one !== null && who.person !== one.person
      // It cannot tell that this account was never joined.
      if (!isPossible(isRight) && !page.hadFault) wrong()
      page.sees = {
        kind: "question",
        asked: possible.filter(isRight),
        isEnded: false,
      }
    } else if (shown.kind === "local") {
      const isRight = ({ who, kept: one }: Facts) =>
        !who && (!one || (page.isBlind && shown.isVisit))
      if (!isPossible(isRight)) wrong()
      if (!shown.isVisit) page.sees = { kind: "stay", stay: local }
      else {
        const stay = newStay(null, true)
        stays.push(stay)
        for (const note of [...page.found, ...local.all, OLD_NOTE])
          stay.all.add(note)
        page.sees = { kind: "stay", stay }
      }
    } else {
      const { person, isInPage } = shown
      const isRight = ({ who, kept: one }: Facts) =>
        who
          ? who.person === person &&
            (!one ||
              page.isBlind ||
              (one.person === person && (!isInPage || page.hadFault)))
          : one?.person === person && !isInPage
      if (!isPossible(isRight)) wrong()
      const its = facts.kept
      page.sees =
        !isInPage && its?.person === person
          ? { kind: "stay", stay: its }
          : { kind: "joining", person, isInPage }
    }
  }

  const expectNotes = (page: Page, stay: Stay) => {
    const shown = shownBy(page)
    for (const note of shown)
      if (!stay.all.has(note))
        fail(`${page.name} shows ${note} of somebody else`)
    for (const note of stay.notes.values())
      if (!shown.includes(note))
        fail(`${note} is gone from ${page.name}: ${shown.join()}`)
  }

  /** What the page of the student shows now is what the record says. */
  const judge = async (page: Page) => {
    hearCookie()
    const { sees } = page
    const shown = view(page)
    const { kept } = facts
    const is = (kind: typeof shown.kind, why: string) => {
      if (shown.kind !== kind)
        fail(
          `${page.name}: ${why}, and shows ${JSON.stringify(shown)}, ${tell(facts)}`,
        )
    }
    if (shown.kind !== "local" && shown.kind !== "account")
      expect(
        shownBy(page),
        `${page.name} is not empty: ${JSON.stringify(shown)}`,
      ).toEqual([])
    if (sees.kind === "question") {
      const { asked, isEnded } = sees
      const isNow = (one: Facts) =>
        one.who === facts.who && one.kept === facts.kept
      const canEnd = !asked.every(isNow) || asked.length === 0
      if (shown.kind === "empty" && (canEnd || kept?.isUnsure)) {
        page.sees = { kind: "empty" }
        return
      }
      if (isEnded || asked.length === 0 || asked.some(isNow))
        return is("question", "it asks")
      return is("empty", "its question is about nothing of now")
    }
    if (sees.kind === "blank" || sees.kind === "empty")
      return is(sees.kind, `it is ${sees.kind} for good`)
    if (sees.kind === "stay" && sees.stay.person === null) {
      const { stay } = sees
      is("local", "it shows the calendar of this browser")
      if (stay.isInPage || !kept) expectNotes(page, stay)
      if (!stay.isInPage && kept && !kept.isUnsure)
        expect(page.tab.workspace().outdated, "not outdated").toBe(true)
      return
    }
    const person = personOf(page)!
    /** Whether the student of this page had to be gone with this sign-in. */
    const isAway = ({ who: one }: Facts) =>
      isInMemory(page)
        ? one?.person !== person || isTooOld(page)
        : one !== null && one.person !== person
    // It can have heard of somebody who already left again.
    const wasAway = history.slice(page.judged).some(isAway)
    page.judged = history.length - 1
    if (sees.kind === "joining") {
      if (isAway(facts)) is("empty", `${person} is no longer there`)
      if (shown.kind === "empty") page.sees = { kind: "empty" }
      else {
        is("account", `${person} is joining`)
        if (!sees.isInPage && kept?.person === person) {
          expectNotes(page, kept)
          page.sees = { kind: "stay", stay: kept }
        }
      }
      return
    }
    const { stay } = sees
    const isLeft = isAway(facts) || (!stay.isInPage && stay.isOver)
    const canLeave = wasAway || stay.isUnsure
    if (isLeft || (canLeave && shown.kind === "empty")) {
      is("empty", `${person} is no longer there`)
      if (shown.kind === "empty") drop(page, shown.lost)
      page.sees = { kind: "empty" }
      return
    }
    is("account", `it shows ${person}`)
    expectNotes(page, stay)
    const waiting = await page.tab.waiting()
    for (const note of stay.notes.values())
      if (stay.typed.has(note) && !accepted.has(note))
        if (!waiting.includes(note)) fail(`${note} will never be sent`)
  }

  /** The student comes to this page, and it shows what it must. */
  const look = async (page: Page) => {
    await page.tab.focus()
    await vi.waitFor(() => judge(page), { interval: 5, timeout: 600 })
  }

  // --- What the students do --------------------------------------------------

  const save = async (page: Page, of: Seen, subject: string) => {
    const note = `note-${(texts += 1)}.`
    const isJoined = () =>
      of.kind === "joining" && !of.isInPage && facts.kept?.person === of.person
    const stayOf = () =>
      of.kind === "stay" ? of.stay : isJoined() ? facts.kept : null
    const wasOver = stayOf()?.isOver
    log.push(`      ${note} for ${stayOf()?.person ?? of.kind}`)
    stayOf()?.all.add(note)
    if (!(await page.tab.note(subject, note))) {
      refused.add(note)
      return
    }
    log.push(`      ${note} is saved`)
    // Another page can have joined meanwhile.
    const stay = stayOf()
    stay?.all.add(note)
    if (!stay) return fail(`${note} was saved where nobody can edit`)
    if (wasOver) fail(`${note} was saved in an account that is over`)
    if (page.sees.kind === "stay" && page.sees.stay !== stay)
      fail("a form was saved in another calendar")
    if (stay === local && facts.kept) {
      if (!facts.kept.isUnsure)
        fail(`${note} was saved in a calendar that is closed`)
      // It is open again: the account that had it is over.
      endKept(facts.kept)
      stay.all.add(note)
    }
    stay.notes.set(subject, note)
    if (stay.person) stay.typed.add(note)
  }

  /** Another page loads in this tab. */
  const load = async (page: Page, open: () => Promise<unknown>) => {
    drop(page)
    page.forms = []
    page.answer = null
    page.sees = { kind: "blank" }
    page.found = [...local.all]
    const start = now()
    await open()
    await arrive(page, start)
  }

  /** What a page takes away: its own account, and the one kept for them. */
  const takeAway = (page: Page, person: string) => {
    const { sees } = page
    const { kept } = facts
    const of = kept?.person === person ? [kept] : []
    if (sees.kind === "stay" && sees.stay !== kept) of.push(sees.stay)
    for (const stay of of) {
      stay.isUnsure ||= !stay.isInPage
      stay.leftAt ??= Date.now()
    }
    page.leaving = { person, of, since: steps }
    return of
  }
  /** A page signed out `who`, and nobody who came since. */
  const signedOut = (who: SignIn | null) => {
    if (!who || facts.who !== who) return
    if (readSignedIn()) fail(`${who.person} is still signed in`)
    learn({ who: null })
  }

  /** Somebody else came first: the page removes nothing any more. */
  const isTaken = (page: Page) => {
    const shown = view(page)
    return shown.kind === "empty" && shown.because === "otherAccount"
  }

  /** This page signed out, and took what was in `of` away. */
  const gone = (
    page: Page,
    of: readonly Stay[],
    person: string,
    who = facts.who,
  ) => {
    page.leaving = null
    // It can take the same student who signed in meanwhile with it.
    const isLater = facts.who !== who
    if (facts.who?.person === person && !(isLater && readSignedIn()))
      signedOut(facts.who)
    const shown = view(page)
    if (shown.kind !== "empty") return fail("a sign-out left the page")
    for (const stay of of)
      if (stay.isInPage) drop(page, shown.lost)
      else if (shown.because === "otherAccount")
        stay.isUnsure = isUnderWay(stay)
      // The same student can be back already, and then keeps it.
      else if (shown.isCleaned && facts.who?.person !== person) endKept(stay)
    const own = of.filter(({ isInPage }) => isInPage)
    page.owes = shown.isCleaned ? null : { person, own }
    page.sees = { kind: "empty" }
  }

  const ops = {
    edit: async (page: Page) => {
      const subject = `${page.name}${random() < 0.2 ? "" : ` ${texts}`}`
      await save(page, page.sees, subject)
    },
    openForm: (page: Page) => {
      const { sees } = page
      const subject = `${page.name} form ${texts}`
      page.forms.push(() => save(page, sees, subject))
      return Promise.resolve()
    },
    saveForm: async (page: Page) => page.forms.shift()?.(),
    signIn: async (
      page: Page,
      person = pick(PEOPLE),
      keep = random() < 0.6,
    ) => {
      log.push(`      as ${person}, kept: ${keep}`)
      server.isOnline = random() > 0.1
      log.push(`      online: ${server.isOnline}`)
      const learnIt = () => learn({ who: { person, keep } })
      await load(page, () => page.tab.signIn(person, keep, learnIt))
    },
    reload: (page: Page) => load(page, page.tab.reload),
    press: async (page: Page) => {
      const start = now()
      const { owes } = page
      page.found = [...local.all]
      page.forms = []
      const lost = await page.tab.press()
      // It removes at last what it said that it could not. The student heard
      // the number before, or reads it now: without one, nothing is lost.
      const { kept, who } = facts
      if (owes && kept?.person === owes.person && who?.person !== owes.person) {
        losses.push(
          { of: [kept], counted: 0 },
          { of: [kept, ...owes.own], counted: lost },
        )
        kept.isUnsure = true
      }
      const shown = view(page)
      // It could not finish, and still says so.
      if (shown.kind === "empty" && !shown.isCleaned) return
      await arrive(page, start)
    },
    join: async (page: Page) => {
      if (page.sees.kind !== "joining") return
      const { person, isInPage } = page.sees
      const isAdded = random() < 0.6
      log.push(`      added: ${isAdded}`)
      const { join, joinWithoutAdding } = page.tab
      const joined = await (isAdded ? join() : joinWithoutAdding()).catch(
        (error: unknown) => {
          // Another page can sign out at the same moment.
          if (page.tab.account()) throw error
        },
      )
      if (joined !== "applied") return
      const stay = newStay(person, isInPage)
      stays.push(stay)
      stay.isAdded = isAdded
      stay.joinedAt = Date.now()
      if (isAdded && !isInPage) stay.notes = new Map(local.notes)
      if (isAdded)
        for (const note of [...page.found, ...local.all]) stay.all.add(note)
      page.sees = { kind: "stay", stay }
      if (isInPage) return
      learn({ kept: stay })
      // It can go with a sign-out that could not read it, when it lost nothing.
      if (pages.some(({ owes }) => owes?.person === person)) {
        stay.isUnsure = true
        losses.push({ of: [stay], counted: 0 })
      }
      // Or with one of the same moment.
      for (const { leaving } of pages) {
        if (leaving?.person !== person || leaving.since !== steps) continue
        leaving.of.push(stay)
        losses.push({ of: [stay], counted: 0 })
        stay.isUnsure = true
      }
    },
    signOut: async (page: Page) => {
      const person = personOf(page)
      if (!person) return
      const { who } = facts
      const shownStay = page.sees.kind === "stay" ? page.sees.stay : null
      const of = takeAway(page, person)
      let isAnswered = false
      await page.tab.signOut((own, rest) => {
        // A page that closed does nothing more.
        if (page.isDead) return new Promise(() => {})
        isAnswered = true
        if (isTaken(page)) return
        log.push(`      loses ${own} and ${rest.unsent}`)
        // Another page can have joined since: it is the same account.
        const { kept } = facts
        if (kept?.person === person && !of.includes(kept)) {
          kept.isUnsure = true
          kept.leftAt ??= Date.now()
          of.push(kept)
        }
        const [ofPage, inBrowser] = [true, false].map((isOwn) =>
          of.filter((stay) => (stay.isInPage || !isInMemory(page)) === isOwn),
        )
        // What could not be read is in no number: none of it can be lost.
        losses.push(
          { of: ofPage!, counted: own },
          { of: inBrowser!, counted: rest.unsent },
        )
        if (!readSignedIn()) signedOut(who)
        // It was empty before the answer: it leaves the kept account alone.
        if (view(page).kind === "empty") {
          for (const stay of inBrowser!) stay.isUnsure = isUnderWay(stay)
          of.splice(0, of.length, ...ofPage!)
        }
        if (shownStay) shownStay.isErased = true
      })
      if (isAnswered) return gone(page, of, person, who)
      // The page was empty before the question.
      page.leaving = null
      for (const stay of of) stay.isUnsure = !stay.isInPage && isUnderWay(stay)
    },
    deleteAccount: async (page: Page) => {
      const { sees } = page
      const { who } = facts
      const person = personOf(page)
      if (!person || sees.kind !== "stay" || !server.isOnline) return
      if (who?.person !== person || server.session?.person !== person) return
      const of = takeAway(page, person)
      // The student agreed to lose what there is at this moment.
      await page.tab.deleteAccount((isErased) => {
        // A page that closed does nothing more.
        if (page.isDead) return new Promise(() => {})
        if (isTaken(page)) return
        losses.push({ of, counted: null })
        sees.stay.isErased = isErased
      })
      gone(page, of, person, who)
    },
    deleteElsewhere: (page: Page) => {
      const person = personOf(page)
      if (person) server.deleted.add(person)
      return Promise.resolve()
    },
    remove: async (page: Page) => {
      const { question } = page.tab.state()
      if (!question) return
      const start = now()
      const person = facts.kept?.person
      const of = person ? takeAway(page, person) : []
      let { unsent } = question
      page.found = [...local.all]
      for (;;) {
        log.push(`      loses ${unsent}`)
        const loss = { of, counted: unsent ?? 0 }
        losses.push(loss)
        const { status, ...answer } = await page.tab.remove(unsent)
        if ("unsent" in answer) {
          losses.splice(losses.indexOf(loss), 1)
          ;({ unsent } = answer)
          continue
        }
        page.leaving = null
        if (status === "notCleaned" && page.sees.kind === "question")
          page.sees.isEnded = true
        for (const kept of of)
          if (status === "notCleaned") kept.isErased = true
          // Nothing was removed: all of it must still be there.
          else if (status === "failed") kept.isUnsure = isUnderWay(kept)
        if (status === "done") await arrive(page, start)
        return
      }
    },
    cancel: async (page: Page) => {
      if (!page.tab.state().question) return
      const { who } = facts
      const start = now()
      page.found = [...local.all]
      await page.tab.cancel(() => {
        if (!readSignedIn()) signedOut(who)
      })
      await arrive(page, start)
    },
    ask: async (page: Page) => {
      // The page that sends has been asleep for too long.
      if ((await heldLocks()).includes(SENDING)) await steal(SENDING)
      const { who } = facts
      const { sees } = page
      const gate = Promise.withResolvers<void>()
      const isLate = random() < 0.3
      const hold = isLate ? gate.promise : undefined
      const { kept } = facts
      const isDeleted =
        kept?.person === personOf(page) && server.deleted.has(kept.person!)
      // The page can fall asleep, or close, before it says that it is gone.
      const untold = { of: isDeleted ? [kept] : [], counted: Infinity }
      if (isDeleted) {
        kept.isUnsure = true
        losses.push(untold)
      }
      const answered = page.tab.ask(hold).then((said) => {
        if (isDeleted) losses.splice(losses.indexOf(untold), 1)
        if (isDeleted && view(page).kind === "account")
          kept.isUnsure = isUnderWay(kept)
        log.push(`      ${page.name} hears ${said}`)
        const shown = view(page)
        const isHeard = page.sees === sees && shown.kind === "empty"
        if (said === "ACCOUNT_DELETED" && isHeard && sees.kind === "stay") {
          const person = sees.stay.person!
          const of = takeAway(page, person)
          losses.push({ of, counted: shown.lost })
          gone(page, of, person)
        }
        if (said === "UNAUTHENTICATED" && !readSignedIn()) signedOut(who)
      })
      if (!isLate) return answered
      page.answer = async () => {
        gate.resolve()
        await answered
      }
      await pause(15)
    },
    look: () => Promise.resolve(),
  }
  type Op = keyof typeof ops
  const choose = ({ sees }: Page): Op => {
    if (sees.kind === "blank") return "reload"
    const often: Op[] =
      sees.kind === "question"
        ? ["remove", "remove", "remove", "cancel", "cancel"]
        : sees.kind === "empty"
          ? ["press", "press", "press", "press"]
          : sees.kind === "joining"
            ? ["join", "join", "join", "join", "edit", "signOut"]
            : ["edit", "edit", "edit", "edit", "openForm", "saveForm"]
    if (sees.kind === "stay" && sees.stay.person)
      often.push("ask", "ask", "ask", "signOut", "deleteAccount")
    if (sees.kind === "stay" && sees.stay.person && random() < 0.1)
      often.push("deleteElsewhere")
    return pick([...often, "signIn", "reload", "look", "saveForm"])
  }
  /** Two pages cannot load at the same time here: they would share their code. */
  const LOADS: readonly Op[] = ["signIn", "reload", "press", "remove", "cancel"]
  const isPair = (a: Op, b: Op) =>
    a !== "ask" && b !== "ask" && !(LOADS.includes(a) && LOADS.includes(b))

  /** A page can say that it failed, and nothing can be lost or mixed up. */
  const hearFailure = (canFail: boolean) => (error: unknown) => {
    if (!canFail || (error as Error).name === "AssertionError")
      failures.push(error)
    else log.push(`      failed: ${String(error)}`)
  }

  const run = async (page: Page, name: Op, isAlone = false) => {
    // The page must then say what it could not read.
    const isRisky =
      name === "signOut" &&
      isInMemory(page) &&
      facts.kept?.person === personOf(page)
    let fault = random() < (isRisky ? 0.8 : 0.35) ? pick(FAULTS) : null
    // This one is of the whole browser.
    if (fault === "blind" && !isAlone) fault = null
    log.push(`    ${page.name} ${name} ${fault ?? ""}`)
    page.hadFault = fault !== null
    page.isBlind = fault === "blind"
    const stopped = fault && injectFault(page, fault, Math.floor(random() * 12))
    page.work = ops[name](page).catch(hearFailure(fault !== null))
    page.step = Promise.race([page.work, stopped ?? page.work])
    await page.step
    seeAgain()
    seeAgain = () => {}
    if (!page.wakeUp && !page.isDead) page.tab.onStep(null)
    if (page.wakeUp || page.isDead) log.push("      stops there")
    hearCookie()
  }

  // --- After each step -------------------------------------------------------

  const check = async (isAll = false) => {
    if (failures.length > 0) throw failures[0]
    hearCookie()
    for (const page of pages)
      if (!page.wakeUp && !page.isDead && (isAll || random() < 0.4)) {
        await look(page)
        log.push(`    (${page.name} is right: ${JSON.stringify(view(page))})`)
      }
    for (const loss of losses) loss.counted ??= loss.of.flatMap(unsentOf).length
    for (const stay of stays) {
      if (!stay.isOver) continue
      const isTold = losses.some(
        ({ of, counted }) =>
          of.includes(stay) && of.flatMap(unsentOf).length <= counted!,
      )
      if (!isTold)
        fail(
          `what ${stay.person} had is gone, and nobody said so: ${unsentOf(stay).join()}`,
        )
    }
    const all = await readTexts()
    for (const { notes, isInPage, person } of stays)
      for (const note of notes.values())
        if (isInPage && person)
          expect(all, "written in the browser").not.toContain(note)
    for (const note of refused)
      expect(all, "refused, and saved").not.toContain(note)
  }

  const wake = async (page: Page) => {
    const { answer, wakeUp } = page
    if (!answer && !wakeUp) return
    log.push(`    ${page.name} ${wakeUp ? "wakes" : "hears a late answer"}`)
    page.answer = null
    wakeUp?.()
    // The account can have left this page before the answer comes.
    await Promise.all([page.work, answer?.().catch(hearFailure(true))])
  }

  /** The clock goes on, and our server ends the sessions that are too old. */
  const passTime = (time: number) => {
    log.push(`    ${time / HOUR} hours later`)
    vi.setSystemTime(Date.now() + time)
    const isShort = facts.who && !facts.who.keep
    if (isShort || time > 30 * DAY) server.session = null
  }

  const replaceDead = async (locks: readonly string[]) => {
    for (const [i, dead] of pages.entries()) {
      if (!dead.isDead) continue
      log.push(`      ${dead.name} is closed`)
      drop(dead)
      void dead.tab.close()
      await pause(5)
      // The browser gives back what a closed page held.
      for (const lock of await heldLocks())
        if (!locks.includes(lock)) await steal(lock)
      pages[i] = await newPage(`${dead.name}'`)
    }
  }

  const step = async () => {
    steps += 1
    vi.setSystemTime(Date.now() + 1000)
    const locks = await heldLocks()
    const isAwake = ({ wakeUp }: Page) => !wakeUp
    const isNoneAwake = !pages.some(isAwake)
    for (const page of pages)
      if (isNoneAwake || random() < 0.25) await wake(page)
    await check()
    if (random() < 0.12) {
      server.isOnline = !server.isOnline
      log.push(`    online: ${server.isOnline}`)
    }
    if (random() < 0.05) passTime(random() < 0.7 ? 13 * HOUR : 31 * DAY)
    const free = pages.filter(isAwake)
    const first = pick(free)
    await look(first)
    const op = choose(first)
    const second = pick(free)
    let other: Op | null = null
    if (random() < 0.3 && second !== first) {
      await look(second)
      const chosen = choose(second)
      if (isPair(op, chosen)) other = chosen
    }
    await Promise.all([
      run(first, op, !other),
      other ? run(second, other) : undefined,
    ])
    if (failures.length > 0) throw failures[0]
    await replaceDead(locks)
    if (random() < 0.2) tellTabs()
  }

  /**
   * One student in two pages, with another box in each: the one that keeps
   * nothing must sign out of the account that it does not show. Too rare to wait
   * for it.
   */
  const openTwice = async () => {
    const person = pick(PEOPLE)
    const locks = await heldLocks()
    const [inMemory, other] = pages as [Page, Page]
    await Promise.all([wake(inMemory), wake(other)])
    for (const [page, keep] of [
      [inMemory, false],
      [other, true],
    ] as const) {
      log.push(`    ${page.name} is one of two pages of ${person}`)
      await ops.signIn(page, person, keep)
      await ops.join(page)
      await ops.edit(page)
      await check()
    }
    await run(inMemory, "signOut", true)
    await replaceDead(locks)
  }

  /** Each student comes back in a new page, finds everything, and leaves. */
  const comeBack = async (person: string) => {
    log.push(`    ${person} comes back`)
    const page = await newPage(person)
    pages.splice(0, pages.length, page)
    await ops.signIn(page, person, false)
    server.isOnline = true
    while (page.sees.kind === "question") await ops.remove(page)
    await check(true)
    if (personOf(page) !== person) fail(`${person} does not come back`)
    await ops.signOut(page)
    await ops.press(page)
    await check(true)
    await page.tab.close()
  }

  return {
    log,
    pages,
    run: async () => {
      if (random() < 0.5) {
        const note = { rawTitle: "old", customTitle: null, note: OLD_NOTE }
        localStorage.setItem(
          LEGACY_STORAGE_KEY,
          JSON.stringify({ subjects: { old: note } }),
        )
        local.notes.set("old", OLD_NOTE)
        local.all.add(OLD_NOTE)
      }
      for (const name of ["one", "two", "three"]) {
        const page = await newPage(name)
        pages.push(page)
        // The first visit of a browser that is already full.
        if (local.all.has(OLD_NOTE) && random() < 0.3) {
          const locks = await heldLocks()
          await run(page, "reload", true)
          await replaceDead(locks)
        }
      }
      if (random() < 0.3) await openTwice()
      for (let i = 0; i < STEPS; i += 1) {
        log.push(`  ${i}`)
        await step()
        await check()
      }
      server.isOnline = true
      for (const page of pages) await wake(page)
      await check(true)
      for (const { tab } of pages) await tab.close()
      for (const lock of await heldLocks()) await steal(lock)
      for (const page of pages) drop(page)
      const isFirst = (person: string) => facts.kept?.person === person
      for (const person of PEOPLE.toSorted(
        (a, b) => Number(isFirst(b)) - Number(isFirst(a)),
      ))
        await comeBack(person)
      const last = await newPage("last")
      pages.splice(0, pages.length, last)
      await check(true)
      expect(last.sees).toEqual({ kind: "stay", stay: local })
      // The last page still removes what a closed one left.
      await vi.waitFor(async () =>
        expect([...local.all]).toEqual(
          expect.arrayContaining([...(await readTexts())]),
        ),
      )
    },
  }
}

afterEach(() => {
  vi.restoreAllMocks()
  vi.useRealTimers()
})

describe("the pages and the students of one browser, at random", () => {
  it.each(SEEDS)(
    "lose and mix up nothing, seed %i",
    async (seed) => {
      installBrowserLocks()
      vi.useFakeTimers({ toFake: ["Date"], now: Date.now() })
      vi.spyOn(console, "error").mockImplementation(() => {})
      const { run, pages, log } = openModel(seed)
      try {
        await Promise.race([
          run(),
          pause(25_000).then(() => Promise.reject(new Error("It hangs"))),
        ])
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
    30_000,
  )
})
