import type {
  SyncNetwork,
  Snapshot,
  SyncOperation,
} from "@timecalendar/client-core/sync"
import {
  openWorkspace,
  useWorkspaceStore,
  workspaceActions,
} from "../src/modules/calendar/store/calendarStore"
import {
  makeEventData,
  makeSynced,
} from "../src/modules/calendar/testing/workspace"
import {
  type Rest,
  useAccountSession,
} from "../src/modules/sync/session/accountSession"
import { createSender } from "../src/modules/sync/session/sender"
import { withLock } from "../src/modules/sync/session/withLock"
import { readBrowserStorage } from "../src/modules/sync/testing/browserStorage"
import { join } from "../src/modules/sync/testing/memory"

// The store of the site in a page without a screen. The
// tests drive it from `account-storage.spec.ts`, which also is our server.

const ALL_PARTS = [
  "records",
  "queue",
  "memory",
  "download",
  "offers",
  "setAside",
] as const
const nothing = () =>
  Promise.resolve({ status: "none", isOffline: false } as const)
/** A server where the session belongs to another student. */
const network: SyncNetwork = {
  sync: () =>
    Promise.resolve({
      status: "error",
      code: "OTHER_ACCOUNT",
      retryAfter: null,
    }),
  readAccount: nothing,
  startAccount: nothing,
  matchCalendars: nothing,
}

const account = () => {
  const open = useAccountSession.getState().account
  if (!open) throw new Error("No account")
  return open
}
const storage = () => account().storage

/** As the screens and the engine do, once the student agreed to every loss. */
async function signOut() {
  const ending = account()
  const { read, apply } = ending.storage
  let rest: Rest | null = await ending.readRest()
  while (rest) rest = await ending.endRest(rest)
  let isErased = false
  while (!isErased) {
    const { revision } = await read([])
    isErased =
      (await apply([{ do: "erase", parts: ALL_PARTS }], revision)) === "applied"
  }
  await ending.leave(() => Promise.resolve())
}

const accountPage = {
  open: async () => {
    await openWorkspace()
  },
  signOut,
  join: () => join(storage()),
  /** Answers the question about the account of somebody else. */
  cancel: () => useAccountSession.getState().question!.cancel(),
  remove: (confirmed: number) =>
    useAccountSession.getState().question!.remove(confirmed),
  /** What the page shows. */
  shown: () => {
    const { calendars, subjects, eventCache } = useWorkspaceStore.getState()
    const { left, account: open, question } = useAccountSession.getState()
    return {
      calendars: calendars.map(({ name }) => name),
      subjects: Object.values(subjects),
      timetables: Object.keys(eventCache).length,
      left: left && { because: left.because, lost: left.lost },
      question: question && { unsent: question.unsent },
      keeps: open?.storage.keeps ?? null,
    }
  },
  addCalendar: async (name: string) => {
    const token = `token-${name}`
    const result = makeSynced(token, name, [makeEventData()])
    const syncedAt = "2026-12-14T08:00:00.000Z"
    const saved = await workspaceActions.addCalendar(
      { token, name },
      { result, syncedAt },
    )
    return saved !== null
  },
  saveSubject: async (fields: { note?: string; emoji?: string }) => {
    const saved = await workspaceActions.saveSubject({
      rawTitle: "Réseaux",
      ...fields,
    })
    return saved !== null
  },
  read: async () => {
    const { revision, queue, records } = await storage().read("all")
    return { revision, records, queue }
  },
  apply: (operations: SyncOperation[], revision: Snapshot["revision"]) =>
    storage().apply(operations, revision),
  sync: () => {
    const sender = createSender(network, account())
    return sender.run(() => sender.network.sync({} as never))
  },
  withLock,
  storage: readBrowserStorage,
}

export type AccountPage = typeof accountPage
Object.assign(window, { accountPage })
