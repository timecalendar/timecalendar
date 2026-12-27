import { expect, vi } from "vitest"
import {
  type ErrorCode,
  type Fields,
  type NetworkAnswer,
  type SignInIdentity,
  type SyncNetwork,
  SYNC_FORMAT,
} from "@timecalendar/client-core/sync"
import { compare } from "@timecalendar/client-core/sync/comparison"
import {
  createSyncClient,
  queueEdit,
} from "@timecalendar/client-core/sync/engine"
import { createMemoryStorage } from "@timecalendar/client-core/sync/testing"
import type { DeletionResult } from "@/modules/account-deletion/types/deletion"
import { makeEventData, makeSynced } from "@/modules/calendar/testing/workspace"
import type * as AccountSession from "@/modules/sync/session/accountSession"
import {
  askServer,
  emptyBrowser,
  personOf,
  removeCookie,
  server,
  signInBrowser,
} from "@/modules/sync/testing/tabs"
import {
  createModel,
  type SimulatedServer,
} from "../../../../../client-core/test/sync/simulator/server"
import type * as ServerFns from "../data/accountServerFns"
import type { Account } from "../data/accountSource"

// A browser with the whole website of the account: the storage, the engine and
// what connects them are the real ones. Our API is the model server of
// client-core, and stands behind the calls of the web server.

type Route = "sync" | "readAccount" | "startAccount" | "matchCalendars"
type Refusal = Extract<NetworkAnswer<never>, { status: "error" | "none" }>

/** With `isSpread`, a change is accepted before the page with its item (`Script`). */
export const newModel = ({ isSpread = false } = {}) =>
  createModel({
    now: Date.now,
    newId: () => crypto.randomUUID(),
    pageSize: 50,
    isSpread,
  })

/** Our API, and what the web server says of the session. */
export const world = {
  model: newModel(),
  /** The switch of the website. */
  isOn: true,
  isOffered: true,
  isAppleConfirmed: false,
  /** Every call that arrived, by its name. */
  calls: [] as string[],
  /** Says no to a call before our API hears of it. */
  refuse: (_route: string): Refusal | null => null,
  /** The edits that leave a browser do not arrive. */
  losesEdits: false,
  /** The answers to these calls are lost: our API did what they ask. */
  losing: new Set<string>(),
  /** What a deletion says, instead of deleting. */
  deletion: null as DeletionResult | null,
}

const wire = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T

async function arrive<T>(name: string, answer: () => T): Promise<T> {
  const said = await askServer(() => {
    world.calls.push(name)
    return wire(answer())
  })
  if (world.losing.delete(name)) throw new TypeError("Failed to fetch")
  return said
}

type Said<T> = { answer: T } | { error: ErrorCode }

const refused = (code: ErrorCode): Refusal => ({
  status: "error",
  code,
  retryAfter: null,
})

const askApi = <T>(
  route: Route | "signOutOthers",
  person: string,
  call: () => Said<T>,
) =>
  arrive<NetworkAnswer<T>>(route, () => {
    const now = server.session
    if (!now) return refused("UNAUTHENTICATED")
    if (personOf(now.person) !== person) return refused("OTHER_ACCOUNT")
    const said = world.refuse(route) ?? call()
    if ("status" in said) return said
    return "error" in said
      ? refused(said.error)
      : { status: "ok", answer: said.answer }
  })

export const identityOf = (name: string): SignInIdentity => ({
  person: personOf(name),
  method: "email",
  address: `${name.toLowerCase()}@example.org`,
})

type Data<Fn extends (...args: never) => unknown> = Parameters<Fn>[0] extends
  | { data: infer D }
  | undefined
  ? { data: D }
  : never

/** The web server, for the pages of this file. */
const serverFns = {
  readAccountOffer: () =>
    arrive("readAccountOffer", () => ({
      isOffered: world.isOffered,
      session: server.session
        ? {
            status: "signedIn" as const,
            identity: identityOf(server.session.person),
            isAppleConfirmed: world.isAppleConfirmed,
          }
        : { status: "signedOut" as const },
    })),
  syncFn: ({ data }: Data<typeof ServerFns.syncFn>) =>
    world.losesEdits && data.request.changes.length > 0
      ? Promise.reject(new TypeError("Failed to fetch"))
      : askApi("sync", data.person, () =>
          world.model.sync(data.person, data.request),
        ),
  readAccountFn: ({ data }: Data<typeof ServerFns.readAccountFn>) =>
    askApi("readAccount", data.person, () =>
      world.model.readAccount(data.person),
    ),
  startAccountFn: ({ data }: Data<typeof ServerFns.startAccountFn>) =>
    askApi("startAccount", data.person, () =>
      world.model.startAccount(data.person, data),
    ),
  matchCalendarsFn: ({ data }: Data<typeof ServerFns.matchCalendarsFn>) =>
    askApi("matchCalendars", data.person, () =>
      world.model.matchCalendars(data.person, data),
    ),
  signOutOthersFn: ({ data }: Data<typeof ServerFns.signOutOthersFn>) =>
    askApi("signOutOthers", data.person, () => ({
      answer: { currentSessionKept: true },
    })),
  deleteMyAccountFn: ({ data }: Data<typeof ServerFns.deleteMyAccountFn>) =>
    arrive<DeletionResult>("deleteMyAccount", () => {
      if (world.deletion) return world.deletion
      if (!server.session || personOf(server.session.person) !== data.person)
        return { status: "changed" }
      world.model.deleteAccount(data.person)
      server.session = null
      return { status: "deleted", apple: "skipped" }
    }),
  wasAccountDeletedFn: ({ data }: Data<typeof ServerFns.wasAccountDeletedFn>) =>
    arrive("wasAccountDeleted", () => ({
      isDeleted: closed.has(data.account),
    })),
  endSessionFn: ({ data }: Data<typeof ServerFns.endSessionFn>) =>
    arrive("endSession", () => {
      if (server.session && personOf(server.session.person) === data.person)
        server.session = null
      return { isEnded: true }
    }),
}

const closed = new Set<string>()
/** The student deletes the account from another device. */
export function deleteElsewhere(name: string) {
  const { answer } = world.model.readAccount(personOf(name)) as {
    answer: { account: { id: string } }
  }
  closed.add(answer.account.id)
  world.model.deleteAccount(personOf(name))
  if (server.session?.person === name) server.session = null
}

/** A school link that our server knows, and what this browser downloads of it. */
export function schoolCalendar(token: string, name: string) {
  const result = makeSynced(token, name, [makeEventData()])
  const at = "2026-12-14T08:00:00.000Z"
  world.model.addCalendar(`https://school.example.org/${token}`, {
    ...result.calendar,
    schoolId: null,
    lastUpdatedAt: at,
    createdAt: at,
  })
  return { input: { token, name }, sync: { result, syncedAt: at } }
}

/** What the account holds of one kind. */
export const inAccount = (name: string, kind: string) =>
  world.model
    .read(personOf(name))
    .filter((record) => record.kind === kind)
    .map(({ fields }) => fields as Record<string, unknown>)

/** Another device of the student changes these items of the account, by record. */
export function writeElsewhere(
  name: string,
  records: Readonly<Record<string, Fields>>,
) {
  const person = personOf(name)
  const { answer } = world.model.readAccount(person) as {
    answer: { account: { id: string } }
  }
  const { epoch, position } = world.model.getCourse(person)!
  const at = new Date().toISOString()
  const said = world.model.sync(person, {
    account: answer.account.id,
    epoch,
    position,
    sentAt: at,
    format: SYNC_FORMAT,
    changes: Object.entries(records).map(([record, set]) => ({
      id: crypto.randomUUID(),
      kind: "title" in set ? "personalEvent" : "dateMark",
      record,
      at,
      seen: position,
      set,
    })),
  })
  expect(said).toMatchObject({
    answer: { results: Object.keys(records).map(() => ({ status: "ok" })) },
  })
}

let loading: Promise<unknown> = Promise.resolve()

async function load(path: string, whileAsked?: () => void) {
  vi.resetModules()
  vi.doMock("@/modules/account/data/accountServerFns", () => serverFns)
  window.__TIMECALENDAR_ENV__ = {
    VITE_BACKEND_URL: "https://api.example.org",
    ...(world.isOn && { VITE_ACCOUNT_SIGN_IN: "on" }),
  }
  window.history.replaceState(null, "", path)
  const own = Promise.withResolvers<typeof AccountSession>()
  vi.doMock("@/modules/sync/session/loadAccountSession", () => ({
    loadAccountSession: () => own.promise,
  }))
  const [store, session, source] = await Promise.all([
    import("@/modules/calendar/store/calendarStore"),
    import("@/modules/sync/session/accountSession"),
    import("../data/accountSource"),
  ])
  if (whileAsked) {
    // Our server says who is signed in before the page knows what it shows.
    world.calls = []
    const asked = [store.openWorkspace(), source.openAccount()]
    await vi.waitFor(() => {
      if (!world.calls.includes("readAccountOffer")) throw new Error("Not yet")
    })
    whileAsked()
    own.resolve(session)
    await Promise.all(asked)
  }
  own.resolve(session)
  await store.openWorkspace()
  // Its code is loaded with the one of this page, and not of the next.
  const account = await source.openAccount()
  return { store, session, source, account }
}

export type Page = Awaited<ReturnType<typeof openPage>>
const pages: { close: () => Promise<void> }[] = []

/**
 * A page of this browser, opened at `path`. `whileAsked` runs once our server
 * said who is signed in, and before the page reads it itself.
 */
export async function openPage(path = "/app", whileAsked?: () => void) {
  const loaded = loading.then(() => load(path, whileAsked))
  loading = loaded.catch(() => undefined)
  const { store, session, source, account } = await loaded
  const page = {
    /** Null when nothing about an account may be shown. */
    found: account,
    account: account as Account,
    client: account?.client as Account["client"],
    openAgain: source.openAccount,
    actions: store.workspaceActions,
    workspace: () => store.useWorkspaceStore.getState(),
    state: () => session.useAccountSession.getState(),
    status: () => account?.client.getState().status,
    note: (rawTitle: string, note: string) =>
      store.workspaceActions.saveSubject({ rawTitle, note }),
    notes: () =>
      Object.values(store.useWorkspaceStore.getState().subjects).flatMap(
        ({ note }) => note ?? [],
      ),
    /** The student closes the tab: nothing of it runs any more. */
    close: async () => {
      session.useAccountSession.setState({ account: null })
      await store.closeWorkspace()
    },
    /** The dialog of the sign-out, up to its button. */
    signOut: async (leave: "remove" | "putBack" = "remove") => {
      const { client, session: its } = account!
      const own = await client.prepareSignOut()
      const rest = await its.readRest()
      const now = await its.endRest(rest)
      if (now) return { step: "ask" as const }
      const answer =
        leave === "remove"
          ? await client.signOut("remove", own.revision)
          : await client.putBack(own.revision)
      if (answer.step === "done") await its.end()
      return answer
    },
  }
  pages.push(page)
  return page
}

/** Comes back from the sign-in page as `name`. */
export async function signIn(name: string, keep = true, path = "/app") {
  signInBrowser(name, keep)
  return openPage(`${path}?signedIn=1`)
}

/** Signs in and joins, with the answer to the question when there is one. */
export async function openJoined(
  name: string,
  {
    keep = true,
    choice = "add",
  }: { keep?: boolean; choice?: "add" | "doNotAdd" } = {},
) {
  const page = await signIn(name, keep)
  const step = await page.account.session.join()
  if (step.step === "ask") await page.client.answerJoin(choice)
  // The page also syncs by itself then: a test begins after it.
  await page.client.syncNow()
  return page
}

/** Another device of the same student, joined, with a storage of its own. */
export async function openOtherDevice(name: string) {
  const person = personOf(name)
  const call =
    <Request, Answer>(ask: (request: Request) => Said<Answer>) =>
    (request: Request): Promise<NetworkAnswer<Answer>> => {
      const said = ask(wire(request))
      return Promise.resolve(
        "error" in said
          ? refused(said.error)
          : { status: "ok", answer: wire(said.answer) },
      )
    }
  const network: SyncNetwork = {
    sync: call((request) => world.model.sync(person, request)),
    readAccount: () => call(() => world.model.readAccount(person))(null),
    startAccount: call((request) => world.model.startAccount(person, request)),
    matchCalendars: call((request) =>
      world.model.matchCalendars(person, request),
    ),
  }
  const storage = createMemoryStorage({
    queueEdit,
    newId: () => crypto.randomUUID(),
  })
  const client = createSyncClient({
    storage,
    network,
    compare,
    platform: {
      now: Date.now,
      newId: () => crypto.randomUUID(),
      random: Math.random,
    },
    server: "https://api.example.org",
    whenDeleted: "removeData",
    format: SYNC_FORMAT,
  })
  await client.start()
  const step = await client.beginJoin(identityOf(name))
  if (step.step === "ask") await client.answerJoin("add")
  return { client, storage }
}

/** An empty browser, a new server and nobody signed in. */
export async function newWorld() {
  await Promise.all(pages.splice(0).map((page) => page.close()))
  await emptyBrowser()
  Object.assign(world, {
    model: newModel() satisfies SimulatedServer,
    isOn: true,
    isOffered: true,
    isAppleConfirmed: false,
    calls: [],
    refuse: () => null,
    losesEdits: false,
    losing: new Set<string>(),
    deletion: null,
  })
  closed.clear()
}

export { personOf, removeCookie, server, signInBrowser }
