import type {
  Compare,
  Comparison,
  ComparisonInput,
  Download,
  LocalRecord,
  QueueRow,
  Snapshot,
  SyncMemory,
  SyncOperation,
} from "../contract"
import { closeRestored } from "../engine/offers"
import { followMergedCalendars, joinSameCalendars } from "./calendars"
import { countAdded, countContents } from "./contents"
import { applyDeletions } from "./deletions"
import { joinEqualEvents } from "./events"
import { dropLostMarks } from "./families"
import { readHistory, settleRow } from "./history"
import { isWorthAsking, mergeAccount, sendMissing } from "./items"
import { type InAccount, Plan, readAccount } from "./plan"
import { comparePositions, isPosition, placeAfter } from "./positions"
import { has, keyOf } from "./values"

/**
 * A device against a full download. The data of this device either belongs to
 * the account, and each side gets back what it lost (D11), or it joins the
 * account, and nothing leaves before the student agrees (D04).
 */
export const compare: Compare = (input) => {
  const { memory } = input.device
  const { download } = input
  const isSameAccount =
    memory !== null &&
    memory.status !== "deleted" &&
    memory.account === download?.account
  return isSameAccount ? resume(input, memory, download) : join(input)
}

function resume(
  { device, downloaded, now, newId }: ComparisonInput,
  memory: SyncMemory,
  download: Download,
): Comparison {
  const history = readHistory(memory, download)
  const { commonPoint, isRestored, isAhead, isUnknown } = history
  const account = readAccount(downloaded)
  const queue = getReadableRows(device).flatMap(
    (row) => settleRow(row, history) ?? [],
  )
  const plan = new Plan(device, queue, commonPoint, newId)
  followMergedCalendars(plan, account)
  plan.keepSides(account)
  applyDeletions({
    plan,
    account,
    now,
    isUnseenAt: (version) =>
      isRestored && version > commonPoint && (isAhead || isUnknown),
    areBothOffered: true,
    heardUpTo: isRestored ? commonPoint : memory.position,
  })
  mergeAccount(plan, account, {
    isValueSentBack: isAhead,
    isDifferenceSaid: isUnknown,
  })
  sendMissing(plan, account)
  closeRestored(plan, (ref) => plan.records.get(keyOf(ref))?.fields, {
    offers: device.offers,
    records: device.records,
    queue: device.queue,
    now,
  })
  return {
    sheet: null,
    differences: plan.getDifferences(),
    add: plan.getOperations(),
    doNotAdd: [],
  }
}

/**
 * The queue holds names only. When the item is not there, or not the field, the
 * tables were emptied: the edit cannot be read any more, and sending it would
 * erase the value of the account.
 */
function getReadableRows({ queue, records }: Snapshot): readonly QueueRow[] {
  const present = new Map(records.map((item) => [keyOf(item), item]))
  return queue.filter((row) => {
    const { action, fields } = row
    const item = present.get(keyOf(row))
    return (
      action === "delete" ||
      (item !== undefined &&
        (action === "create" || fields.every((name) => has(item.fields, name))))
    )
  })
}

function join({
  device,
  download,
  downloaded,
  account: status,
  person,
  calendarMatches,
  now,
  newId,
}: ComparisonInput): Comparison {
  const { memory, records } = device
  const account = readAccount(download ? downloaded : [])
  const { live } = account
  // Rows of another account, or of a deleted one, are never sent to this one.
  const plan = new Plan(device, [], download?.position ?? 0, newId)
  // First: a series that a deletion takes away now can come back from its line.
  dropLostMarks(plan, account)
  joinSameCalendars(plan, account, calendarMatches)
  followMergedCalendars(plan, account)
  joinEqualEvents(plan, account)
  plan.keepSides(account)
  // The lines stay with both answers, and their events are those of the account.
  const renamedOffers = plan.getOfferOperations()
  applyDeletions({
    plan,
    account,
    now,
    isUnseenAt: () => true,
    areBothOffered: false,
    // What it does not hold was never its own.
    heardUpTo: Number.POSITIVE_INFINITY,
  })
  const completed = mergeAccount(plan, account, {
    isValueSentBack: false,
    isDifferenceSaid: true,
  })
  placeTasksLast(plan, account)
  const missing = sendMissing(plan, account)
  closeRestored(plan, (ref) => plan.records.get(keyOf(ref))?.fields, {
    offers: device.offers,
    records: device.records,
    queue: device.queue,
    now,
  })

  const lacked = missing.filter(({ item }) => isWorthAsking(item))
  const isStarted = download !== null && status === "open"
  const differences = plan.getDifferences()
  // A second copy is never made: after [Add] these values would be nowhere.
  const notKept = device.setAside ? differences : []
  const isAsked =
    !isStarted ||
    lacked.length > 0 ||
    completed.length > 0 ||
    notKept.length > 0
  const added = [
    ...lacked.filter(({ isSent }) => isSent).map(({ item }) => item),
    ...completed,
  ]
  const isFull = live.size > 0
  const hasOwn = records.length > 0
  const copy: SyncOperation[] = hasOwn ? [{ do: "setAside", savedAt: now }] : []
  // What the device holds is then in the account, or waits to be sent. Only
  // [Do not add] replaces an older copy, and the sheet says so (D04). An account
  // whose items are all deleted may also have another text than this device.
  const isCopied = (isFull || differences.length > 0) && !device.setAside
  return {
    sheet: isAsked
      ? {
          account: !isStarted ? "notStarted" : isFull ? "full" : "empty",
          isFromOtherAccount: isFromOther(memory, person),
          onDevice: countContents(records),
          inAccount: countContents(live.values()),
          added: countAdded(added, plan.records.values()),
          replaces: hasOwn ? device.setAside : null,
          notKept,
        }
      : null,
    differences,
    add: [...(isCopied ? copy : []), ...plan.getOperations()],
    // Also without a sheet: the student may have refused on an earlier one, and
    // this download then holds nothing more to ask about.
    doNotAdd: [...copy, ...replaceBy(account), ...renamedOffers],
  }
}

/**
 * An account that a restore erased starts again: it is the same student's, and
 * only the person says so. A deleted account asks as if there never was one.
 */
const isFromOther = (memory: SyncMemory | null, person: string) =>
  memory !== null && memory.status !== "deleted" && memory.person !== person

/** The engine decides which offers stay: the input holds only those. */
const replaceBy = ({ live }: InAccount): SyncOperation[] => [
  { do: "erase", parts: ["records", "queue"] },
  ...[...live.values()].map(({ kind, record, fields, calendar }) => ({
    do: "put" as const,
    kind,
    record,
    fields,
    ...(calendar !== undefined && { calendar }),
  })),
]

/** Tasks only this device had go after those of the account, in their order. */
function placeTasksLast(plan: Plan, account: InAccount) {
  let last = ""
  for (const { kind, fields } of account.live.values()) {
    const position = fields["position"]
    if (kind === "task" && isPosition(position) && position > last)
      last = position
  }
  if (last === "") return
  const own = plan
    .listRecords()
    .filter((item) => item.kind === "task" && !account.live.has(keyOf(item)))
  const isAfter = own.every(({ fields }) => {
    const position = fields["position"]
    return isPosition(position) && position > last
  })
  const places = isAfter ? null : placeAfter(last, own.length)
  own.sort(compareTasks).forEach((task, rank) => {
    const position = places?.[rank]
    if (position === undefined) return
    plan.put({ ...task, fields: { ...task.fields, position } })
  })
}

/** By position, then by id. A task that has none comes last. */
function compareTasks(a: LocalRecord, b: LocalRecord) {
  const [first, second] = [a.fields["position"], b.fields["position"]]
  if (isPosition(first) && isPosition(second) && first !== second)
    return comparePositions(first, second)
  if (isPosition(first) !== isPosition(second))
    return isPosition(first) ? -1 : 1
  return comparePositions(a.record, b.record)
}
