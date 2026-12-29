import { File } from "expo-file-system"
import { Image } from "expo-image"

import { clearQueryRuntime } from "@/api/query-client"
import { emptyAndCloseDatabase, rebuildDatabaseFile } from "@/db"
import {
  cancelAllClassReminders,
  clearNotificationTray,
} from "@/features/class-reminders/data"
import { getLegacyMigrationSource } from "@/features/legacy-migration/data/native-source"
import { resetNotificationRuntimeState } from "@/features/notifications/data"
import { clearWatch } from "@/features/watch/data"
import { clearWidgetSnapshot } from "@/features/widgets/data"
import { recordUnknownError } from "@/firebase"
import {
  clearBackendBoundStorage,
  getString,
  has,
  isStringArray,
  overwriteRemovedValues,
  parseJsonArray,
  remove,
  setString,
  STORAGE_KEYS,
} from "@/storage"
import { eraseSecrets } from "@/storage/secure"

interface PhoneStore {
  /** `stores.test.ts` finds the stores of the phone, and wants each one here. */
  name: string
  erase: () => void | Promise<void>
}

/**
 * Where the data of the student is. Without these the removal is not done: a
 * failure is shown, and tried again.
 */
const DATA: readonly PhoneStore[] = [
  // The tokens of the session (T25) are keys of `SECURE_KEYS`: nothing to add here.
  { name: "secure storage", erase: eraseSecrets },
  { name: "database", erase: emptyAndCloseDatabase },
  {
    name: "key-value storage",
    erase: () => {
      clearBackendBoundStorage()
      // The old import no longer compares preferences after a phone wipe.
      remove(STORAGE_KEYS.migrationNativeEdits)
      if (has(STORAGE_KEYS.migrationNativeEdits))
        throw new Error("The migration edits were not removed")
    },
  },
]

interface PhoneCopy extends PhoneStore {
  /** Only before the first screen after the removal: then the next student has some. */
  isTriedOnce?: true
}

/**
 * Copies of it. A failure does not keep the student out: the app restarts empty, and
 * tries again at the start those that the system keeps (`eraseCopiesLeft`).
 */
const COPIES: readonly PhoneCopy[] = [
  {
    name: "shown notifications",
    erase: clearNotificationTray,
    isTriedOnce: true,
  },
  { name: "downloaded pictures", erase: clearPictures },
  { name: "data of the old app", erase: deleteOldDatabase },
]

/**
 * The restart ends these: those in memory, and those that the app draws and plans
 * again, from nothing. Trying again would erase those of the next student.
 */
const ENDED_BY_START: readonly PhoneStore[] = [
  { name: "widget", erase: clearWidgetSnapshot },
  { name: "watch", erase: clearWatch },
  { name: "scheduled notifications", erase: cancelAllClassReminders },
  { name: "query cache", erase: clearQueryRuntime },
  { name: "push registration", erase: resetNotificationRuntimeState },
]

export const PHONE_STORES = [...DATA, ...COPIES, ...ENDED_BY_START].map(
  ({ name }) => name,
)

/**
 * What was erased is still readable in the database file until it is written again. A
 * failure keeps nobody here: a next start can do it, even with the data of the next
 * student, as SQLite keeps the old file until the new one is complete.
 */
const DATABASE_WIPE: PhoneStore = {
  name: "text removed from the database",
  erase: rebuildDatabaseFile,
}

/** What the next starts try again, when it fails. */
const TRIED_AGAIN: readonly PhoneCopy[] = [...COPIES, DATABASE_WIPE]

const COPIES_TIMEOUT_MS = 10_000
/** The student looks at the splash screen, at each start until it succeeds. */
const COPIES_LEFT_TIMEOUT_MS = 3_000

async function clearPictures(): Promise<void> {
  const cleared = await Promise.all([
    Image.clearDiskCache(),
    Image.clearMemoryCache(),
  ])
  if (cleared.includes(false)) throw new Error("The pictures were not cleared")
}

/**
 * The file that the Flutter app left, whose content was imported once, and the copy
 * beside it that stays when that app was killed while it wrote the file again.
 */
async function deleteOldDatabase(): Promise<void> {
  const source = await getLegacyMigrationSource().catch((error: unknown) => {
    // Only the store app can hold one.
    const { code } = error as { code?: unknown }
    if (code === "INELIGIBLE_APPLICATION_ID") return null
    throw error
  })
  if (!source?.database) return
  const file = new File(source.database.uri)
  try {
    // First: the next try finds the folder by the other file.
    const copy = new File(file.parentDirectory, `~${file.name}`)
    if (copy.exists) copy.delete()
    file.delete()
  } catch (error) {
    // The backup of the phone takes the file as it is: empty, it says nothing.
    file.writeSync("")
    throw error
  }
}

const readCopiesLeft = (): string[] =>
  parseJsonArray(getString(STORAGE_KEYS.copiesLeft), isStringArray)

function writeCopiesLeft(names: readonly string[]): void {
  if (names.length === 0) remove(STORAGE_KEYS.copiesLeft)
  else setString(STORAGE_KEYS.copiesLeft, JSON.stringify(names))
}

/**
 * Never rejects. Returns the names of those that failed or did not answer in time, with
 * those of the step before.
 */
async function eraseEach(
  stores: readonly PhoneStore[],
  timeoutMs: number,
  leftBefore: ReadonlySet<string> = new Set(),
): Promise<ReadonlySet<string>> {
  const left = new Set([...leftBefore, ...stores.map(({ name }) => name)])
  let timer: ReturnType<typeof setTimeout> | undefined
  await Promise.race([
    Promise.all(
      stores.map(async ({ name, erase }) => {
        try {
          await erase()
          left.delete(name)
        } catch (error) {
          recordUnknownError(error, `account/erase: ${name}`)
        }
      }),
    ),
    new Promise<void>((resolve) => {
      timer = setTimeout(resolve, timeoutMs)
    }),
  ])
  clearTimeout(timer)
  return left
}

/** Rejects when something is still here that no next start would erase. */
export async function erasePhone(): Promise<void> {
  await Promise.all(DATA.map(async ({ erase }) => erase()))
  const left = await eraseEach(
    [...COPIES, ...ENDED_BY_START],
    COPIES_TIMEOUT_MS,
  )
  // After all the others: what they erase or write goes through the same files.
  const allLeft = await eraseEach([DATABASE_WIPE], COPIES_TIMEOUT_MS, left)
  // Before the last step: the list outlives an app that is killed there.
  writeCopiesLeft(
    TRIED_AGAIN.flatMap(({ name }) => (allLeft.has(name) ? [name] : [])),
  )
  // The same for the key-value storage, but now or never. A death in the middle can make
  // MMKV lose the whole file, so no next start does it: the next student has values in it.
  // A failure is shown, and the student tries again.
  overwriteRemovedValues()
}

export const hasCopiesLeft = (): boolean => readCopiesLeft().length > 0

/** When the app starts, before anything is shown, drawn or planned. Never rejects. */
export async function eraseCopiesLeft(): Promise<void> {
  const names = new Set(readCopiesLeft())
  const copies = TRIED_AGAIN.filter(({ name }) => names.has(name))
  const left = await eraseEach(copies, COPIES_LEFT_TIMEOUT_MS)
  try {
    writeCopiesLeft(
      copies.flatMap(({ name, isTriedOnce }) =>
        left.has(name) && !isTriedOnce ? [name] : [],
      ),
    )
  } catch (error) {
    // On a full phone, the student can still use the app.
    recordUnknownError(error, "account/erase: copies left")
  }
}
