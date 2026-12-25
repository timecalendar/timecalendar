import {
  type AccountClient,
  createAccountClient,
} from "@/features/account/data/account-client"
import { createJoining, type Joining } from "@/features/account/data/joining"
import {
  endSessionWithoutAccount,
  resumeJoining,
} from "@/features/account/data/joining-session"
import { watchDeletedAccount } from "@/features/account/data/leaving/deletion"
import { mustEraseAtStart } from "@/features/account/data/leaving/leaving"
import { setPhoneSession } from "@/features/account/data/leaving/phone-session"
import { explainEnding } from "@/features/account/data/session/ending"
import {
  createPhoneSession,
  type PhoneSession,
} from "@/features/account/data/session/phone-session"
import { startSync } from "@/features/sync/data/start-sync"
import { getString, remove, setString, STORAGE_KEYS } from "@/storage"

import type { Student } from "./account-servers"
import { dump } from "./app-database"
import { missAsHermes } from "./hermes"
import { secureItems } from "./login-server"
import type { NodeExpoDatabase } from "./node-expo-sqlite"

// The app of a phone without its screens: what AccountConnection and the sheet do, in
// the same order. A test file mocks expo-sqlite and expo-secure-store (see
// node-expo-sqlite.ts and login-server.ts), and gives `fetch` the servers.

missAsHermes()

export type AppUnderTest = {
  readonly session: PhoneSession
  readonly account: AccountClient
  readonly joining: Joining
  /** The student comes back from the sign-in page, and the sheet opens. */
  readonly signIn: (student: Student) => Promise<void>
  readonly stop: () => void
}

/** What SyncRuntime does: nothing without an account. */
function followAccount({ client }: AccountClient): () => void {
  let stopSync: (() => void) | undefined
  const follow = () => {
    if (client.getState().status !== "signedOut")
      stopSync ??= startSync(client, () =>
        Promise.resolve({ status: "failed", reason: "remote-read" }),
      )
    else {
      stopSync?.()
      stopSync = undefined
    }
  }
  const stopFollowing = client.subscribe(follow)
  follow()
  return () => {
    stopFollowing()
    stopSync?.()
  }
}

/** What DataRemovalGate does, then AccountConnection when it mounts, and the sync. */
export async function openApp(): Promise<AppUnderTest> {
  const session = createPhoneSession()
  setPhoneSession(session)
  if (mustEraseAtStart()) throw new Error("The phone must be erased first")
  const account = createAccountClient(session)
  const joining = createJoining(
    account.client,
    account.isResuming,
    session.isSaving,
  )
  const stopLeaving = endSessionWithoutAccount(joining, session, account.client)
  let stopEnding: (() => void) | undefined
  const followEnding = () => {
    stopEnding?.()
    const { status } = session.getState()
    stopEnding = status === "ended" ? explainEnding(account.client) : undefined
  }
  const stopFollowing = session.subscribe(followEnding)
  followEnding()
  const stopSyncing = followAccount(account)
  await account.start()
  const stopWatching = watchDeletedAccount(account.client)
  const stopResuming = resumeJoining(joining, session, account)
  return {
    session,
    account,
    joining,
    signIn: async (student) => {
      const { session: opened, tokens } = student.open()
      await session.save(opened, student.identity, tokens)
      joining.begin(student.identity)
    },
    stop: () => {
      stopSyncing()
      stopWatching()
      stopFollowing()
      stopEnding?.()
      stopLeaving()
      stopResuming()
    },
  }
}

export type Disk = {
  readonly tables: Record<string, object[]>
  readonly identity: string | undefined
  readonly secrets: readonly (readonly [string, string])[]
}

/** All that this phone keeps about an account and its data. */
export const readDisk = (database: NodeExpoDatabase): Disk => ({
  tables: dump(database),
  identity: getString(STORAGE_KEYS.phoneSessionIdentity),
  secrets: [...secureItems],
})

/** The phone as it was at that moment, whatever a killed app wrote since. */
export function writeDisk(database: NodeExpoDatabase, disk: Disk): void {
  for (const [table, rows] of Object.entries(disk.tables)) {
    database.sqlite.exec(`DELETE FROM "${table}"`)
    for (const row of rows) {
      const names = Object.keys(row)
      database.sqlite
        .prepare(
          `INSERT INTO "${table}" (${names.map((name) => `"${name}"`).join(", ")})
           VALUES (${names.map(() => "?").join(", ")})`,
        )
        .run(...(Object.values(row) as string[]))
    }
  }
  if (disk.identity === undefined) remove(STORAGE_KEYS.phoneSessionIdentity)
  else setString(STORAGE_KEYS.phoneSessionIdentity, disk.identity)
  secureItems.clear()
  for (const [key, value] of disk.secrets) secureItems.set(key, value)
}
