import {
  type JoinStep,
  type SignInIdentity,
  type SyncClient,
  type SyncStorage,
  SYNC_FORMAT,
} from "@timecalendar/client-core/sync"
import { compare } from "@timecalendar/client-core/sync/comparison"
import { createSyncClient } from "@timecalendar/client-core/sync/engine"
import { getPublicEnv, isAccountOffered } from "@/lib/env"
import { i18n } from "@/lib/i18n"
import { readDeletionResult } from "@/modules/account-deletion/data/deletionResult"
import { onNewsAsked } from "@/modules/calendar/store/accountNews"
import { openWorkspace } from "@/modules/calendar/store/calendarStore"
import {
  failureOf,
  reportStoreError,
} from "@/modules/calendar/store/storeErrors"
import { createMemoryBackend } from "@/modules/calendar/store/workspaceBackend"
import { readSignedIn } from "@/modules/sync/session/accountMarker"
import {
  cleanLeft,
  type KeptAccountQuestion as KeptAccount,
  type OpenAccount,
  useAccountSession,
} from "@/modules/sync/session/accountSession"
import { createStore } from "@/modules/sync/session/keptAccount"
import { createSender } from "@/modules/sync/session/sender"
import { createNetwork, createSignOutOthers } from "./accountNetwork"
import { type Offer, readOffer } from "./accountOffer"
import {
  deleteMyAccountFn,
  endSessionFn,
  wasAccountDeletedFn,
} from "./accountServerFns"
import type {
  Account,
  AccountSession,
  Arrival,
  KeptAccountQuestion,
  Live,
} from "./accountSource"
import {
  hrefToApple,
  hrefToChoice,
  hrefToSignIn,
  type Return,
  takeReturn,
} from "./arrival"
import { createSyncRunner, isSyncing } from "./syncRunner"

// Joins what the screens use to what is behind them: the engine, the account of
// this page (`modules/sync`), and our web server.

/** Our API first withdraws the access at Apple. */
const DELETION_PATIENCE_MS = 75_000

const createClient = (
  storage: SyncStorage,
  network: Parameters<typeof createSyncClient>[0]["network"],
) =>
  createSyncClient({
    storage,
    network,
    compare,
    platform: {
      now: Date.now,
      newId: () => crypto.randomUUID(),
      random: Math.random,
    },
    server: getPublicEnv("VITE_BACKEND_URL"),
    whenDeleted: "removeData",
    format: SYNC_FORMAT,
  })

const { getState, subscribe } = useAccountSession
const readSignIn = () => readSignedIn()?.signIn ?? null

/** What our server said of the session, if it is still the one of this browser. */
const sessionOf = (offer: Offer | null) =>
  offer && offer.asked === readSignIn() ? offer.session : null

/** Who is signed in now. Somebody else can sign in while our server answers. */
async function readIdentity(offer: Offer | null) {
  // Without an answer of our server, another question brings none either.
  const session = sessionOf(offer) ?? sessionOf(offer && (await readOffer()))
  return session?.status === "signedIn" ? session.identity : null
}

const left: AccountSession["left"] = {
  get: () => getState().left,
  subscribe,
  clean: cleanLeft,
}

/** The question of this page, with who has just signed in. */
function questionOf(
  identity: SignInIdentity | null,
): Live<KeptAccountQuestion | null> {
  let last: { from: KeptAccount; question: KeptAccountQuestion } | null = null
  return {
    subscribe,
    get: () => {
      const { question } = getState()
      if (!question) return null
      if (last?.from !== question)
        last = { from: question, question: { ...question, identity } }
      return last.question
    },
  }
}

const signInHref: AccountSession["signInHref"] = (method, stay) =>
  hrefToSignIn(method, { stay: stay ? "1" : null, lang: i18n.language })

/** For a page without an account: the sign-in, or why the page is empty. */
function connectNothing(identity: SignInIdentity | null): Account {
  const none = () =>
    Promise.resolve({ status: "none", isOffline: false } as const)
  const { storage } = createStore(createMemoryBackend(), "device")
  // The mark waits for the page that is loaded once the question is over.
  const returned = getState().question ? null : takeReturn()
  return {
    client: createClient(storage, {
      sync: none,
      readAccount: none,
      startAccount: none,
      matchCalendars: none,
    }),
    session: {
      identity,
      arrival:
        returned?.from === "choice" ? "choose" : arrivalOf(returned?.problem),
      left,
      question: questionOf(identity),
      readRest: () =>
        Promise.resolve({
          unsent: 0,
          hasOtherTabs: false,
          hasBefore: false,
          comesBack: false,
          aside: 0,
        }),
      endRest: () => Promise.resolve(null),
      signInHref,
      signInAgainHref: (method) => signInHref(method, false),
      appleHref: hrefToApple(""),
      get choiceHref() {
        return hrefToChoice()
      },
      join: () => Promise.resolve({ step: "failed", reason: "unavailable" }),
      isFull: () => false,
      end: () => Promise.resolve(),
      signOutOthers: () => Promise.resolve(),
      deleteAccount: () => Promise.resolve("notDeleted"),
    },
  }
}

const arrivalOf = (problem?: Return["problem"]) => {
  if (!problem) return null
  return problem === "unavailable" ? "signInUnavailable" : "signInFailed"
}

/** The engine for the account of this page, and when it works. */
async function startClient(account: OpenAccount) {
  const report = (error: unknown) => {
    // Work that was still under way when the page left its account.
    if (account.isOpen()) reportStoreError("sync", error)
  }
  const { network, run } = createSender(createNetwork(account.person), account)
  let isFull = false
  const engine = createClient(
    {
      ...account.storage,
      apply: (...write) =>
        account.storage.apply(...write).catch((error: unknown) => {
          isFull = failureOf(error) === "full"
          throw error
        }),
    },
    network,
  )
  await engine.start().catch(report)

  const listeners = new Set<() => void>()
  let refused: ReturnType<SyncClient["listRefused"]> | null = null
  let offers: ReturnType<SyncClient["listOffers"]> | null = null
  /** Another page can write what the lists show, and leave the state as it is. */
  const tell = (
    knownOffers: ReturnType<SyncClient["listOffers"]> | null = null,
  ) => {
    refused = null
    offers = knownOffers
    for (const listener of listeners) listener()
  }
  const client: SyncClient = {
    ...engine,
    subscribe: (listener) => {
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
    },
    // Each item of a list asks for it.
    listRefused: () =>
      (refused ??= engine.listRefused().catch((error: unknown) => {
        refused = null
        throw error
      })),
    listOffers: () =>
      (offers ??= engine.listOffers().catch((error: unknown) => {
        offers = null
        throw error
      })),
    syncNow: () => run(engine.syncNow),
    prepareSignOut: () => run(engine.prepareSignOut),
    beginJoin: (identity) => run(() => engine.beginJoin(identity)),
    answerJoin: (choice) => run(() => engine.answerJoin(choice)),
  }
  const started = { client, isFull: () => isFull }
  // The page left this account while the engine was starting: nothing would stop what
  // follows it.
  if (getState().account !== account) return started

  const runner = createSyncRunner({
    client,
    onError: report,
    isAway: document.hidden,
  })
  const stopNews = onNewsAsked(runner.check)

  let wasSyncing = isSyncing(engine.getState().status)
  const stopState = engine.subscribe(() => {
    tell()
    const isNow = isSyncing(engine.getState().status)
    if (isNow && !wasSyncing) runner.check()
    wasSyncing = isNow
  })

  let isEdited = false
  let isReading = false
  const stopWatching = account.watch((hasEdit) => {
    isEdited ||= hasEdit
    if (isReading) return
    isReading = true
    const read = async () => {
      isReading = false
      const isEdit = isEdited
      isEdited = false
      // The engine shows its state after each read, and only then.
      const freshOffers = engine.listOffers()
      await freshOffers
      tell(freshOffers)
      if (isEdit) runner.edited()
    }
    void Promise.resolve().then(read).catch(report)
  })

  /** Only our server knows why a session ended, and it can say it later. */
  const askWhy = async () => {
    const { memory } = await account.storage.read([])
    if (!memory || getState().isSignedIn) return
    const { isDeleted } = await wasAccountDeletedFn({
      data: { account: memory.account },
    }).catch(() => ({ isDeleted: false }))
    if (isDeleted && account.isOpen() && !getState().isSignedIn)
      await account.hear("ACCOUNT_DELETED", readSignIn())
  }
  const endSession = () => void engine.sessionEnded().then(askWhy).catch(report)

  const onOnline = () => {
    runner.online()
    if (!getState().isSignedIn) void askWhy().catch(report)
  }
  const onVisible = () => (document.hidden ? runner.left() : runner.returned())
  window.addEventListener("online", onOnline)
  document.addEventListener("visibilitychange", onVisible)

  let wasSignedIn = getState().isSignedIn
  if (!wasSignedIn) endSession()
  const stopSession = subscribe(({ account: now, isSignedIn }) => {
    if (now !== account) {
      runner.stop()
      stopNews()
      stopWatching()
      stopState()
      stopSession()
      window.removeEventListener("online", onOnline)
      document.removeEventListener("visibilitychange", onVisible)
      return
    }
    if (wasSignedIn && !isSignedIn) endSession()
    wasSignedIn = isSignedIn
  })
  runner.check()
  return started
}

/** For the account of this page. */
async function connect(
  account: OpenAccount,
  first: Promise<Offer | null>,
): Promise<Account> {
  const { person, leave } = account
  const { client, isFull } = await startClient(account)
  let { identity } = account

  const learn = async (offer: Offer | null) => {
    const session = offer?.session
    if (session?.status === "signedIn" && session.identity.person === person) {
      identity = session.identity
      await account.rememberIdentity(identity)
    }
    // The cookie says that the student is signed in, and no session follows.
    if (session?.status === "signedOut" && offer?.asked)
      await account.hear("UNAUTHENTICATED", offer.asked)
  }
  const learnSafely = (offer: Offer | null) =>
    learn(offer).catch((error: unknown) => reportStoreError("identity", error))
  const learned = first.then(learnSafely)

  const join = async (): Promise<JoinStep> => {
    await learned
    if (!identity) await learnSafely(await readOffer())
    if (identity) return client.beginJoin(identity)
    // Without a session, only a new sign-in can help.
    const reason = readSignedIn() ? "unavailable" : "otherAccount"
    return { step: "failed", reason }
  }

  const readArrival = async (): Promise<Arrival | null> => {
    const returned = takeReturn()
    if (returned?.from === "appleConfirmed") {
      if (returned.problem)
        return returned.problem === "otherPerson" ? "appleOther" : "appleFailed"
      const session = sessionOf(await first)
      return session?.status === "signedIn" && session.isAppleConfirmed
        ? "appleConfirmed"
        : null
    }
    if (returned?.problem) return arrivalOf(returned.problem)
    if (!getState().isSignedIn) return null
    // Somebody signed in again since: there is nothing to choose.
    if (returned && returned.from !== "choice")
      return returned.from === "signOut" ? "signOut" : "signedIn"
    const { status } = client.getState()
    return status === "signedOut" || status === "sessionEnded" ? "back" : null
  }
  const arrival = await readArrival()

  const readAccountId = async () => {
    const { memory } = await account.storage.read([])
    if (!memory) throw new Error("The account is not joined")
    return memory.account
  }
  const signOutOthers = createSignOutOthers(person)

  return {
    client,
    session: {
      get identity() {
        return identity
      },
      arrival,
      left,
      question: questionOf(null),
      readRest: account.readRest,
      endRest: account.endRest,
      signInHref,
      signInAgainHref: (method) =>
        hrefToSignIn(method, { stay: person, lang: i18n.language }),
      get appleHref() {
        const signedIn = readSignedIn()
        return hrefToApple(signedIn?.person === person ? signedIn.signIn : "")
      },
      get choiceHref() {
        return hrefToChoice()
      },
      join,
      isFull,
      end: ({ isDeleted } = { isDeleted: false }) =>
        leave(async () => {
          const { isEnded } = await endSessionFn({ data: { person } })
          if (!isEnded) throw new Error("The session may still be open")
        }, isDeleted).catch((error: unknown) =>
          reportStoreError("leave", error),
        ),
      signOutOthers: async () => {
        const asked = readSignIn()
        const answer = await signOutOthers(await readAccountId())
        if (answer.status === "ok") return
        if (answer.status === "error") await account.hear(answer.code, asked)
        throw new Error("The other devices may still be signed in")
      },
      deleteAccount: async () => {
        const answer = await deleteMyAccountFn({
          data: { person, account: await readAccountId() },
          signal: AbortSignal.timeout(DELETION_PATIENCE_MS),
        })
        const result = readDeletionResult(answer)
        if (result.status === "deleted") return { apple: result.apple }
        // "none": our server does not find the account that this page names.
        if (result.status === "unknown" || result.status === "none")
          throw new Error("No clear answer")
        // The session may be over, or somebody else's.
        await account.check()
        // It also ends with an account that was deleted: no proof of anything.
        if (result.status === "changed") throw new Error("No clear answer")
        return "notDeleted"
      },
    },
  }
}

let connected: { account: OpenAccount; value: Promise<Account> } | null = null

/** Null when there is no account here, and none is offered. */
export async function connectAccount(
  offer: Promise<Offer | null>,
): Promise<Account | null> {
  // The page decides once whose calendar it shows.
  await openWorkspace()
  const { account, left: isLeft, question } = getState()
  // An emptied page still has the last words of its account.
  if (connected && (!account || connected.account === account))
    return connected.value
  if (account) {
    const value = connect(account, offer)
    connected = { account, value }
    return value
  }
  if (!isLeft && !question && !(isAccountOffered() && (await offer)?.isOffered))
    return null
  return connectNothing(question ? await readIdentity(await offer) : null)
}
