import { create } from "zustand"
import type { SyncStorage } from "@timecalendar/client-core/sync"
import type { SignedIn } from "@/lib/session/signedIn"
import {
  emptyWorkspace,
  openOwnBackend,
} from "../../calendar/store/calendarStore"
import type { KeptAccount } from "../../calendar/store/givenToAccount"
import { LEGACY_STORAGE_KEY } from "../../calendar/store/legacyWorkspace"
import { reportStoreError } from "../../calendar/store/storeErrors"
import {
  createEmptyBackend,
  createMemoryBackend,
  type TableWrites,
  type WorkspaceBackend,
} from "../../calendar/store/workspaceBackend"
import type { Ending } from "../store/accountRows"
import {
  type AccountState,
  type AccountStore,
  isThere,
} from "../store/accountStore"
import {
  hasAccountSignal,
  isSureOfNoSignal,
  readSignedIn,
  removeSignedIn,
} from "./accountMarker"
import {
  cleanUp,
  copyToGive,
  createKept,
  createStore,
  endKept,
  findKept,
  finish,
  forgetBefore,
  type FoundAccount,
  openStore,
  readKept,
  tellPages,
} from "./keptAccount"
import { hasOtherPages, openMemoryPage, wakePages } from "./memoryPages"
import { whatToShow } from "./whatToShow"
import { hasLocks } from "./withLock"

// The account that this page shows. Its data is in a database of its own with the
// box ticked (`keptAccount.ts`). Without it, it is in memory, and nothing at all
// is written in the browser.
//
// A page shows one calendar in its whole life. `openShown` decides which one, from
// two facts of this browser: the account kept here, and the cookie that says who
// is signed in. After that `check` compares the same facts with the page. When
// this account must no longer be shown, the page empties itself for good: the
// student loads it again.

/** A page that keeps nothing is over after this time, by its own clock. */
const SHORT_SESSION_MS = 12 * 60 * 60 * 1000

/** Why this page is empty. */
export type Left = {
  because:
    | "signedOut"
    /** The box was not ticked, and the session ended by itself. */
    | "sessionOver"
    | "otherAccount"
    /** The account itself was deleted, from somewhere else. */
    | "deleted"
  /** The edits that only this page had. */
  lost: number
  /**
   * False when some data can still be in this browser, or the session open. Null
   * until a sign-out of this page knows.
   */
  isCleaned: boolean | null
}

/** What a sign-out removes from this browser, next to what this page holds. */
export type Rest = {
  /** Edits not sent of the account that this browser keeps for the student. */
  unsent: number
  /** Other pages keep edits that nobody can count. True when it is not known. */
  hasOtherTabs: boolean
  revision?: AccountState["revision"]
}

export type OpenAccount = {
  /** Of the kept account, the same in every page. In memory, of this page. */
  readonly id: string
  /** `SignInIdentity.person`. */
  readonly person: string
  /** For the engine. Finds nothing once this page is empty. */
  readonly storage: SyncStorage
  readonly isOpen: () => boolean
  /** Looks whether this account is still the one of this page. */
  readonly check: () => Promise<void>
  /** Never rejects: what cannot be read counts as other pages. */
  readonly readRest: () => Promise<Rest>
  /**
   * The student accepts to lose `confirmed`: nothing is added to it any more.
   * Resolves to what there is now when that is something else.
   */
  readonly endRest: (confirmed: Rest) => Promise<Rest | null>
  /**
   * Signs this browser out: the page is empty at once, then the data goes.
   * `tellServer` makes a request to our server, any one: the session that comes
   * without its second cookie ends there. It rejects when there is no answer.
   */
  readonly leave: (tellServer: () => Promise<void>) => Promise<void>
  /**
   * Our server refused a request with this code. `asked` is the sign-in of the
   * browser when it was made. False when the engine must not hear of it.
   */
  readonly hear: (code: string, asked: string | null) => Promise<boolean>
}

export type KeptAccountAnswer =
  /** The question is over: the page must be loaded again. */
  | { status: "done" }
  /** Nothing changed. */
  | { status: "failed" }
  /** Nothing was removed: the number is not the confirmed one any more. */
  | { status: "ask"; unsent: number | null }
  /** The removal stopped halfway: `remove` goes on with it. */
  | { status: "notCleaned" }

/** This browser keeps the account of somebody else than the person signed in. */
export type KeptAccountQuestion = {
  /** The edits that this other account does not have, null when not known. */
  readonly unsent: number | null
  /** Signs out again. The kept account stays as it is. Then load the page. */
  readonly cancel: () => Promise<void>
  /** Removes the kept account. `confirmed` is the number that was read. */
  readonly remove: (confirmed: number | null) => Promise<KeptAccountAnswer>
}

export type AccountSession = {
  /** Null when this page shows no account. */
  account: OpenAccount | null
  /** The student of `account` is signed in. Without it, its edits wait. */
  isSignedIn: boolean
  question: KeptAccountQuestion | null
  /** The page is empty and says why, until it is loaded again. */
  left: Left | null
}

const NOTHING: AccountSession = {
  account: null,
  isSignedIn: false,
  question: null,
  left: null,
}

export const useAccountSession = create<AccountSession>()(() => NOTHING)
const { setState, getState } = useAccountSession

/** Without it, this browser can only have a calendar without an account. */
export const canOpenAccount = () => hasLocks()

const readSignIn = () => readSignedIn()?.signIn ?? null

/** The account of this page, with what the engine does not need. */
type Page = {
  account: OpenAccount
  /** Null for an account in memory. */
  kept: KeptAccount | null
  store: AccountStore
  /** What this browser held was given to it, and is nowhere else. */
  hasBlock: boolean
  /** This browser opened no database for it: it can keep no account. */
  hasNoDatabase: boolean
  isShown: boolean
  /** When its student agreed to leave. What came later is another stay. */
  agreed: Moment | null
  /** Set once it is empty. `lost` are the edits that only this page had. */
  ended: (Moment & { lost: Promise<number> }) | null
}

type Moment = {
  at: string
  /** The sign-in of the student of the page, if it was there. */
  signIn: string | null
}

const momentOf = (person: string): Moment => {
  const signedIn = readSignedIn()
  return {
    at: new Date().toISOString(),
    signIn: signedIn?.person === person ? signedIn.signIn : null,
  }
}

const isOpen = ({ isShown, ended }: Page) => isShown && !ended

/** Empties the page for good, at once. */
function hide(page: Page) {
  if (page.ended) return page.ended
  const moment = page.agreed ?? momentOf(page.account.person)
  emptyWorkspace()
  setState(NOTHING)
  return (page.ended = {
    ...moment,
    // The rows of memory are still there, for this page alone.
    lost: page.kept
      ? Promise.resolve(0)
      : page.store.readState().then(({ unsent }) => unsent),
  })
}

/** What is still to do to remove an account that this page signed out. */
let unfinished: (() => Promise<unknown>) | null = null

async function empty(page: Page, because: Left["because"]) {
  if (!isOpen(page)) return
  const lost = await hide(page).lost
  // A sign-out of this page says itself how it went.
  if (!unfinished) setState({ left: { because, lost, isCleaned: true } })
}

/** Every other page looks whether its account is still the right one. */
async function tellOthers(id?: string) {
  if (hasAccountSignal()) tellPages()
  await wakePages(id).catch((error: unknown) =>
    reportStoreError("tell the pages", error),
  )
}

/** The account that this browser keeps for `person`. */
async function findTheirs(person: string) {
  const found = await findKept()
  return found?.kept.person === person ? found : null
}

/** Removes the account of a page. Each call goes on where the last one stopped. */
function removalOf(
  { account, kept, store, hasBlock, hasNoDatabase }: Page,
  at: string,
) {
  // A page that keeps nothing can be next to a kept account of the same student.
  // The one of a later sign-in is another stay, and is left alone.
  let inBrowser = kept
  // Its student can be back since: what is here is theirs again.
  const isGone = () => readSignedIn()?.person !== account.person
  return async () => {
    await tellOthers(account.id)
    if (!inBrowser) {
      const found = await readKept().catch((error: unknown) => {
        if (hasNoDatabase && isSureOfNoSignal()) return null
        throw error
      })
      if (found?.person === account.person && found.since <= at)
        inBrowser = found
    }
    const ending = inBrowser && (await endKept(inBrowser, undefined, isGone))
    if (ending) await finish(inBrowser!, ending)
    if (hasBlock && isGone() && (await store.end()) === "erase")
      window.localStorage.removeItem(LEGACY_STORAGE_KEY)
  }
}

const setCleaned = (isCleaned: Left["isCleaned"]) =>
  setState(({ left }) => ({ left: left && { ...left, isCleaned } }))

const tidyUp = () =>
  cleanUp().catch((error: unknown) => reportStoreError("clean", error))

async function goOn() {
  try {
    await unfinished?.()
    unfinished = null
  } catch (error) {
    reportStoreError("remove account", error)
  }
  void tidyUp()
  return unfinished === null
}

/** Tries again to remove what a sign-out left in this browser. */
export async function cleanLeft() {
  setCleaned(await goOn())
}

/** Signs out of this page and of this browser. */
async function end(
  page: Page,
  because: Left["because"],
  tellServer: () => Promise<void>,
) {
  const before = getState().left?.because
  // Somebody else is there: nothing of now is about the account of this page.
  if (unfinished || before === "otherAccount") return
  const ended = hide(page)
  if (ended.signIn) removeSignedIn(ended.signIn)
  const remove = removalOf(page, ended.at)
  unfinished = async () => {
    const results = await Promise.allSettled([remove(), tellServer()])
    const failed = results.find((one) => one.status === "rejected")
    if (failed) throw failed.reason
  }
  let lost = await ended.lost
  // Nobody was asked about the edits that this browser keeps for it.
  if (because === "deleted")
    lost += await findTheirs(page.account.person).then(
      (theirs) => theirs?.state?.unsent ?? 0,
      () => 0,
    )
  setState({
    left: {
      because: before === "deleted" ? before : because,
      lost,
      isCleaned: null,
    },
  })
  setCleaned(await goOn())
}

type Source = {
  id: string
  store: AccountStore
  /** Whether it is still kept here. Rejects when the browser cannot tell. */
  isKept: () => Promise<boolean>
  close?: () => void
}

/** The workspace of an account, for the screens. */
async function present(
  person: string,
  kept: KeptAccount | null,
  hasBlock: boolean,
  open: (check: () => Promise<boolean>) => Promise<Source>,
): Promise<WorkspaceBackend> {
  const openedAt = Date.now()
  const opening = readSignedIn()
  const isShort = !kept && opening?.isLong === false
  let own: Page | null = null

  const check = async () => {
    if (!own || !isOpen(own)) return
    const signedIn = readSignedIn()
    if (signedIn && signedIn.person !== person)
      return empty(own, "otherAccount")
    if (!kept && !signedIn) return empty(own, "signedOut")
    if (isShort && Date.now() - openedAt >= SHORT_SESSION_MS) {
      removeSignedIn(opening.signIn)
      return empty(own, "sessionOver")
    }
    setState({ isSignedIn: signedIn !== null })
    try {
      if (!(await isKept())) await empty(own, "signedOut")
    } catch (error) {
      // The browser cannot tell: that is not the end of the account.
      reportStoreError("check account", error)
    }
  }
  const { id, store, isKept, close } = await open(async () => {
    await check()
    return !own?.ended
  })

  const readRest = async (): Promise<Rest> => {
    try {
      const found = await findTheirs(person)
      // The engine erases the account of this page, once it is joined.
      const theirs = kept && found?.isJoined ? null : found
      const state = theirs?.state
      return {
        // Nothing was added yet to an account that is not joined.
        unsent: (theirs?.isJoined && state?.unsent) || 0,
        hasOtherTabs: state === null || (await hasOtherPages(person, id)),
        revision: state?.revision,
      }
    } catch (error) {
      reportStoreError("read the other pages", error)
      return { unsent: 0, hasOtherTabs: true }
    }
  }

  const hasNoDatabase =
    !kept &&
    (await readKept().then(
      () => false,
      () => true,
    ))
  const page: Page = {
    account: {
      id,
      person,
      storage: store.storage,
      isOpen: () => isOpen(page),
      check,
      readRest,
      endRest: async (confirmed) => {
        const agreed = momentOf(person)
        const now = await readRest()
        await check()
        // Somebody else came first, or another page signed out.
        if (!isOpen(page)) return null
        const isNew =
          (now.hasOtherTabs && !confirmed.hasOtherTabs) ||
          (now.unsent > 0 && now.revision !== confirmed.revision)
        if (isNew) return now
        const theirs = now.revision === undefined ? null : await readKept()
        const isSame = () => readSignIn() === agreed.signIn
        const isEnded =
          theirs?.person !== person ||
          (await endKept(theirs, now.revision, isSame))
        if (!isEnded) return readRest()
        // A kept account goes as it is when the engine erases it.
        if (!kept) page.agreed = agreed
        return null
      },
      leave: (tellServer) => end(page, "signedOut", tellServer),
      hear: async (code, asked) => {
        if (code === "ACCOUNT_DELETED") {
          await end(page, "deleted", () => Promise.resolve())
          return false
        }
        if (code !== "UNAUTHENTICATED" && code !== "OTHER_ACCOUNT") return true
        if (readSignIn() !== asked) {
          // It is about an older sign-in: the engine asks again.
          await check()
          return false
        }
        if (code === "OTHER_ACCOUNT") {
          await empty(page, "otherAccount")
          return false
        }
        if (asked) removeSignedIn(asked)
        if (kept) await check()
        else await empty(page, isShort ? "sessionOver" : "signedOut")
        await tellOthers(id)
        return isOpen(page)
      },
    },
    kept,
    store,
    hasBlock,
    hasNoDatabase,
    isShown: false,
    agreed: null,
    ended: null,
  }
  own = page
  let timer: ReturnType<typeof setTimeout> | undefined
  return {
    ...store.workspace,
    account: { leavesNoTrace: !kept, check },
    onShown: () => {
      page.isShown = true
      const isSignedIn = readSignedIn()?.person === person
      setState({ ...NOTHING, account: page.account, isSignedIn })
      if (isShort) timer = setTimeout(() => void check(), SHORT_SESSION_MS)
    },
    close: () => {
      clearTimeout(timer)
      page.isShown = false
      close?.()
      store.close()
    },
  }
}

/** `rows` is what the browser held, when it has no other place for it. */
const openInMemory = (
  person: string,
  keeps: "nothing" | "blocked",
  rows?: TableWrites,
) =>
  present(person, null, rows !== undefined, async (check) => {
    const { id, close } = await openMemoryPage(person, check)
    const store = createStore(createMemoryBackend(), keeps, () => void check())
    await store.begin(rows ?? new Map())
    return {
      id,
      store,
      isKept: async () => isThere((await store.readState()).status),
      close,
    }
  })

async function openKept(found: FoundAccount): Promise<WorkspaceBackend> {
  const { kept } = found
  await forgetBefore(found).catch((error: unknown) =>
    reportStoreError("clean", error),
  )
  return present(kept.person, kept, false, async (check) => {
    const store = await openStore(kept.database, () => void check())
    return {
      id: kept.database,
      store,
      isKept: async () =>
        (await readKept())?.database === kept.database &&
        isThere((await store.readState()).status),
    }
  })
}

/** The account of the person signed in, null once this browser keeps it. */
async function openNew({ person, isLong }: SignedIn) {
  if (!isLong) return openInMemory(person, "nothing")
  const local = await openOwnBackend()
  // The browser has no database at all.
  if (local.storage)
    return openInMemory(person, "blocked", await copyToGive(local))
  local.close()
  try {
    await createKept(person)
    return null
  } catch (error) {
    // There is no room for it. What this browser holds stays closed, as it is.
    reportStoreError("keep account", error)
    return openInMemory(person, "blocked")
  }
}

/** `signedIn` came, and this browser keeps the account of somebody else. */
function askAbout(
  { kept, state }: FoundAccount,
  { signIn }: SignedIn,
): KeptAccountQuestion {
  let unsent = state?.unsent ?? null
  let revision = state?.revision
  let ending: Ending | null = null

  /** What to answer before anything is ended; null once the account is. */
  const endAsRead = async (
    confirmed: number | null,
  ): Promise<KeptAccountAnswer | null> => {
    for (;;) {
      const isSame =
        readSignIn() === signIn &&
        (await readKept())?.database === kept.database
      if (!isSame) return { status: "done" }
      if (unsent !== null) {
        if (confirmed !== unsent) return { status: "ask", unsent }
        ending = await endKept(kept, revision, () => readSignIn() === signIn)
        if (ending) return null
      }
      // There are other edits, or the number can be read at last.
      const now = await findKept()
      if (!now) continue
      if (!now.state) throw new Error("The account cannot be read")
      ;({ unsent, revision } = now.state)
      if (unsent > 0) return { status: "ask", unsent }
      confirmed = unsent
    }
  }
  return {
    unsent,
    cancel: () => {
      removeSignedIn(signIn)
      return tellOthers()
    },
    remove: async (confirmed) => {
      try {
        const answer = ending ? null : await endAsRead(confirmed)
        if (answer) return answer
        await finish(kept, ending!)
        return { status: "done" }
      } catch (error) {
        reportStoreError("other account", error)
        return { status: ending ? "notCleaned" : "failed" }
      }
    },
  }
}

/** What this page shows. Rejects when the browser cannot tell. */
async function open(): Promise<WorkspaceBackend> {
  for (;;) {
    const signedIn = readSignedIn()
    const found = await findKept()
    const shown = whatToShow(
      found && { person: found.kept.person, isJoined: found.isJoined },
      signedIn?.person ?? null,
    )
    // Everything below is decided for this sign-in, and changes nothing stored
    // for another one.
    if (readSignIn() !== (signedIn?.signIn ?? null)) continue
    if (signedIn) await tellOthers()
    if (shown === "question") {
      const question = askAbout(found!, signedIn!)
      return createEmptyBackend(() => setState({ ...NOTHING, question }))
    }
    if (shown === "kept") {
      if (found!.state) return openKept(found!)
      if (!signedIn) throw new Error("The account cannot be read")
      // The account has everything but the edits not sent, which stay here.
      return openInMemory(signedIn.person, "blocked")
    }
    if (found) {
      // It was never joined, unless another page does it now.
      const ending = await endKept(found.kept, found.state!.revision)
      if (ending) await finish(found.kept, ending)
      continue
    }
    if (shown === "local") return openOwnBackend()
    const opened = await openNew(signedIn!)
    if (opened) return opened
  }
}

/** For a page that opens, once. */
export async function openShown() {
  try {
    return await open()
  } finally {
    void tidyUp()
  }
}
