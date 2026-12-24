import { create } from "zustand"
import type { SyncStorage } from "@timecalendar/client-core/sync"
import {
  forgetThisVisit,
  hideWorkspace,
  openOwnBackend,
  switchWorkspace,
  useWorkspaceStore,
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
import type { AccountState, AccountStore } from "../store/accountStore"
import { isBackFromSignIn } from "./accountMarker"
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
} from "./keptAccount"
import { endPages, hasPages, openMemoryPage } from "./memoryPages"
import { type Session, whatToShow } from "./whatToShow"
import { hasLocks } from "./withLock"

// The account that this page shows, from the sign-in to the sign-out. Its data
// is in a database of its own with the box ticked (`keptAccount.ts`). Without
// it, it is in memory, and nothing at all is written in the browser.
//
// What a page shows is decided in one place, `whatToShow`.

/** Why the page shows no account any more. */
export type LeftBecause = "signedOut" | "otherAccount"

/** `lost` counts the edits that only this page had. */
export type Left =
  | {
      because: "signedOut"
      lost: number
      /** False while some data can still be in this browser. */
      isCleaned: boolean
    }
  | { because: "otherAccount"; lost: number }

export type OpenAccount = {
  /** Of the kept account, the same in every page. In memory, of this page. */
  readonly id: string
  /** `SignInIdentity.person`. */
  readonly person: string
  /** For the engine. Finds nothing once this page no longer shows it. */
  readonly storage: SyncStorage
  readonly isOpen: () => boolean
  /** Whether a sign-out empties other pages, which keep nothing themselves. */
  readonly hasOtherTabs: () => Promise<boolean>
  /**
   * Signs this browser out, once the session is over: the page is empty at once,
   * then the data goes. What the engine ended keeps the end that it gave it.
   */
  readonly leave: () => Promise<void>
  /** Our server says that somebody else is signed in. */
  readonly giveWay: () => Promise<void>
  /** Looks whether this account is still the one of this page. */
  readonly check: () => Promise<void>
}

export type KeptAccountAnswer =
  /** The question is over: the page shows something else. */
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
  /** Ends the new session. The kept account stays as it is. */
  readonly cancel: () => Promise<KeptAccountAnswer>
  /** Removes the kept account. `confirmed` is the number that was read. */
  readonly remove: (confirmed: number | null) => Promise<KeptAccountAnswer>
}

export type AccountSession = {
  /** Null when this page shows no account. */
  account: OpenAccount | null
  question: KeptAccountQuestion | null
  /** The page is empty and says why, until `closeLeft`. */
  left: Left | null
}

const NOTHING: AccountSession = { account: null, question: null, left: null }

export const useAccountSession = create<AccountSession>()(() => NOTHING)
const { setState, getState } = useAccountSession

/** Without it, this browser can only have a calendar without an account. */
export const canOpenAccount = () => hasLocks()

/** Who is signed in on our server, in this browser. */
export type SessionSource = {
  read: () => Promise<Session>
  /** Ends the session of `person`, and of nobody else. Rejects if it cannot. */
  end: (person: string) => Promise<void>
}
let source: SessionSource | null = null
/** Our server answered once: nobody waits for the end of a sign-in any more. */
let isAnswered = false

const readSession = (): Promise<Session> =>
  (source?.read() ?? Promise.reject(new Error("No session"))).catch(
    () => ({ status: "unknown" }) as const,
  )

/** The account of this page, with what the engine does not need. */
type Page = {
  account: OpenAccount
  /** Null for an account in memory. */
  kept: KeptAccount | null
  store: AccountStore
}
let page: Page | null = null
/** The last one that was on the screens. */
let lastPage: Page | null = null

/** What is still to do to remove an account that this page signed out. */
let unfinished: (() => Promise<void>) | null = null

/** Empties the page. Nothing of its account can reach the browser after it. */
function hide(left: Left | null) {
  hideWorkspace()
  setState({ ...NOTHING, left })
}

/** The items that nobody but this page has. */
const countLost = async ({ kept, store }: Page) =>
  kept ? 0 : (await store.readState()).unsent

/** Another page ended this account: this one says so, then why. */
async function endHere(ended: Page) {
  const lost = await countLost(ended)
  if (page !== ended) return
  const left = { because: "signedOut", lost, isCleaned: true } as const
  hide(left)
  const session = await readSession()
  const isOther =
    session.status === "signedIn" && session.person !== ended.account.person
  if (isOther && getState().left === left)
    setState({ left: { because: "otherAccount", lost } })
}

/** Removes the account of a page. Each call goes on where the last one stopped. */
function removalOf({ account: { person, id }, kept, store }: Page) {
  const startedAt = new Date().toISOString()
  let ended: { kept: KeptAccount; ending: Ending } | null = null
  /** Another page can keep what this one does not. A later one stays. */
  const findTheirs = async () => {
    const found = (await findKept())?.kept
    const isTheirs = found?.person === person && found.since <= startedAt
    return isTheirs ? found : null
  }
  return async () => {
    await endPages((one) => one.person === person && one.id !== id)
    const inBrowser = kept ?? (await findTheirs())
    if (!ended && inBrowser)
      ended = { kept: inBrowser, ending: (await endKept(inBrowser))! }
    if (ended) await finish(ended.kept, ended.ending)
    if (store.storage.keeps !== "blocked") return
    if ((await store.end()) !== "erase") return
    window.localStorage.removeItem(LEGACY_STORAGE_KEY)
    forgetThisVisit()
  }
}

const tidyUp = () =>
  cleanUp().catch((error: unknown) => reportStoreError("clean", error))

/** Goes on with the removal, and says on the empty page how it went. */
const goOn = () =>
  switchWorkspace(async () => {
    let isCleaned = true
    try {
      await unfinished?.()
      unfinished = null
    } catch (error) {
      reportStoreError("remove account", error)
      isCleaned = false
    }
    hide({ because: "signedOut", lost: 0, isCleaned })
    void tidyUp()
    return null
  })

/**
 * This student has a kept account in this browser: a page that keeps nothing
 * shows it too, once everything it holds is sent.
 */
async function moveToKept(own: Page) {
  const find = async () => {
    const found = await findKept()
    const isTheirs = found?.kept.person === own.account.person
    if (!isTheirs || !found.isJoined || !found.state) return null
    const { revision, unsent } = await own.store.readState()
    return page === own && unsent === 0 ? { found, revision } : null
  }
  if (!(await find())) return
  await switchWorkspace(async () => {
    const ready = await find()
    if (!ready) return null
    const next = await openKept(ready.found)
    // An edit made meanwhile must be sent first.
    if (await own.store.end(ready.revision)) return next
    next.close()
    return null
  })
}

type Source = {
  id: string
  store: AccountStore
  /** Whether no other page ended it. */
  isThere: () => Promise<boolean>
  close?: () => void
}

/** The workspace of an account, for the screens. */
async function present(
  person: string,
  kept: KeptAccount | null,
  open: (onGone: () => void) => Promise<Source>,
): Promise<WorkspaceBackend> {
  const { id, store, isThere, close } = await open(() => void endHere(own))
  const account: OpenAccount = {
    id,
    person,
    storage: store.storage,
    isOpen: () => page === own,
    hasOtherTabs: async () =>
      (await hasPages((one) => one.person === person && one.id !== id)) ||
      (!kept && (await readKept())?.person === person),
    leave: async () => {
      // It can be over already, for example by the erasing of the engine.
      const isOver =
        lastPage === own && getState().left?.because === "signedOut"
      if (page !== own && !isOver) return
      unfinished = removalOf(own)
      hide(null)
      await goOn()
    },
    giveWay: async () => {
      const lost = await countLost(own)
      if (page !== own) return
      hide({ because: "otherAccount", lost })
      if (!kept) return
      const session = await readSession()
      if (session.status !== "unknown") await show(session)
    },
    check: async () => {
      try {
        if (page !== own) return
        if (!(await isThere())) await endHere(own)
        else if (!kept) await moveToKept(own)
      } catch (error) {
        // The browser cannot tell: that is not the end of the account.
        reportStoreError("check account", error)
      }
    },
  }
  const own: Page = { account, kept, store }
  return {
    ...store.workspace,
    account: { leavesNoTrace: !kept, check: account.check },
    onShown: () => {
      page = lastPage = own
      setState({ ...NOTHING, account })
    },
    close: () => {
      close?.()
      store.close()
      if (page !== own) return
      page = null
      setState({ account: null })
    },
  }
}

const openInMemory = (
  person: string,
  keeps: "nothing" | "blocked",
  rows: TableWrites = new Map(),
) =>
  present(person, null, async (onGone) => {
    const { id, isHeld, close } = await openMemoryPage(person, onGone)
    const store = createStore(createMemoryBackend(), keeps, onGone)
    await store.begin(rows)
    return { id, store, isThere: isHeld, close }
  })

async function openKept(found: FoundAccount): Promise<WorkspaceBackend> {
  const { kept, state } = found
  // The account has everything but the edits not sent, which stay here.
  if (!state) return openInMemory(kept.person, "blocked")
  await forgetBefore(found).catch((error: unknown) =>
    reportStoreError("clean", error),
  )
  return present(kept.person, kept, async (onGone) => {
    const store = await openStore(kept.database, onGone)
    const isThere = async () => {
      if ((await readKept())?.database !== kept.database) return false
      const { status } = await store.readState()
      return status === "open" || status === "joining"
    }
    return { id: kept.database, store, isThere }
  })
}

type SignedIn = Extract<Session, { status: "signedIn" }>

/** The account of the person signed in, null once this browser keeps it. */
async function openNew({ person, keep }: SignedIn) {
  if (!keep) return openInMemory(person, "nothing")
  const local = await openOwnBackend()
  // The browser has no database at all.
  if (local.storage)
    return openInMemory(person, "blocked", await copyToGive(local))
  local.close()
  await createKept(person)
  return null
}

/** What this page has to show, null when that is `previous`. */
async function open(
  session: Session,
  previous: WorkspaceBackend | null,
): Promise<WorkspaceBackend | null> {
  if (page && !page.kept) {
    // It may hold edits that only this page has: they wait for their owner.
    const isOther =
      session.status === "signedIn" && session.person !== page.account.person
    if (isOther) hide({ because: "otherAccount", lost: await countLost(page) })
    return null
  }
  const found = await findKept()
  const shown = whatToShow(
    found && { person: found.kept.person, isJoined: found.isJoined },
    session,
  )
  if (shown === "loading")
    return createEmptyBackend(() => setState({ ...NOTHING }))
  if (shown === "question") {
    const { person } = session as SignedIn
    const question = askAbout(found!, person)
    return createEmptyBackend(() => setState({ ...NOTHING, question }))
  }
  if (session.status === "signedIn")
    await endPages((one) => one.person !== session.person)
  if (shown === "kept")
    return page?.kept?.database === found!.kept.database
      ? null
      : openKept(found!)
  if (found) {
    // It was never joined, unless another page does it now.
    const ending = await endKept(found.kept, found.state!.revision)
    if (!ending) return open(session, previous)
    await finish(found.kept, ending)
    void tidyUp()
  }
  if (shown === "new")
    return (
      (await openNew(session as SignedIn)) ?? (await open(session, previous))
    )
  if (previous && !previous.account) return null
  const local = await openOwnBackend()
  return { ...local, onShown: () => setState({ ...NOTHING }) }
}

/**
 * Shows what goes with `session`. Rejects when it cannot be opened: the page
 * then shows what it did, or what this browser has when it showed nothing.
 */
async function show(session: Session) {
  try {
    await switchWorkspace((previous) => open(session, previous))
  } catch (error) {
    reportStoreError("open account", error)
    if (useWorkspaceStore.getState().status === "loading")
      await switchWorkspace((previous) => open({ status: "unknown" }, previous))
    void tidyUp()
    throw error
  }
}

/** `person` is signed in, and this browser keeps the account of somebody else. */
function askAbout(
  { kept, state }: FoundAccount,
  person: string,
): KeptAccountQuestion {
  let unsent = state?.unsent ?? null
  let revision: AccountState["revision"] | undefined = state?.revision
  let ending: Ending | null = null

  /** The session of the question, null when the question is no longer the same. */
  const readAgain = async () => {
    const session = await readSession()
    if (session.status !== "signedIn" && session.status !== "none")
      throw new Error("Our server does not answer")
    const isSame =
      session.status === "signedIn" &&
      session.person === person &&
      (ending !== null || (await readKept())?.database === kept.database)
    return { session, isSame }
  }
  /** False when there are other edits than those that the student read. */
  const end = async (): Promise<boolean> => {
    ending = await endKept(kept, revision)
    if (ending) return true
    const again = await findKept()
    unsent = again?.state?.unsent ?? null
    revision = again?.state?.revision
    return unsent === 0 && end()
  }
  const failed = (error: unknown): KeptAccountAnswer => {
    reportStoreError("other account", error)
    return { status: ending ? "notCleaned" : "failed" }
  }
  return {
    unsent,
    cancel: async () => {
      try {
        const { session, isSame } = await readAgain()
        if (isSame) await source!.end(person)
        await show(isSame ? { status: "none" } : session)
        return { status: "done" }
      } catch (error) {
        return failed(error)
      }
    },
    remove: async (confirmed) => {
      let session: Session
      try {
        const again = await readAgain()
        session = again.session
        if (again.isSame) {
          if (!ending && (confirmed !== unsent || !(await end())))
            return { status: "ask", unsent }
          await finish(kept, ending!)
          void tidyUp()
        }
      } catch (error) {
        return failed(error)
      }
      await show(session)
      return { status: "done" }
    },
  }
}

/** Shows what goes with the session of our server, as `given` tells it. */
export async function followSession(given: SessionSource) {
  source = given
  const session = await readSession()
  isAnswered = true
  // The student reads why the page is empty: `closeLeft` looks again.
  if (!getState().left) await show(session)
}

/** Tries again to remove what a sign-out left in this browser. */
export async function cleanLeft() {
  if (unfinished) await goOn()
}

/**
 * The student read why the page is empty: shows what this browser has. The page
 * stays empty while some data of the account can still be there, and while our
 * server does not say who the other person is.
 */
export async function closeLeft() {
  await cleanLeft()
  const { left } = getState()
  if (!left || unfinished) return
  // After a sign-out, who signs in next in another page is not known here.
  if (left.because === "signedOut") return show({ status: "unknown" })
  const session = await readSession()
  // Without an answer, the account kept here could be the one of before.
  if (session.status !== "unknown") await show(session)
}

/** For a page that opens, or hears of an account: nobody waits for our server. */
export async function openShown(previous: WorkspaceBackend | null = null) {
  const isReturning = !isAnswered && isBackFromSignIn()
  const status = isReturning ? "returning" : "unknown"
  const workspace = await open({ status }, previous)
  void tidyUp()
  return workspace
}
