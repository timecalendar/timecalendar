import {
  SYNC_FORMAT,
  type Snapshot,
  type SyncMemory,
  type SyncOperation,
} from "@timecalendar/client-core/sync"

import { syncStorage } from "@/db"

/** A phone that is signed in and has received everything up to position 12. */
export const SIGNED_IN: SyncMemory = {
  status: "on",
  account: "account-1",
  person: "person-1",
  server: "https://api.example.org",
  epoch: "epoch-1",
  position: 12,
  restores: [],
  format: SYNC_FORMAT,
  lastSyncAt: "2026-12-24T09:00:00.000Z",
  stopped: null,
  lastError: null,
  countDifference: null,
}

/** Writes on what was just read, as the engine does. */
export async function applyToPhone(
  ...operations: readonly SyncOperation[]
): Promise<void> {
  const { revision } = await syncStorage.read([])
  if ((await syncStorage.apply(operations, revision)) !== "applied")
    throw new Error("Something was written between the read and the write")
}

export const signIn = (memory: Partial<SyncMemory> = {}): Promise<void> =>
  applyToPhone({ do: "remember", memory: { ...SIGNED_IN, ...memory } })

/** The queue in one line per row, easy to compare. */
export const readQueue = async (): Promise<string[]> =>
  describeQueue(await syncStorage.read([]))

export const describeQueue = ({ queue }: Pick<Snapshot, "queue">): string[] =>
  queue.map(({ action, kind, record, fields }) =>
    [action, kind, record, fields.toSorted().join("+")].join(" ").trim(),
  )
