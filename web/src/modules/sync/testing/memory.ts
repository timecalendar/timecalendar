import type {
  OfferedText,
  SyncMemory,
  SyncStorage,
} from "@timecalendar/client-core/sync"

/** What a browser remembers of an account that it joined. */
export const JOINED: SyncMemory = {
  status: "on",
  account: "0d521f3a-6c1e-4b7a-9f20-3c5d7e9a1b02",
  person: "4f0c1d2e3b5a69788796a5b4c3d2e1f0",
  server: "https://api.example.org",
  epoch: "6f1c2d3e-4a5b-4c6d-8e7f-9a0b1c2d3e4f",
  position: 12,
  restores: [],
  format: 1,
  lastSyncAt: null,
  stopped: null,
  lastError: null,
  countDifference: null,
}

/** What the engine writes when a deletion throws away the text of a task. */
export const offerOf = (record: string, more: Partial<OfferedText> = {}) => ({
  do: "offer" as const,
  offer: {
    kind: "task",
    record,
    fields: { owner: { classId: "c-1" }, text: record },
    tasks: [],
    deletedHere: false,
    offeredAt: "2026-10-04T08:55:02.000Z",
    closed: false,
    restored: false,
    ...more,
  } satisfies OfferedText,
})

/** What the engine does once the student said what to do with what was there. */
export async function join({ read, apply }: SyncStorage) {
  const { revision } = await read([])
  await apply([{ do: "remember", memory: JOINED }], revision)
}
