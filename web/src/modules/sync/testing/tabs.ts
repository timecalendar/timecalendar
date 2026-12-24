import { vi } from "vitest"
import {
  getNotInAccount,
  type NetworkAnswer,
  type SyncOperation,
} from "@timecalendar/client-core/sync"
import type * as LocalDatabase from "../../calendar/store/localDatabase"
import type { Backend } from "../../calendar/store/workspaceBackend"
import { makeEventData, makeSynced } from "../../calendar/testing/workspace"
import { ACCOUNT_STORAGE_KEY } from "../session/accountMarker"
import type { SessionSource } from "../session/accountSession"
import type { Session } from "../session/whatToShow"
import { JOINED } from "./memory"
import { queueEdit } from "./queueEdit"

const ALL = [
  "records",
  "queue",
  "memory",
  "download",
  "offers",
  "setAside",
] as const

/** Who is signed in on our server in this browser. "unknown" is offline. */
export const server: { session: Session } = { session: { status: "none" } }

const source: SessionSource = {
  read: () =>
    server.session.status === "unknown"
      ? Promise.reject(new Error("Offline"))
      : Promise.resolve(server.session),
  end: (person) => {
    const { session } = server
    if (session.status === "unknown")
      return Promise.reject(new Error("Offline"))
    if (session.status === "signedIn" && session.person === person)
      server.session = { status: "none" }
    return Promise.resolve()
  },
}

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

async function loadPage(onStep: OnStep, { isBack }: { isBack: boolean }) {
  vi.resetModules()
  watchDatabases(onStep)
  window.__TIMECALENDAR_ENV__ = { VITE_ACCOUNT_SIGN_IN: "on" }
  window.history.replaceState(null, "", isBack ? "/?signedIn=1" : "/")
  const [store, session, sender, { engine }] = await Promise.all([
    import("../../calendar/store/calendarStore"),
    import("../session/accountSession"),
    import("../session/sender"),
    import("../engine"),
  ])
  engine.queueEdit = queueEdit
  return { store, session, sender }
}

export type Tab = Awaited<ReturnType<typeof openTab>>

/**
 * A page of this browser: its own code and memory, the same storage. It asks our
 * server who is signed in, as every page does. With `isBack` it comes from the
 * sign-in page and did not ask yet: `follow` does.
 */
export async function openTab({ isBack = false } = {}) {
  let onStep: OnStep = () => {}
  const load = (isBack: boolean) =>
    loadPage((...step) => onStep(...step), { isBack })
  let { store, session, sender } = await load(isBack)

  const state = () => session.useAccountSession.getState()
  const account = () => state().account
  const storage = () => account()!.storage
  /**
   * The page loads the code of the account when it needs it. Here it must be
   * now, before another page has its own copy: any signal does it.
   */
  const openStore = async () => {
    const isAlone = localStorage.getItem(ACCOUNT_STORAGE_KEY) === null
    try {
      if (isAlone) localStorage.setItem(ACCOUNT_STORAGE_KEY, "test")
    } catch {
      // A test that blocks the storage has this page alone.
    }
    await store.openWorkspace()
    if (localStorage.getItem(ACCOUNT_STORAGE_KEY) === "test")
      localStorage.removeItem(ACCOUNT_STORAGE_KEY)
  }
  const open = async () => {
    await openStore()
    await session.followSession(source)
  }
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
  const replace = async (isBack: boolean) => {
    await store.closeWorkspace()
    ;({ store, session, sender } = await load(isBack))
    await open()
  }
  const tab = {
    state,
    account,
    storage,
    apply,
    canOpenAccount: () => session.canOpenAccount(),
    /** Called before all that this page does in a database. */
    onStep: (next: OnStep | null) => {
      onStep = next ?? (() => {})
    },
    reload: () => replace(false),
    /** The page of our server signs in, then sends back here. */
    signIn: async (person: string, keep = true) => {
      server.session = { status: "signedIn", person, keep }
      await replace(true)
    },
    /** What the engine does once the student answered the question. */
    join: () => join(),
    /** The same, when the calendar of before stays out of the account. */
    joinWithoutAdding: () =>
      join(
        { do: "setAside", savedAt: new Date().toISOString() },
        { do: "erase", parts: ["records", "queue", "offers"] },
      ),
    /**
     * As the engine and the screens do. `confirmed` is the number of items that
     * the student accepted to lose.
     */
    signOut: async () => {
      const ending = account()!
      let confirmed: number
      for (;;) {
        const { queue, revision, memory } = await ending.storage.read([])
        confirmed = getNotInAccount(queue).count
        if (!memory) break
        const erase = { do: "erase", parts: ALL } as const
        if ((await ending.storage.apply([erase], revision)) === "applied") break
      }
      await source.end(ending.person).catch(() => undefined)
      await ending.leave()
      return { confirmed }
    },
    closeLeft: () => session.closeLeft(),
    cleanLeft: () => session.cleanLeft(),
    follow: () => session.followSession(source),
    /** Sends what waits; `answer` is what the server says to these texts. */
    send: async (
      answer: (notes: unknown[]) => Promise<NetworkAnswer<never> | "accepted">,
    ) => {
      const sending = account()!
      const none = () =>
        Promise.resolve({ status: "none", isOffline: false } as const)
      let isAccepted = false
      const { network, run } = sender.createSender(
        {
          sync: async (request) => {
            const said = await answer(request as unknown as unknown[])
            isAccepted = said === "accepted"
            return said === "accepted" ? none() : said
          },
          readAccount: none,
          startAccount: none,
          matchCalendars: none,
        },
        sending,
      )
      await run(async () => {
        const { queue } = await sending.storage.read([])
        if (queue.length === 0) return
        const { records } = await sending.storage.read(queue)
        await network.sync(records.map(({ fields }) => fields.note) as never)
        if (!isAccepted) return
        const { revision } = await sending.storage.read([])
        const ids = queue.map(({ id }) => id)
        await sending.storage.apply([{ do: "unqueue", ids }], revision)
      })
    },
    actions: () => store.workspaceActions,
    /** The actions of a form that opens now. */
    openForm: () => store.tieActions(),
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
  await (isBack ? openStore() : open())
  return tab
}

/** Every page hears that another one changed the account. */
export const tellTabs = () =>
  window.dispatchEvent(
    new StorageEvent("storage", { key: ACCOUNT_STORAGE_KEY }),
  )
/** Every page is shown again after a sleep: nobody told it anything. */
export const wakeTabs = () => window.dispatchEvent(new Event("pageshow"))

/** An empty browser, where nobody is signed in. Every page must be closed. */
export async function emptyBrowser() {
  server.session = { status: "none" }
  localStorage.clear()
  for (const { name } of await indexedDB.databases())
    await new Promise((resolve) => {
      indexedDB.deleteDatabase(name!).addEventListener("success", resolve)
    })
}
