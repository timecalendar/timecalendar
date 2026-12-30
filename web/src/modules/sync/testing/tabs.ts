import { vi } from "vitest"
import {
  getNotInAccount,
  type NetworkAnswer,
  type SyncOperation,
  SYNC_FORMAT,
} from "@timecalendar/client-core/sync"
import { compare } from "@timecalendar/client-core/sync/comparison"
import { createSyncClient } from "@timecalendar/client-core/sync/engine"
import { PERSON_COOKIE, writeSignedIn } from "@/lib/session/signedIn"
import type * as LocalDatabase from "../../calendar/store/localDatabase"
import type { Backend } from "../../calendar/store/workspaceBackend"
import { makeEventData, makeSynced } from "../../calendar/testing/workspace"
import { ACCOUNT_STORAGE_KEY, readSignedIn } from "../session/accountMarker"
import type * as AccountSession from "../session/accountSession"
import { JOINED, offerOf } from "./memory"

const ALL = [
  "records",
  "queue",
  "memory",
  "download",
  "offers",
  "setAside",
] as const

/** The tests say "A" or "B" for a student. */
export const personOf = (name: string) =>
  name.charCodeAt(0).toString(16).padStart(32, "0")
const nameOf = (person: string) => String.fromCharCode(parseInt(person, 16))

/** Our server, with the session of this browser. */
export const server = {
  session: null as { person: string; signIn: string } | null,
  /** The students whose account is deleted. */
  deleted: new Set<string>(),
  isOnline: true,
  receive: (_person: string, _notes: string[]) => {},
}

const setCookie = (value: string, more = "") => {
  document.cookie = `${PERSON_COOKIE}=${value}; Path=/; Secure; SameSite=Lax${more}`
}
let signIns = 0
/** What the answer of our server changes in this browser after a sign-in. */
export function signInBrowser(name: string, keep = true) {
  const signIn = String((signIns += 1)).padStart(43, "0")
  const person = personOf(name)
  server.session = { person: name, signIn }
  // A student whose account was deleted gets a new one.
  server.deleted.delete(name)
  setCookie(writeSignedIn({ person, signIn, isLong: keep }))
}
/** Another page of this browser removed the cookie. */
export const removeCookie = () => setCookie("", "; Max-Age=0")

/** Any request of this browser: a session without its cookie ends there. */
export async function askServer<Answer>(
  answer: () => Answer,
  hold?: Promise<void>,
): Promise<Answer> {
  const { isOnline } = server
  if (isOnline && server.session?.signIn !== readSignedIn()?.signIn)
    server.session = null
  const said = isOnline ? answer() : null
  await hold
  if (said === null) throw new Error("Offline")
  return said
}
const visit = () => askServer(() => true).then(() => {})

/** What a page is about to do in the database: it can wait, or be refused. */
export type Step = "open" | "transaction" | "save"
type OnStep = (step: Step, database: string) => Promise<void> | void

/** The databases as one page has them, with `onStep` before all it does there. */
const watchDatabases = (onStep: OnStep) =>
  vi.doMock("../../calendar/store/localDatabase", async (importOriginal) => {
    const original = await importOriginal<typeof LocalDatabase>()
    const watched = async <Rows>(
      name: string,
      open: () => Promise<Backend<Rows>>,
    ): Promise<Backend<Rows>> => {
      await onStep("open", name)
      const backend = await open()
      return {
        ...backend,
        transaction: async (work) => {
          await onStep("transaction", name)
          return backend.transaction((tables) =>
            work({
              ...tables,
              // Nothing can wait inside a transaction.
              save: (...writes) => {
                void onStep("save", name)
                return tables.save(...writes)
              },
            }),
          )
        },
        ...(backend.readTransaction && {
          readTransaction: async (tables, work) => {
            await onStep("transaction", name)
            return backend.readTransaction!(tables, work)
          },
        }),
      }
    }
    return {
      ...original,
      openLocalDatabase: (...args: [() => void]) =>
        watched(original.DATABASE_NAME, () =>
          original.openLocalDatabase(...args),
        ),
      openDatabase: <Rows>(
        ...args: Parameters<typeof LocalDatabase.openDatabase<Rows>>
      ) => watched(args[0].name, () => original.openDatabase(...args)),
    } satisfies typeof LocalDatabase
  })

/** Two pages that load at once would share their code. */
let loading: Promise<unknown> = Promise.resolve()

async function loadPage(onStep: OnStep) {
  vi.resetModules()
  watchDatabases(onStep)
  window.__TIMECALENDAR_ENV__ = {
    ...window.__TIMECALENDAR_ENV__,
    VITE_ACCOUNT_SIGN_IN: "on",
  }
  const own = Promise.withResolvers<typeof AccountSession>()
  vi.doMock("../session/loadAccountSession", () => ({
    loadAccountSession: () => own.promise,
  }))
  const [store, session, sender, publicPage] = await Promise.all([
    import("../../calendar/store/calendarStore"),
    import("../session/accountSession"),
    import("../session/sender"),
    import("../session/publicPage"),
  ])
  own.resolve(session)
  return { store, session, sender, publicPage }
}

export type Tab = Awaited<ReturnType<typeof openTab>>

/** A page of this browser: its own code and memory, the same storage. */
export async function openTab() {
  let onStep: OnStep = () => {}
  const load = () => {
    const page = loading.then(() => loadPage((...step) => onStep(...step)))
    loading = page
    return page
  }
  let { store, session, sender, publicPage } = await load()

  const state = () => session.useAccountSession.getState()
  const account = () => state().account
  const storage = () => account()!.storage
  const apply = async (...operations: SyncOperation[]) => {
    // The account can leave this page between the two.
    const { read, apply: write } = storage()
    const { revision } = await read([])
    return write(operations, revision)
  }
  const join = async (...before: SyncOperation[]) => {
    const { read, apply: write } = storage()
    const { memory, revision } = await read([])
    // Another page answered first.
    if (memory) return "stale"
    return write([...before, { do: "remember", memory: JOINED }], revision)
  }
  /** Leaves this page for another one, in the same tab. */
  const replace = async (meanwhile = () => {}) => {
    await store.closeWorkspace()
    meanwhile()
    ;({ store, session, sender, publicPage } = await load())
    await store.openWorkspace()
  }
  /** The engine erases the account of this page, once nothing changes it. */
  const erase = async (
    { read, apply: write }: AccountSession.OpenAccount["storage"],
    isDeleted = false,
  ) => {
    for (;;) {
      const { queue, revision, memory } = await read([])
      const { count } = getNotInAccount(queue)
      if (!memory) return count
      const deleted = { ...memory, status: "deleted" } as const
      const done = await write(
        [
          { do: "erase", parts: ALL },
          ...(isDeleted ? [{ do: "remember" as const, memory: deleted }] : []),
        ],
        revision,
      )
      if (done === "applied") return count
    }
  }
  const tab = {
    state,
    account,
    storage,
    apply,
    /** Nothing waits, and a text that another device deleted is still offered. */
    keepOnlyAnOffer: async () => {
      const { queue } = await storage().read([])
      const sent = { do: "unqueue", ids: queue.map(({ id }) => id) } as const
      return apply(sent, offerOf("deleted elsewhere"))
    },
    /** The name of the student whose account is there. */
    student: () => (account() ? nameOf(account()!.person) : null),
    canOpenAccount: () => session.canOpenAccount(),
    /** Called before all that this page does in a database. */
    onStep: (next: OnStep | null) => {
      onStep = next ?? (() => {})
    },
    reload: () => replace(),
    /** The page of our server signs in, then sends back here. */
    signIn: (person: string, keep = true, onSignedIn = () => {}) =>
      replace(() => {
        signInBrowser(person, keep)
        onSignedIn()
      }),
    /** What the engine does once the student answered the question. */
    join: () => join(),
    /** The same, when the calendar of before stays out of the account. */
    joinWithoutAdding: () =>
      join(
        { do: "setAside", savedAt: new Date().toISOString() },
        { do: "erase", parts: ["records", "queue", "offers"] },
      ),
    /**
     * As the screens and the engine do. Resolves to the number of edits that the
     * student accepted to lose, and to whether other pages were announced.
     */
    signOut: async (
      onErased: (
        own: number,
        rest: AccountSession.Rest,
      ) => Promise<void> | void = () => {},
    ) => {
      const ending = account()!
      let rest = await ending.readRest()
      for (;;) {
        // The question goes with the page.
        if (!ending.isOpen()) return { confirmed: 0, hasOtherTabs: false }
        const now = await ending.endRest(rest)
        if (!now) break
        rest = now
      }
      const own = await erase(ending.storage)
      await onErased(own, rest)
      await ending.leave(visit)
      return { confirmed: own + rest.unsent, hasOtherTabs: rest.hasOtherTabs }
    },
    /** The account is deleted from this page. */
    deleteAccount: async (
      onErased: (isErased: boolean) => Promise<void> | void = () => {},
    ) => {
      const ending = account()!
      await askServer(() => {
        server.deleted.add(nameOf(ending.person))
        server.session = null
      })
      removeCookie()
      // It is deleted, whatever this browser can do.
      const isErased = await erase(ending.storage, true).then(
        () => true,
        () => false,
      )
      await onErased(isErased)
      await ending.leave(visit, true)
    },
    /** The public page deleted the account, and signed this browser out. */
    deleteOnPublicPage: async ({ person, signIn } = readSignedIn()!) => {
      server.deleted.add(nameOf(person))
      server.session = null
      removeCookie()
      await publicPage.removeDeleted(person, signIn)
    },
    /** The student comes to this page. The others can hear it here too. */
    focus: async () => {
      if (account()) await account()!.check()
      else window.dispatchEvent(new Event("focus"))
    },
    cleanLeft: () => session.cleanLeft(),
    /**
     * The button of an emptied page: it loads once all of it is cleaned. Resolves
     * to the number of lost edits that the page says then.
     */
    press: async () => {
      if (state().left?.isCleaned === false) await session.cleanLeft()
      const { left } = state()
      if (left?.isCleaned !== false) await replace()
      return left?.lost ?? 0
    },
    /** The buttons of the question; the page loads once it is over. */
    remove: async (confirmed: number | null) => {
      const answer = await state().question!.remove(confirmed)
      if (answer.status === "done") await replace()
      return answer
    },
    cancel: async (onCancelled = () => {}) => {
      await state().question!.cancel()
      onCancelled()
      await replace()
    },
    /** The student did not say yet what to do with the calendar of before. */
    isAsked: async () => (await storage().read([])).memory === null,
    /** The texts that wait to be sent. */
    waiting: async () => {
      const { queue } = await storage().read([])
      const { records } = await storage().read(queue)
      return records.map(({ fields }) => fields.note as string)
    },
    /**
     * One run of the engine. Resolves to what our server said, if it did. Its
     * answer waits for `hold`, and `onDecided` tells that it is on the way.
     */
    ask: async (hold?: Promise<void>, onDecided?: () => void) => {
      type Code = "ACCOUNT_DELETED" | "OTHER_ACCOUNT" | "UNAUTHENTICATED"
      const its = tab.student()!
      let said: Code | "accepted" | null = null
      const decide = (): Code | "accepted" => {
        const { session: now, deleted } = server
        if (!now) return "UNAUTHENTICATED"
        if (now.person !== its) return "OTHER_ACCOUNT"
        return deleted.has(its) ? "ACCOUNT_DELETED" : "accepted"
      }
      await tab.send(async (notes) => {
        try {
          said = await askServer(() => {
            const code = decide()
            if (code === "accepted") server.receive(its, notes as string[])
            onDecided?.()
            return code
          }, hold)
        } catch {
          return { status: "none", isOffline: true }
        }
        return said === "accepted"
          ? said
          : { status: "error", code: said, retryAfter: null }
      })
      return said as Code | "accepted" | null
    },
    /** Sends what waits; `answer` is what the server says to these texts. */
    send: async (
      answer: (notes: unknown[]) => Promise<NetworkAnswer<never> | "accepted">,
    ) => {
      const sending = account()!
      const none = () =>
        Promise.resolve({ status: "none", isOffline: false } as const)
      const { network, run } = sender.createSender(
        {
          sync: async (request) => {
            const { notes } = request as unknown as { notes: unknown[] }
            const said = await answer(notes)
            // The stand-in for the engine reads no more in it.
            const answered = {
              status: "ok",
              answer: undefined as never,
            } as const
            return said === "accepted" ? answered : said
          },
          readAccount: none,
          startAccount: none,
          matchCalendars: none,
        },
        sending,
      )
      await run(async () => {
        const { queue, memory: own } = await sending.storage.read([])
        const { records } = await sending.storage.read(queue)
        const notes = records.map(({ fields }) => fields.note)
        const request = { account: own?.account, notes }
        const { status } = await network.sync(request as never)
        if (status !== "ok") return
        // An edit made meanwhile is sent next time.
        const { revision, queue: now, memory } = await sending.storage.read([])
        if (!memory) return
        const isSent = (row: (typeof queue)[number]) =>
          queue.some((sent) => JSON.stringify(sent) === JSON.stringify(row))
        const ids = now.filter(isSent).map(({ id }) => id)
        await sending.storage.apply([{ do: "unqueue", ids }], revision)
      })
    },
    actions: () => store.workspaceActions,
    addCalendar: (token: string, name: string) =>
      store.workspaceActions.addCalendar(
        { token, name },
        {
          result: makeSynced(token, name, [makeEventData()]),
          syncedAt: "2026-12-14T08:00:00.000Z",
        },
      ),
    note: (rawTitle: string, note: string) =>
      store.workspaceActions.saveSubject({ rawTitle, note }),
    workspace: () => store.useWorkspaceStore.getState(),
    /** What the student sees, once every edit under way is shown. */
    notes: async () => {
      await store.openWorkspace()
      await new Promise((resolve) => setTimeout(resolve, 5))
      return Object.values(store.useWorkspaceStore.getState().subjects)
        .flatMap(({ note }) => note ?? [])
        .toSorted((a, b) => (a < b ? -1 : 1))
    },
    calendars: () =>
      store.useWorkspaceStore.getState().calendars.map(({ name }) => name),
    close: () => store.closeWorkspace(),
  }
  await store.openWorkspace()
  return tab
}

/** Stops a page before a step of its own, until `wake`. */
export const sleepAt = (
  tab: Tab,
  when: (step: Step, name: string) => boolean,
) => {
  const asleep = Promise.withResolvers<void>()
  const { promise, resolve } = Promise.withResolvers<void>()
  tab.onStep((step, name) => {
    if (!when(step, name)) return
    tab.onStep(null)
    asleep.resolve()
    return promise
  })
  return { asleep: asleep.promise, wake: resolve }
}

const later = () =>
  Promise.resolve({ status: "none", isOffline: false } as const)

/** The real engine, on the account of a page. It asks nobody anything. */
export const engineOf = (
  tab: Tab,
  more: Partial<Parameters<typeof createSyncClient>[0]> = {},
) =>
  createSyncClient({
    storage: tab.storage(),
    whenDeleted: "removeData",
    format: SYNC_FORMAT,
    platform: {
      now: Date.now,
      newId: () => crypto.randomUUID(),
      random: Math.random,
    },
    server: JOINED.server,
    compare,
    network: {
      sync: later,
      readAccount: later,
      startAccount: later,
      matchCalendars: later,
    },
    ...more,
  })

/** Every page hears that another one changed the account. */
export const tellTabs = () =>
  window.dispatchEvent(
    new StorageEvent("storage", { key: ACCOUNT_STORAGE_KEY }),
  )
/** Every page is shown again after a sleep: nobody told it anything. */
export const wakeTabs = () => window.dispatchEvent(new Event("pageshow"))

const channels = new Set<BroadcastChannel>()
/** A page leaves its channel open until it is closed, and none is closed here. */
globalThis.BroadcastChannel = class extends BroadcastChannel {
  constructor(name: string) {
    super(name)
    channels.add(this)
  }
}

/** An empty browser, where nobody is signed in. Every page must be closed. */
export async function emptyBrowser() {
  for (const channel of channels) channel.close()
  channels.clear()
  server.session = null
  server.deleted.clear()
  server.isOnline = true
  removeCookie()
  localStorage.clear()
  for (const { name } of await indexedDB.databases())
    await new Promise((resolve) => {
      indexedDB.deleteDatabase(name!).addEventListener("success", resolve)
    })
}
