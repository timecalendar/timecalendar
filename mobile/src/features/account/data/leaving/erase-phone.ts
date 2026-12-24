import { File } from "expo-file-system"
import { Image } from "expo-image"

import { clearQueryRuntime } from "@/api/query-client"
import { emptyAndCloseDatabase } from "@/db"
import {
  cancelAllClassReminders,
  clearNotificationTray,
} from "@/features/class-reminders/data"
import { getLegacyMigrationSource } from "@/features/legacy-migration/data/native-source"
import { resetNotificationRuntimeState } from "@/features/notifications/data"
import { clearWidgetSnapshot } from "@/features/widgets/data"
import { recordUnknownError } from "@/firebase"
import { clearBackendBoundStorage } from "@/storage"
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
  { name: "key-value storage", erase: clearBackendBoundStorage },
]

/**
 * Copies of it. The app that restarts empty draws the widget and plans the
 * reminders again, from nothing, so a failure here does not keep the student out.
 */
const COPIES: readonly PhoneStore[] = [
  { name: "query cache", erase: clearQueryRuntime },
  { name: "push registration", erase: resetNotificationRuntimeState },
  { name: "widget", erase: clearWidgetSnapshot },
  { name: "scheduled notifications", erase: cancelAllClassReminders },
  { name: "shown notifications", erase: clearNotificationTray },
  { name: "downloaded pictures", erase: clearPictures },
  { name: "data of the old app", erase: deleteOldDatabase },
]

export const PHONE_STORES = [...DATA, ...COPIES].map(({ name }) => name)

const COPIES_TIMEOUT_MS = 10_000

async function clearPictures(): Promise<void> {
  await Promise.all([Image.clearDiskCache(), Image.clearMemoryCache()])
}

/** The file that the Flutter app left, whose content was imported once. */
async function deleteOldDatabase(): Promise<void> {
  // Only the store app can hold one: any other is refused here.
  const source = await getLegacyMigrationSource().catch(() => null)
  if (source?.database) new File(source.database.uri).delete()
}

export async function erasePhone(): Promise<void> {
  await Promise.all(DATA.map(async ({ erase }) => erase()))

  let timer: ReturnType<typeof setTimeout> | undefined
  await Promise.race([
    Promise.all(
      COPIES.map(async ({ name, erase }) => {
        try {
          await erase()
        } catch (error) {
          recordUnknownError(error, `account/erase: ${name}`)
        }
      }),
    ),
    new Promise<void>((resolve) => {
      timer = setTimeout(resolve, COPIES_TIMEOUT_MS)
    }),
  ])
  clearTimeout(timer)
}
