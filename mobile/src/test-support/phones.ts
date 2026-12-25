import {
  type LocalRecord,
  type SyncStatus,
} from "@timecalendar/client-core/sync"

import { syncStorage } from "@/db"
import { eraseIdentity } from "@/features/account/data/session/identity"
import { remove, STORAGE_KEYS } from "@/storage"

import {
  type AppUnderTest,
  type Disk,
  openApp,
  readDisk,
  writeDisk,
} from "./account-phone"
import type { AccountServers, Student } from "./account-servers"
import { clearAppDatabase } from "./app-database"
import { resetLoginServer } from "./login-server"
import type { NodeExpoDatabase } from "./node-expo-sqlite"

// Several phones in one test, opened one after the other: there is one database in a
// process, and a phone is what it has on its disk. The clock is the one of Jest.

export type Phone = {
  /** Opens the app, lets the student use it, and closes it. */
  readonly use: <T>(what: (app: AppUnderTest) => Promise<T>) => Promise<T>
}

/** Lets all that can end without waiting end. */
export const settle = () => jest.advanceTimersByTimeAsync(10_000)

export function createPhone(database: NodeExpoDatabase): Phone {
  let disk: Disk | null = null
  return {
    use: async (what) => {
      clearAppDatabase(database)
      resetLoginServer()
      eraseIdentity()
      remove(STORAGE_KEYS.accountLeaving)
      if (disk) writeDisk(database, disk)
      const app = await openApp()
      await settle()
      try {
        return await what(app)
      } finally {
        app.stop()
        await settle()
        disk = readDisk(database)
      }
    },
  }
}

type Fields = Readonly<Record<string, unknown>>
type Shown = Readonly<Record<string, Fields>>

const toShown = (
  records: readonly Pick<LocalRecord, "kind" | "record" | "fields">[],
): Shown =>
  Object.fromEntries(
    records
      .map(
        ({ kind, record, fields }) =>
          [`${kind}/${record}`, { ...fields }] as const,
      )
      .sort(([a], [b]) => (a < b ? -1 : 1)),
  )

/** What this phone holds, by kind and id. */
export const readPhone = async (): Promise<Shown> =>
  toShown((await syncStorage.read("all")).records)

/** What the account of this student holds, by kind and id. */
export const readAccountOf = (
  { model }: AccountServers,
  { identity }: Student,
): Shown => toShown(model.read(identity.person) as readonly LocalRecord[])

export const ofKind = (shown: Shown, kind: string): readonly Fields[] =>
  Object.entries(shown)
    .filter(([key]) => key.startsWith(`${kind}/`))
    .map(([, fields]) => fields)

/** The student signs in, and the sheet reads the account. The question, if any. */
export async function openSheet(app: AppUnderTest, student: Student) {
  await app.signIn(student)
  await settle()
  return readQuestion(app)
}

export function readQuestion({ joining }: AppUnderTest) {
  const state = joining.getState()
  return state.step === "ask" ? state.sheet : null
}

/** The answer to the sheet, and what its last page tells. */
export async function answerSheet(
  { joining }: AppUnderTest,
  choice: "add" | "doNotAdd",
) {
  joining.answer(choice)
  await settle()
  const state = joining.getState()
  if (state.step !== "done") throw new Error(`The joining is at ${state.step}`)
  joining.leave()
  await settle()
  return state.result
}

/** Without looking at the sheet: this student has nothing to decide. */
export async function joinWith(app: AppUnderTest, student: Student) {
  const question = await openSheet(app, student)
  if (question) await answerSheet(app, "add")
  const { step } = app.joining.getState()
  if (step === "done") app.joining.leave()
  else if (step !== "idle") throw new Error(`The joining is at ${step}`)
  return sync(app)
}

/** What the runner of the app does. Returns what the account screen then says. */
export async function sync({ account }: AppUnderTest): Promise<SyncStatus> {
  const ran = account.client.syncNow()
  await settle()
  await ran
  return account.client.getState().status
}
