import type {
  AnyRecord,
  Download,
  Edit,
  LocalRecord,
  OfferedText,
  QueueEdit,
  QueueRow,
  RecordRef,
  SetAside,
  StoredPart,
  SyncMemory,
  SyncOperation,
  SyncStorage,
} from "../contract"
import { later } from "./later"

type Stored = {
  records: Map<string, LocalRecord>
  queue: readonly QueueRow[]
  memory: SyncMemory | null
  download: Download | null
  downloaded: Map<string, AnyRecord>
  offers: Map<string, OfferedText>
  setAside: (SetAside & { records: Map<string, LocalRecord> }) | null
}

const keyOf = ({ kind, record }: RecordRef) => JSON.stringify([kind, record])

/** The item of an edit and, when an event is deleted, its tasks. */
function concernedBy(edit: Edit) {
  const key = keyOf(edit)
  const isEventDeleted = edit.do === "delete" && edit.kind === "personalEvent"
  return (item: LocalRecord) => {
    const { owner } = item.fields as { owner?: { personalEvent?: string } }
    const isTaskOfIt =
      item.kind === "task" && owner?.personalEvent === edit.record
    return keyOf(item) === key || (isEventDeleted && isTaskOfIt)
  }
}

const empty = (): Stored => ({
  records: new Map(),
  queue: [],
  memory: null,
  download: null,
  downloaded: new Map(),
  offers: new Map(),
  setAside: null,
})

/** A copy to write on, so that a failure leaves the original as it was. */
const draftOf = (stored: Stored): Stored => ({
  ...stored,
  records: new Map(stored.records),
  downloaded: new Map(stored.downloaded),
  offers: new Map(stored.offers),
})

function put(stored: Stored, { kind, record, fields, calendar }: LocalRecord) {
  const key = keyOf({ kind, record })
  const present = stored.records.get(key)
  stored.records.set(key, {
    ...present,
    kind,
    record,
    fields: { ...present?.fields, ...fields },
    ...(calendar !== undefined && { calendar }),
  })
}

function erase(stored: Stored, parts: readonly StoredPart[]) {
  const nothing = empty()
  for (const part of parts) {
    if (part === "records") stored.records = nothing.records
    else if (part === "queue") stored.queue = nothing.queue
    else if (part === "memory") stored.memory = nothing.memory
    else if (part === "offers") stored.offers = nothing.offers
    else if (part === "setAside") stored.setAside = nothing.setAside
    else {
      stored.download = nothing.download
      stored.downloaded = nothing.downloaded
    }
  }
}

function moveCalendar(stored: Stored, from: string, to: string) {
  const [old, kept] = [from, to].map((record) =>
    stored.records.get(keyOf({ kind: "calendar", record })),
  )
  if (!old) return
  stored.records.delete(keyOf(old))
  if (!kept) put(stored, { ...old, record: to })
}

function write(stored: Stored, operation: SyncOperation) {
  switch (operation.do) {
    case "put":
      return put(stored, operation)
    case "remove":
      stored.records.delete(keyOf(operation))
      return
    case "moveCalendar":
      return moveCalendar(stored, operation.from, operation.to)
    case "queue": {
      const { row } = operation
      const isPresent = stored.queue.some(({ id }) => id === row.id)
      stored.queue = isPresent
        ? stored.queue.map((present) => (present.id === row.id ? row : present))
        : [...stored.queue, row]
      return
    }
    case "unqueue": {
      const ids = new Set(operation.ids)
      stored.queue = stored.queue.filter(({ id }) => !ids.has(id))
      return
    }
    case "remember":
      stored.memory = operation.memory
      return
    case "hold":
      stored.download = operation.download
      for (const record of operation.records)
        stored.downloaded.set(keyOf(record), record)
      return
    case "offer":
      stored.offers.set(keyOf(operation.offer), operation.offer)
      return
    case "dropOffer":
      stored.offers.delete(keyOf(operation.offer))
      return
    case "setAside":
      stored.setAside = {
        savedAt: operation.savedAt,
        records: new Map(stored.records),
      }
      return
    case "putBack":
      if (!stored.setAside) throw new Error("There is no copy to put back")
      stored.records = new Map(stored.setAside.records)
      return erase(stored, [
        "queue",
        "memory",
        "download",
        "offers",
        "setAside",
      ])
    case "erase":
      return erase(stored, operation.parts)
    default:
      throw new Error(
        `Unknown operation ${JSON.stringify(operation satisfies never)}`,
      )
  }
}

export type MemoryStorage = SyncStorage & {
  /**
   * Saves edits of the student as the write function of an app does: the items,
   * their rows of the queue and the offers they change at once. Only the items
   * without `queueEdit`.
   */
  save: (edits: readonly Edit[]) => Promise<void>
}

/** Rows need ids of their own, so `newId` comes with `queueEdit`. */
type Queueing =
  | { queueEdit: QueueEdit; newId: () => string }
  | { queueEdit?: undefined; newId?: undefined }

/** The storage of the simulator, of tests, and of a page that keeps nothing. */
export function createMemoryStorage({
  keeps = "nothing",
  now = () => new Date().toISOString(),
  beforeWrite = () => undefined,
  ...queueing
}: {
  keeps?: SyncStorage["keeps"]
  now?: () => string
  /** For tests. What it throws makes the whole transaction fail. */
  beforeWrite?: (operation: SyncOperation) => void
} & Queueing = {}): MemoryStorage {
  let stored = empty()
  let revision = 0

  const commit = (change: (draft: Stored) => void) => {
    const draft = draftOf(stored)
    change(draft)
    stored = draft
    revision += 1
  }
  const run = (draft: Stored, operations: readonly SyncOperation[]) => {
    for (const operation of operations) {
      beforeWrite(operation)
      write(draft, operation)
    }
  }

  return {
    keeps,
    read: later((records) => ({
      revision,
      memory: stored.memory,
      queue: stored.queue,
      records:
        records === "all"
          ? [...stored.records.values()]
          : records.flatMap((ref) => stored.records.get(keyOf(ref)) ?? []),
      download: stored.download,
      offers: [...stored.offers.values()],
      setAside: stored.setAside && { savedAt: stored.setAside.savedAt },
    })),
    readDownload: later(() => [...stored.downloaded.values()]),
    apply: later((operations, expected) => {
      if (expected !== revision) return "stale"
      commit((draft) => run(draft, operations))
      return "applied"
    }),
    save: later((edits) => {
      commit((draft) => {
        for (const edit of edits) {
          const isConcerned = concernedBy(edit)
          const records = [...draft.records.values()].filter(isConcerned)
          if (queueing.queueEdit) {
            const { queueEdit, newId } = queueing
            const keys = new Set([edit, ...records].map(keyOf))
            const context = {
              memory: draft.memory,
              rows: draft.queue.filter((row) => keys.has(keyOf(row))),
              records,
              offers: [...draft.offers.values()].filter(
                (offer) => !offer.closed && isConcerned(offer),
              ),
              now: now(),
              newId,
            }
            run(draft, queueEdit(edit, context))
          }
          if (edit.do === "delete")
            for (const record of records) draft.records.delete(keyOf(record))
          else put(draft, edit)
        }
      })
    }),
  }
}
