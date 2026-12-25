import type {
  Compare,
  Comparison,
  ComparisonInput,
  Download,
  Snapshot,
  SyncMemory,
  SyncOperation,
} from "../contract"

/** The data of this device is that of the account, on this server. */
const isDataOf = (
  memory: SyncMemory | null,
  { account, server }: Pick<SyncMemory, "account" | "server">,
): memory is SyncMemory =>
  memory !== null &&
  memory.status !== "deleted" &&
  memory.account === account &&
  memory.server === server

/**
 * The queue of another account means nothing in this one. The offers follow the
 * data of the device: they stay for the same person, and for another one only
 * with the data that they add (D02, 11). The comparison knows accounts and not
 * servers: the same account of another server is another account.
 */
function leaveOther(
  device: Snapshot,
  areOffersKept: boolean,
): {
  device: Snapshot
  operations: readonly SyncOperation[]
} {
  const { memory, queue, offers } = device
  return {
    device: {
      ...device,
      memory: memory && { ...memory, account: "" },
      queue: [],
      offers: areOffersKept ? offers : [],
    },
    operations: [
      ...(queue.length > 0
        ? [{ do: "unqueue" as const, ids: queue.map(({ id }) => id) }]
        : []),
      ...(areOffersKept ? [] : offers).map(({ kind, record }) => ({
        do: "dropOffer" as const,
        offer: { kind, record },
      })),
    ],
  }
}

export type Met = {
  readonly comparison: Comparison
  readonly operations: (choice: "add" | "doNotAdd") => readonly SyncOperation[]
}

/**
 * Compares a device, read with every record, with an account downloaded whole.
 * The comparison decides about the records, the queue and the offers, deletions
 * included. The engine adds what the device remembers.
 */
export function meetAccount(
  compare: Compare,
  {
    download,
    server,
    format,
    isAdded,
    ...input
  }: Pick<
    ComparisonInput,
    "device" | "downloaded" | "person" | "calendarMatches" | "now" | "newId"
  > & {
    readonly download: Download
    readonly server: string
    readonly format: number
    /** The student answered [Ajouter]. Without a sheet nobody answered. */
    readonly isAdded: boolean
  },
): Met {
  const { account, epoch, position, restores } = download
  const { memory } = input.device
  const isSamePerson = memory?.person === input.person
  const isOurs = isDataOf(memory, { account, server })
  const { device, operations } = isOurs
    ? { device: input.device, operations: [] }
    : leaveOther(input.device, isAdded || isSamePerson)
  const comparison = compare({ ...input, device, download, account: "open" })
  const next: SyncMemory = {
    status: "on",
    account,
    person: input.person,
    server,
    epoch,
    position,
    restores,
    format,
    lastSyncAt: input.now,
    stopped: null,
    lastError: null,
    countDifference: isOurs ? memory.countDifference : null,
  }
  return {
    comparison,
    operations: (choice) => [
      ...operations,
      ...comparison[choice],
      { do: "erase", parts: ["download"] },
      { do: "remember", memory: next },
    ],
  }
}
