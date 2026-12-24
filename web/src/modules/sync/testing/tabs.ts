import { vi } from "vitest"
import {
  getNotInAccount,
  type NetworkAnswer,
  type SyncOperation,
} from "@timecalendar/client-core/sync"
import { makeEventData, makeSynced } from "../../calendar/testing/workspace"
import type { BeforeAccount } from "../session/accountSession"
import { ACCOUNT_STORAGE_KEY } from "../session/accountMarker"
import { JOINED } from "./memory"
import { queueEdit } from "./queueEdit"

export type Tab = Awaited<ReturnType<typeof openTab>>

const ALL = [
  "records",
  "queue",
  "memory",
  "download",
  "offers",
  "setAside",
] as const

/** A page of this browser: its own code and memory, the same storage. */
export async function openTab() {
  vi.resetModules()
  const [store, session, sender, { engine }] = await Promise.all([
    import("../../calendar/store/calendarStore"),
    import("../session/accountSession"),
    import("../session/sender"),
    import("../engine"),
  ])
  engine.queueEdit = queueEdit
  // The page loads the account when it needs it. Here it must be now, before
  // another page has its own copy: any marker does it.
  const isAlone = localStorage.getItem(ACCOUNT_STORAGE_KEY) === null
  if (isAlone) localStorage.setItem(ACCOUNT_STORAGE_KEY, "{}")
  await store.openWorkspace()
  if (localStorage.getItem(ACCOUNT_STORAGE_KEY) === "{}")
    localStorage.removeItem(ACCOUNT_STORAGE_KEY)

  const state = () => session.useAccountSession.getState()
  const account = () => state().account
  const storage = () => account()!.storage
  const apply = async (...operations: SyncOperation[]) => {
    // The account can leave this page between the two.
    const { read, apply: write } = storage()
    const { revision } = await read([])
    return write(operations, revision)
  }
  return {
    state,
    account,
    storage,
    apply,
    canOpenAccount: session.canOpenAccount,
    signIn: (person: string, keep = true) =>
      session.openAccount({ keep, person }),
    /** What the engine does once the student answered the question. */
    join: () => apply({ do: "remember", memory: JOINED }),
    /**
     * As the engine and the screens do. `confirmed` is the number of items that
     * the student accepted to lose.
     */
    signOut: async (before: BeforeAccount = "erase") => {
      const ending = account()!
      let confirmed: number
      let elsewhere: number
      for (;;) {
        const { queue, revision, memory } = await ending.storage.read([])
        confirmed = getNotInAccount(queue).count
        elsewhere = await ending.countElsewhere()
        // Another page was first: this one is empty, and has no such button.
        if (!ending.isOpen()) return { status: "left", confirmed: 0 }
        if (!memory) break
        const erase = { do: "erase", parts: ALL } as const
        if ((await ending.storage.apply([erase], revision)) === "applied") break
      }
      let result = await ending.leave({ before, elsewhere })
      while (result.status === "ask") {
        ;({ elsewhere } = result)
        result = await ending.leave({ before, elsewhere })
      }
      return { status: result.status, confirmed: confirmed + elsewhere }
    },
    closeLeft: session.closeLeft,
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
    /** What the student sees, once every edit under way is shown. */
    notes: async () => {
      await store.openWorkspace()
      await new Promise((resolve) => setTimeout(resolve, 5))
      return Object.values(store.useWorkspaceStore.getState().subjects)
        .map(({ note }) => note)
        .filter((note) => note !== null)
        .toSorted((a, b) => (a < b ? -1 : 1))
    },
    calendars: () => store.useWorkspaceStore.getState().calendars,
    close: store.closeWorkspace,
  }
}

/** Every page hears that another one changed the account. */
export const tellTabs = () =>
  window.dispatchEvent(
    new StorageEvent("storage", { key: ACCOUNT_STORAGE_KEY }),
  )
/** Every page is shown again after a sleep: nobody told it anything. */
export const wakeTabs = () => window.dispatchEvent(new Event("pageshow"))

/** An empty browser. Every page must be closed. */
export async function emptyBrowser() {
  localStorage.clear()
  for (const { name } of await indexedDB.databases())
    await new Promise((resolve) => {
      indexedDB.deleteDatabase(name!).addEventListener("success", resolve)
    })
}
