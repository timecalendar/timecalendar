import { create } from "zustand"
import type {
  SignInIdentity,
  SyncOperation,
  SyncStorage,
} from "@timecalendar/client-core/sync"
import { isAccountOffered } from "@/lib/env"
import type { SignedIn } from "@/lib/session/signedIn"
import {
  emptyWorkspace,
  openOwnBackend,
} from "../../calendar/store/calendarStore"
import type { KeptAccount } from "../../calendar/store/givenToAccount"
import { LEGACY_STORAGE_KEY } from "../../calendar/store/legacyWorkspace"
import { failureOf, reportStoreError } from "../../calendar/store/storeErrors"
import {
  createEmptyBackend,
  createMemoryBackend,
  type TableWrites,
  type WorkspaceBackend,
} from "../../calendar/store/workspaceBackend"
import { isWholeErase } from "../store/accountOperations"
import { isSame } from "../store/accountRows"
import {
  type AccountState,
  type AccountStore,
  type AccountSummary,
  type Ended,
  isThere,
} from "../store/accountStore"
import {
  hasAccountSignal,
  isSureOfNoSignal,
  readSignedIn,
  removeSignedIn,
} from "./accountMarker"
import { type DeletionNews, hearDeletions, tellDeletion } from "./deletionNews"
import {
  cleanUp,
  copyToGive,
  createKept,
  createStore,
  endKept,
  findKept,
  findKeptForOpen,
  finish,
  forgetBefore,
  isOld,
  type FoundAccount,
  NotFinishedError,
  openStore,
  readBefore,
  readKept,
  rememberIdentity,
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
  /** The edits that went without a question, as far as this page knows. */
  lost: number
  /**
   * False when some data can still be in this browser, or the session open. Null
   * until a sign-out of this page knows.
   */
  isCleaned: boolean | null
  /**
   * All of it is gone from this browser. When `isCleaned` is false, only our
   * server does not know yet: the next page that loads tells it.
   */
  isRemovedHere?: boolean
  /** Why `isCleaned` is false: the browser has no room for what comes back. */
  isFull?: boolean
  /** The calendar of before the account is there, for the next visit. */
  hasBefore?: boolean
}

/** What a sign-out removes from this browser, next to what this page holds. */
export type Rest = {
  /** Edits not sent of the account that this browser keeps for the student. */
  unsent: number
  /** Other pages keep edits that nobody can count. True when it is not known. */
  hasOtherTabs: boolean
  /**
   * What was set aside can come back: the calendar of before, or the copy. True
   * when the browser could not read it.
   */
  hasBefore: boolean
  /**
   * The calendar of before returns by itself once the account leaves, and there
   * is no copy of the account to put back instead. False when it is not known.
   */
  comesBack: boolean
  /** Items that only the copy set aside has. They do not come back by themselves. */
  aside: number
  /** Which edits this page has, at one revision. Not set when it is not known. */
  own?: Pick<AccountState, "revision" | "losing">
  /**
   * The account kept for the student, as it was read: a sign-out ends this one,
   * with these edits, and no other. Null without one, not set when the browser
   * could not read it.
   */
  theirs?: FoundAccount | null
}

export type OpenAccount = {
  /** Of the kept account, the same in every page. In memory, of this page. */
  readonly id: string
  /** `SignInIdentity.person`. */
  readonly person: string
  /** Who that is, as this browser knew it when the page opened. */
  readonly identity: SignInIdentity | null
  /** Keeps it for a visit without network. Nothing is written in memory. */
  readonly rememberIdentity: (identity: SignInIdentity) => Promise<void>
  /** For the engine. Finds nothing once this page is empty. */
  readonly storage: SyncStorage
  readonly isOpen: () => boolean
  /** `AccountStore.watch`. */
  readonly watch: AccountStore["watch"]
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
   * Without `endRest` before it, a sign-in was cancelled: nothing changes for an
   * account that is already joined. `isDeleted`: our server deleted the account.
   *
   * Signs this browser out: the page is empty at once, then the data goes.
   * `tellServer` makes a request to our server, any one: the session that comes
   * without its second cookie ends there. It rejects when there is no answer.
   */
  readonly leave: (
    tellServer: () => Promise<void>,
    isDeleted?: boolean,
  ) => Promise<void>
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
  /** The last sign-in of its student that this page saw. */
  signIn: string | null
  isDeleted: boolean
  /** The edits of the kept account that went without a question. */
  unasked: number
  /** Set once its student agreed to sign out, with what that may remove. */
  agreed: (Moment & Pick<Rest, "theirs">) | null
  /** Set once it is empty. `lost` are the edits that only this page had. */
  ended: (Moment & { lost: Promise<number> }) | null
}

type Moment = {
  /** What came later is another stay. */
  at: string
  /** The sign-in that ends then, if there is one. */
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
function hide(page: Page, moment: Moment) {
  if (page.ended) return page.ended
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

/** Rejects when the browser keeps `signIn`: this is no sign-out then. */
const dropSignedIn = (signIn: string | null) =>
  signIn === null || removeSignedIn(signIn)
    ? Promise.resolve()
    : Promise.reject(new Error("The student is still signed in"))

/** `over` is the sign-in that ends with this page. */
async function empty(
  page: Page,
  because: Left["because"],
  over: string | null = null,
) {
  const isCleaned = over === null || removeSignedIn(over)
  if (!isOpen(page)) return
  const at = new Date().toISOString()
  const lost = await hide(page, { at, signIn: over }).lost
  // A sign-out of this page says itself how it went.
  if (unfinished) return
  if (!isCleaned) unfinished = () => dropSignedIn(over)
  setState({ left: { because, lost, isCleaned } })
  if (page.isDeleted) sayDeleted(page, lost)
  await readWhatIsNext()
}

/** `own` are the edits that only this page had. */
const sayDeleted = ({ unasked }: Page, own: number) =>
  setState(({ left }) => ({
    left:
      left && left.because !== "otherAccount"
        ? { ...left, because: "deleted", lost: own + unasked }
        : left,
  }))

const addUnasked = (page: Page, unsent: number) => {
  // Several pages can count the same account.
  page.unasked = Math.max(page.unasked, unsent)
}

/** Another page heard that an account was deleted. */
async function hearDeletion(page: Page, news: DeletionNews) {
  // A sign-out of this page says itself how it went.
  if (page.agreed) return
  if (isOpen(page)) seeSignIn(page)
  const isOfPage =
    news.database === page.account.id ||
    (news.signIn !== null && news.signIn === page.signIn)
  if (!isOfPage) return
  page.isDeleted = true
  addUnasked(page, news.lost)
  if (isOpen(page)) await empty(page, "deleted")
  else if (page.ended) sayDeleted(page, await page.ended.lost)
  if (news.isCleaned !== false || !page.ended || unfinished) return
  if (getState().left?.because !== "deleted") return
  const { at, lost } = page.ended
  const remove = removalOf(page, at, null, (more) => addUnasked(page, more))
  unfinished = async () => {
    await remove()
    sayDeleted(page, await lost)
  }
  setState(({ left }) => ({ left: left && { ...left, isCleaned: false } }))
}

function seeSignIn(page: Page) {
  const signedIn = readSignedIn()
  if (signedIn?.person === page.account.person) page.signIn = signedIn.signIn
}

/** Every other page looks whether its account is still the right one. */
async function tellOthers(id?: string) {
  if (hasAccountSignal()) tellPages()
  await wakePages(id).catch((error: unknown) =>
    reportStoreError("tell the pages", error),
  )
}

/** The account that this browser keeps for the student of a page. */
async function findTheirs({ account, hasNoDatabase }: Page) {
  const found = await findKept(() => hasNoDatabase && isSureOfNoSignal())
  return found?.kept.person === account.person ? found : null
}

/**
 * Removes the account of a page. Each call goes on where the last one stopped.
 * Without `agreed`, a sign-in was cancelled or the account is deleted: `tell`
 * then gets the number of edits that go with it, which were in no question, and
 * the database where they were.
 */
function removalOf(
  page: Page,
  at: string,
  agreed: Page["agreed"],
  tell: (unsent: number, database: string) => void,
) {
  const { account, kept, store, hasBlock } = page
  // Its student can be back since: what is here is theirs again.
  const isGone = () => readSignedIn()?.person !== account.person
  let theirs = agreed?.theirs
  let removing: { kept: KeptAccount; ended: Ended } | null = null

  const remove = async (
    one: KeptAccount,
    revision?: Parameters<typeof endKept>[1],
  ) => {
    const ended = await endKept(one, revision, isGone)
    if (ended) removing = { kept: one, ended }
    if (ended && !agreed) tell(ended.unsent, one.database)
  }
  const endTheirs = async () => {
    if (!agreed) {
      if (kept) return remove(kept)
      // Cancelled: this page only had a copy of the calendar of before.
      if ((await store.readStatus()) === "joining") return
      const found = await findTheirs(page)
      if (found && found.kept.since <= at) await remove(found.kept)
      return
    }
    if (theirs === undefined) {
      const found = await findTheirs(page)
      if (found && !found.state) throw new Error("The account cannot be read")
      const isNew = found && found.kept.since > at
      theirs = isNew || found?.state?.unsent ? null : found
      // The student was not told of these edits. Loaded again, a page shows them.
      if (found && !isNew && !theirs) throw new Error("There are other edits")
    }
    if (theirs) await remove(theirs.kept, theirs.state!.revision)
  }
  return async () => {
    await tellOthers(account.id)
    if (!removing) await endTheirs()
    if (removing) await finish(removing.kept, removing.ended.ending)
    if (hasBlock && isGone() && (await store.end())?.ending === "erase")
      window.localStorage.removeItem(LEGACY_STORAGE_KEY)
  }
}

/** Whether the next visit shows the calendar of before. */
async function readWhatIsNext() {
  const { isEmpty, isOpen } = await readBefore().catch(() => ({
    isEmpty: true,
    isOpen: false,
  }))
  const hasBefore = isOpen && !isEmpty
  setState(({ left }) => ({ left: left && { ...left, hasBefore } }))
}

const tidyUp = () =>
  cleanUp().catch((error: unknown) => reportStoreError("clean", error))

/** Tries, or tries again, to remove what a sign-out left in this browser. */
export async function cleanLeft() {
  let isFull = false
  try {
    await unfinished?.()
    unfinished = null
  } catch (error) {
    reportStoreError("remove account", error)
    isFull = failureOf(error) === "full"
  }
  void tidyUp()
  const isCleaned = unfinished === null
  setState(({ left }) => ({ left: left && { ...left, isCleaned, isFull } }))
}

/**
 * Ends an account that waits for the answer of its student. False when it is
 * joined: another page had the answer first, or our server lost what it had.
 */
async function endJoining({ kept, store }: Page) {
  for (;;) {
    const { status, revision } = await store.readState()
    if (status === "open") return false
    // In memory, no other page has it.
    if (!kept || status !== "joining") return true
    if (await endKept(kept, revision)) return true
  }
}

/** Signs out of this page and of this browser. */
async function end(
  page: Page,
  because: "signedOut" | "deleted",
  tellServer: () => Promise<void>,
  moment = page.agreed ?? page.ended ?? momentOf(page.account.person),
) {
  const before = getState().left?.because
  // Somebody else is there: nothing of now is about the account of this page.
  if (unfinished || before === "otherAccount") return
  const { at, signIn } = moment
  const { lost } = hide(page, { at, signIn })
  const isDeleted = because === "deleted"
  let news: DeletionNews = { signIn, database: null, lost: 0 }
  const agreed = isDeleted ? null : page.agreed
  if (isDeleted) {
    page.isDeleted = true
    // Before they find the account gone.
    tellDeletion(news)
  }
  const remove = removalOf(page, at, agreed, (unsent, database) => {
    addUnasked(page, unsent)
    news = { signIn, database, lost: unsent }
    if (isDeleted) tellDeletion(news)
  })
  unfinished = async () => {
    const results = await Promise.allSettled([
      // First: our server ends the session that comes without this cookie.
      dropSignedIn(signIn),
      remove(),
      tellServer(),
    ])
    const own = await lost
    const [signedOut, removed] = results
    if (isDeleted && removed.status === "rejected")
      tellDeletion({ ...news, isCleaned: false })
    const isRemovedHere =
      signedOut.status === "fulfilled" && removed.status === "fulfilled"
    setState(({ left }) => ({
      left: left && { ...left, lost: own + page.unasked, isRemovedHere },
    }))
    await readWhatIsNext()
    const failed = results.find((one) => one.status === "rejected")
    if (failed) throw failed.reason
  }
  if (signIn) removeSignedIn(signIn)
  setState({
    left: {
      because: before === "deleted" ? before : because,
      lost: (await lost) + page.unasked,
      isCleaned: null,
    },
  })
  await cleanLeft()
}

/** The engine erases the account of this page itself, once it is joined. */
const isErasedByEngine = ({ kept }: Page, theirs: FoundAccount) =>
  kept !== null && theirs.isJoined

/** What becomes of the calendar of before, and of the copy, at a sign-out. */
async function readAsideOf(
  { kept, hasBlock }: Page,
  own: AccountState | undefined,
): Promise<Pick<Rest, "hasBefore" | "comesBack">> {
  // A page in memory writes nothing in this browser: its copy goes with it.
  const hasCopy = kept !== null && !!own?.hasOwnCopy
  const before = await readBefore().catch(() => null)
  // Nothing proves that it returns, so the student can still ask for it. In
  // memory, a copy of the account itself is not what would come back.
  if (!before || !own)
    return {
      hasBefore: kept !== null || (hasBlock && !own?.hasOwnCopy),
      comesBack: false,
    }
  // It was given to the account, or never left its place.
  const returns =
    kept || hasBlock
      ? own.isNotAdded && !(kept && isOld(kept, own))
      : before.isOpen
  return {
    hasBefore: hasCopy || (!own.hasOwnCopy && !before.isEmpty),
    comesBack: !hasCopy && !before.isEmpty && returns,
  }
}

/** `OpenAccount.readRest`. */
async function readRest(page: Page): Promise<Rest> {
  const { account, store } = page
  const own = await store.readState().catch(() => undefined)
  const aside = own?.aside ?? 0
  const before = await readAsideOf(page, own)
  try {
    const theirs = await findTheirs(page)
    const isNext = theirs !== null && !isErasedByEngine(page, theirs)
    return {
      // Nothing was added yet to an account that is not joined.
      unsent: (isNext && theirs.isJoined && theirs.state?.unsent) || 0,
      hasOtherTabs:
        (isNext && !theirs.state) ||
        (await hasOtherPages(account.person, account.id)),
      ...before,
      aside,
      own,
      ...(theirs?.state !== null && { theirs }),
    }
  } catch (error) {
    reportStoreError("read the other pages", error)
    return { unsent: 0, hasOtherTabs: true, ...before, aside, own }
  }
}

/** `OpenAccount.leave`. */
async function leave(
  page: Page,
  tellServer: () => Promise<void>,
  isDeleted = false,
) {
  if (isDeleted) return end(page, "deleted", tellServer)
  if (page.agreed || !isOpen(page)) return end(page, "signedOut", tellServer)
  // Other pages empty this one as soon as the account ends.
  const moment = momentOf(page.account.person)
  const isEnded = await endJoining(page).catch(async (error: unknown) => {
    // Nobody can read what is here, and the student must not stay signed in. Not
    // `end`: another page may have joined the account that it would remove.
    await empty(page, "signedOut", moment.signIn)
    throw error
  })
  if (isEnded) await end(page, "signedOut", tellServer, moment)
}

type Source = {
  id: string
  store: AccountStore
  /** Whether it is still kept here. Rejects when the browser cannot tell. */
  isKept: () => Promise<boolean>
  close?: () => void
}

/** The last write of an engine: after it, there is nothing of the account. */
const isEnd = (operation: SyncOperation) =>
  operation.do === "putBack" || isWholeErase(operation)

/** A page can close right after that write: nobody is signed in by then. */
const signingOut = (
  storage: SyncStorage,
  leaving: () => Moment | null,
): SyncStorage => ({
  ...storage,
  apply: async (operations, revision) => {
    const signIn = operations.some(isEnd) ? leaving()?.signIn : null
    const written = await storage.apply(operations, revision)
    if (signIn && written === "applied") removeSignedIn(signIn)
    return written
  },
})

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
      return empty(own, "sessionOver", opening.signIn)
    }
    seeSignIn(own)
    setState({ isSignedIn: signedIn !== null })
    try {
      if (!(await isKept())) await empty(own, "signedOut")
    } catch (error) {
      // The browser cannot tell: that is not the end of the account. A page that
      // ended meanwhile closed the database under this question.
      if (isOpen(own)) reportStoreError("check account", error)
    }
  }
  const { id, store, isKept, close } = await open(async () => {
    await check()
    return !own?.ended
  })

  const hasNoDatabase =
    !kept &&
    (await readKept().then(
      () => false,
      () => true,
    ))
  let savedIdentity = kept?.identity
  const page: Page = {
    account: {
      id,
      person,
      identity: kept?.identity ?? null,
      rememberIdentity: async (identity) => {
        if (!kept || isSame(savedIdentity, identity)) return
        await rememberIdentity(kept.database, identity)
        savedIdentity = identity
      },
      storage: signingOut(store.storage, () =>
        page.agreed || !isOpen(page) ? page.agreed : momentOf(person),
      ),
      isOpen: () => isOpen(page),
      watch: store.watch,
      check,
      readRest: () => readRest(page),
      endRest: async (confirmed) => {
        const agreed = momentOf(person)
        // What came once this page was empty is in no question of its own.
        if (!isOpen(page)) agreed.signIn = null
        const now = await readRest(page)
        await check()
        // Somebody else came first, or another page signed out: what is kept
        // here now is not of this page.
        if (!isOpen(page)) {
          page.agreed ??= { ...agreed, theirs: null }
          return null
        }
        const { theirs } = now
        const isOther =
          theirs?.kept.database !== confirmed.theirs?.kept.database ||
          theirs?.state!.losing !== confirmed.theirs?.state!.losing
        const isNew =
          (now.hasOtherTabs && !confirmed.hasOtherTabs) ||
          (now.unsent > 0 && isOther) ||
          now.aside > confirmed.aside ||
          (theirs === undefined && confirmed.theirs !== undefined)
        if (isNew) return now
        const isSame = () => readSignIn() === agreed.signIn
        const isEnded =
          !theirs ||
          isErasedByEngine(page, theirs) ||
          (await endKept(theirs.kept, theirs.state!.revision, isSame))
        if (!isEnded) return readRest(page)
        page.agreed = { ...agreed, theirs }
        return null
      },
      leave: (...how) => leave(page, ...how),
      hear: async (code, asked) => {
        const isDeleted = code === "ACCOUNT_DELETED"
        const isOver = code === "UNAUTHENTICATED" || code === "OTHER_ACCOUNT"
        if (!isDeleted && !isOver) return true
        if (readSignIn() !== asked) {
          // It is about an older sign-in: the engine asks again.
          await check()
          return false
        }
        if (isDeleted) {
          await end(page, "deleted", () => Promise.resolve())
          return false
        }
        if (code === "OTHER_ACCOUNT") {
          await empty(page, "otherAccount")
          return false
        }
        if (!kept)
          await empty(page, isShort ? "sessionOver" : "signedOut", asked)
        else {
          if (asked) removeSignedIn(asked)
          await check()
        }
        await tellOthers(id)
        return isOpen(page)
      },
    },
    kept,
    store,
    hasBlock,
    hasNoDatabase,
    isShown: false,
    signIn: opening?.person === person ? opening.signIn : null,
    isDeleted: false,
    unasked: 0,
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
      hearDeletions((news) => void hearDeletion(page, news))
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
      isKept: async () => isThere(await store.readStatus()),
      close,
    }
  })

async function openKept(found: {
  kept: KeptAccount
  isJoined: boolean
  state: AccountSummary | null
}): Promise<WorkspaceBackend> {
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
        isThere(await store.readStatus()),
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

/**
 * `signedIn` came, and this browser keeps the account of somebody else. The page
 * has this question alone, for as long as it is about what is here.
 */
function askAbout(
  { kept, state }: FoundAccount,
  { signIn }: SignedIn,
): WorkspaceBackend {
  let unsent = state?.unsent ?? null
  let revision = state?.revision
  let ended: Ended | null = null

  /** The student is still signed in, and this browser keeps that account. */
  const isAsked = async () =>
    readSignIn() === signIn &&
    (await readKept())?.database === kept.database &&
    // Another page can sign out meanwhile.
    readSignIn() === signIn

  /** What to answer before anything is ended; null once the account is. */
  const endAsRead = async (
    confirmed: number | null,
  ): Promise<KeptAccountAnswer | null> => {
    for (;;) {
      if (!(await isAsked())) return { status: "done" }
      if (unsent !== null) {
        if (confirmed !== unsent) return { status: "ask", unsent }
        ended = await endKept(kept, revision, () => readSignIn() === signIn)
        if (ended) return null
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
  const question: KeptAccountQuestion = {
    unsent,
    cancel: async () => {
      // An answer to an old question signs nobody out.
      if (!ended && !(await isAsked())) return
      await dropSignedIn(signIn)
      await tellOthers()
    },
    remove: async (confirmed) => {
      try {
        const answer = ended ? null : await endAsRead(confirmed)
        if (answer) return answer
        await finish(kept, ended!.ending)
        return { status: "done" }
      } catch (error) {
        reportStoreError("other account", error)
        return { status: ended ? "notCleaned" : "failed" }
      }
    },
  }
  /** Leaves the screen, with the name on it, once it is about nothing of now. */
  const check = async () => {
    // Its own removal is not finished: it can still be tried again.
    if (ended || getState().question !== question) return
    try {
      if (await isAsked()) return
    } catch (error) {
      return reportStoreError("check question", error)
    }
    if (ended || getState().question !== question) return
    const because = readSignIn() === null ? "signedOut" : "otherAccount"
    setState({ ...NOTHING, left: { because, lost: 0, isCleaned: true } })
  }
  return createEmptyBackend({
    onShown: () => setState({ ...NOTHING, question }),
    check,
  })
}

/** What this page shows. Rejects when the browser cannot tell. */
async function open(): Promise<WorkspaceBackend> {
  for (;;) {
    const signedIn = readSignedIn()
    const found = await findKeptForOpen(signedIn?.person ?? null)
    const shown = whatToShow(
      found && { person: found.kept.person, isJoined: found.isJoined },
      signedIn?.person ?? null,
    )
    const isOffered = isAccountOffered()
    // Everything below is decided for this sign-in, and changes nothing stored
    // for another one.
    if (readSignIn() !== (signedIn?.signIn ?? null)) continue
    if (signedIn) await tellOthers()
    if (shown === "question")
      // Without the screens of the account nobody can answer: it shows nothing.
      return isOffered
        ? askAbout(
            {
              kept: found!.kept,
              isJoined: found!.isJoined,
              state: found!.state,
            },
            signedIn!,
          )
        : createEmptyBackend()
    if (shown === "kept") {
      if (found!.summary)
        return openKept({
          kept: found!.kept,
          isJoined: found!.isJoined,
          state: found!.summary,
        })
      if (!signedIn) throw new Error("The account cannot be read")
      // The account has everything but the edits not sent, which stay here.
      return openInMemory(signedIn.person, "blocked")
    }
    if (found) {
      // It was never joined, unless another page does it now.
      const ended = await endKept(found.kept, found.summary!.revision)
      if (ended) await finish(found.kept, ended.ending)
      continue
    }
    if (shown === "local" || !isOffered) return openOwnBackend()
    const opened = await openNew(signedIn!)
    if (opened) return opened
  }
}

/** A sign-out that cannot end here says so: no page waits for ever for it. */
function openUnfinished(error: NotFinishedError) {
  reportStoreError("remove account", error)
  unfinished = async () => {
    await findKept()
    await readWhatIsNext()
  }
  const isFull = failureOf(error) === "full"
  const isOther = (readSignedIn()?.person ?? error.person) !== error.person
  const because = isOther ? "otherAccount" : "signedOut"
  const left: Left = { because, lost: 0, isCleaned: false, isFull }
  return createEmptyBackend({ onShown: () => setState({ ...NOTHING, left }) })
}

/** For a page that opens, once. */
export async function openShown() {
  try {
    return await open()
  } catch (error) {
    if (error instanceof NotFinishedError) return openUnfinished(error)
    throw error
  } finally {
    void tidyUp()
  }
}
