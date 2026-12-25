import { describe, expect, it } from "vitest"
import { compare } from "../../../src/sync/comparison"
import type {
  AnyRecord,
  Compare,
  Comparison,
  ComparisonInput,
  Fields,
  Json,
  QueueRow,
  SyncOperation,
} from "../../../src/sync/contract"
import { KINDS } from "../../../src/sync/contract"
import { type Compared, compareWith, find } from "./helpers"
import { createJoining, createRandom, createResuming, type Pair } from "./pairs"

/** In blocks, so that each test is short on a busy machine. */
const BLOCKS = [0, 100, 200, 300]
const BLOCK = 100

const isDeletion = ({ action }: QueueRow) => action === "delete"
const knownFields: Record<string, readonly string[]> = Object.fromEntries(
  Object.entries(KINDS).map(([kind, { fields }]) => [kind, fields]),
)
const show = (value: Json | undefined) => JSON.stringify(value)
/** Written once in a pair, so that it can be looked for. */
const isText = (value: Json | undefined): value is string =>
  typeof value === "string" && / \d+$/u.test(value)

const isIn = (value: Json, list: readonly { readonly fields?: Fields }[]) =>
  list.some(({ fields }) => Object.values(fields ?? {}).includes(value))

/** The changes of the account, as the phones of the student will see them. */
const readAll = (sent: Compared["sent"]) => sent.records

/**
 * What the comparison owes the student, read from the outside: the two sides
 * before, the device after, and the account once it received the queue.
 */
function findMistakes(pair: Pair, compared: Compared): string[] {
  const { state, device, common, isAhead } = pair
  const { result, before, after, sent, again, downloaded, copy } = compared
  const mistakes: string[] = []
  const say = (sentence: string) => mistakes.push(sentence)
  const inAccount = readAll(sent)
  const isJoining = common === null
  const point = common ?? 0
  const rowsBefore = device.queue ?? []
  const isSaid = (value: Json) =>
    result.differences.some(
      ({ onDevice, inAccount: kept }) => onDevice === value || kept === value,
    )
  const isOffered = (value: Json) =>
    after.offers.some(
      ({ fields, tasks }) => isIn(value, [{ fields }]) || isIn(value, tasks),
    )
  const getStored = (kind: string, record: string) =>
    state.records.find((one) => one.kind === kind && one.record === record)
  const isOlderThanBackup = (kind: string, record: string, name: string) => {
    const stored = getStored(kind, record)
    const field = stored && "fields" in stored && stored.fields[name]
    return field && field.version <= point
  }
  const getMarker = (kind: string, fields: Fields, record: string) => {
    const own = getStored(kind, record)
    if (own && "deleted" in own) return own
    const owner = fields["owner"] as { personalEvent?: string } | undefined
    const event = getStored("personalEvent", owner?.personalEvent ?? "")
    return event && "deleted" in event ? event : null
  }

  // 1. A text of the device is somewhere the student can see it.
  for (const { kind, record, fields } of before.records)
    for (const [name, value] of Object.entries(fields)) {
      if (!isText(value)) continue
      const where = `${kind} ${record} ${name} ${value}`
      if (isAhead && isOlderThanBackup(kind, record, name) && kind !== "deck") {
        const row = rowsBefore.find(
          (one) => one.kind === kind && one.record === record,
        )
        if (!row && !isIn(value, inAccount)) say(`not sent back: ${where}`)
      }
      if (isIn(value, after.records)) {
        // Here, and not in the account: a row must say why, known or not.
        const isWaited = after.queue.some(
          (row) =>
            row.fields.includes(name) &&
            isIn(value, [find(after.records, row) ?? {}]),
        )
        // The account took an edit of an item that this download does not hold yet: a
        // later page brings it.
        const isAccepted =
          !find(downloaded, { kind, record }) &&
          after.queue.some(
            (row) =>
              row.kind === kind &&
              row.record === record &&
              row.accepted !== null,
          )
        if (!isIn(value, inAccount) && !isWaited && !isAccepted)
          say(`only here: ${where}`)
        continue
      }
      // What a newer app wrote cannot be said: that app sends its own value.
      const there = find(downloaded, { kind, record })?.fields
      if (!Object.hasOwn(KINDS, kind) && there?.[name] !== undefined) continue
      const isCopied = isIn(value, copy ?? [])
      const { sheet } = result
      const isOnSheet = sheet?.notKept.some(
        ({ onDevice }) => onDevice === value,
      )
      if (isJoining && !isOffered(value) && !isCopied && !isOnSheet)
        say(`in no copy, and not on the sheet: ${where}`)
      if (isSaid(value) || isOffered(value)) continue
      const row = rowsBefore.find(
        (one) =>
          one.kind === kind &&
          one.record === record &&
          one.fields.includes(name),
      )
      if (row) {
        const marker = getMarker(kind, fields, record)
        // Accepted, then deleted knowing it, and the download holds both.
        if (!marker || row.accepted === null || row.accepted > point)
          say(`an edit is lost: ${where}`)
        continue
      }
      if (isJoining) {
        say(`lost when joining: ${where}`)
        continue
      }
      const stored = getStored(kind, record)
      const marker = getMarker(kind, fields, record)
      if (marker) {
        if (isAhead && marker.version > point) say(`deleted unseen: ${where}`)
        continue
      }
      // The account went on, and this device had nothing that it lost.
      if (isAhead || common === 0 || !stored) say(`lost: ${where}`)
    }

  // 2. A text of the account stays, unless a later one takes its place.
  for (const { kind, record, fields } of downloaded)
    for (const [name, value] of Object.entries(fields ?? {})) {
      if (!isText(value) || isIn(value, inAccount) || isSaid(value)) continue
      const row = rowsBefore.find(
        (one) =>
          one.kind === kind &&
          one.record === record &&
          (one.fields.includes(name) || isDeletion(one)),
      )
      const owner = fields?.["owner"] as { personalEvent?: string } | undefined
      const isEventDeleted = rowsBefore.some(
        (one) => isDeletion(one) && one.record === owner?.personalEvent,
      )
      if (row || isEventDeleted) continue
      const stored = getStored(kind, record)
      const version =
        stored && "fields" in stored ? (stored.fields[name]?.version ?? 0) : 0
      if (!isAhead || version > point)
        say(`the account lost: ${kind} ${record} ${name} ${value}`)
    }

  // 3. What is not in the queue is the same on both sides.
  for (const item of after.records) {
    const there = find(inAccount, item) as AnyRecord | undefined
    const rows = after.queue.filter(
      ({ kind, record }) => kind === item.kind && record === item.record,
    )
    if (!there?.fields) {
      const isKnown = Object.hasOwn(KINDS, item.kind)
      if (isKnown && rows.length === 0) say(`never sent: ${item.record}`)
      continue
    }
    for (const [name, value] of Object.entries(there.fields)) {
      if (rows.some(({ fields }) => fields.includes(name))) continue
      if (show(item.fields[name]) !== show(value))
        say(`two values: ${item.kind} ${item.record} ${name}`)
    }
  }
  for (const item of inAccount)
    if (item.fields && !find(after.records, item))
      say(`missing here: ${item.kind} ${item.record}`)

  // 4. The queue: the student's rows keep their id and time, the others none.
  for (const row of after.queue) {
    const old = rowsBefore.find(({ id }) => id === row.id)
    if (!old && row.at !== null && row.kind !== "calendar")
      say(`a repair has a time: ${row.id}`)
    if (old && old.at !== row.at) say(`another time: ${row.id}`)
    if (common !== null && row.seen > common) say(`seen too much: ${row.id}`)
    if (common !== null && row.accepted !== null && row.accepted <= common)
      say(`in the account already: ${row.id}`)
    if (row.accepted !== null && isJoining)
      say(`accepted by another account: ${row.id}`)
    // In a creation it would leave at once, from a version that cannot say it.
    if (
      !old &&
      row.action === "create" &&
      Object.hasOwn(KINDS, row.kind) &&
      row.fields.some((name) => !knownFields[row.kind]?.includes(name))
    )
      say(`newer field: ${row.id}`)
  }
  for (const row of rowsBefore) {
    const isKept = after.queue.some(({ id }) => id === row.id)
    const item = { kind: row.kind, record: row.record }
    if (isKept || row.accepted !== null || getStored(row.kind, row.record))
      continue
    const own = find(before.records, item)
    const isGone = own && getMarker(row.kind, own.fields ?? {}, row.record)
    if (!isGone && !isDeletion(row)) say(`a row is gone: ${row.id}`)
  }
  if (sent.results.some(({ status }) => status === "refused"))
    say(`refused: ${JSON.stringify(sent.results)}`)

  // 5. An event keeps its tasks together, and a merged calendar is gone.
  for (const { kind, record, fields } of after.records) {
    const owner = fields["owner"] as { personalEvent?: string } | undefined
    const event = { kind: "personalEvent", record: owner?.personalEvent ?? "" }
    const known = find(before.records, event) ?? find(downloaded, event)
    if (owner?.personalEvent && known && !find(after.records, event))
      say(`a task without its event: ${record}`)
    const marker = getStored(kind, record)
    if (kind !== "deck" && marker && "deleted" in marker)
      say(`deleted, and still here: ${kind} ${record}`)
  }
  const servers = after.records.flatMap(({ kind, calendar }) =>
    kind === "calendar" && calendar ? [calendar.id] : [],
  )
  if (new Set(servers).size !== servers.length) say("a calendar is there twice")

  // 6. The sheet names what the queue sends.
  if (isJoining) {
    const created = (kind: string) =>
      after.queue.filter((row) => row.kind === kind && row.action === "create")
        .length
    const { sheet } = result
    const added = sheet?.added
    if ((added?.tasks ?? 0) < created("task")) say("tasks not counted")
    if ((added?.personalEvents ?? 0) < created("personalEvent"))
      say("events not counted")
    if ((added?.calendars.length ?? 0) < created("calendar"))
      say("calendars not counted")
    const isFilled = after.queue.some(
      (row) =>
        row.action === "set" &&
        row.fields.some((name) =>
          isText(find(after.records, row)?.fields?.[name]),
        ),
    )
    if (isFilled && !sheet) say("sent without asking")
    if (sheet && sheet.notKept.length > 0 && !device.setAside)
      say("the sheet speaks of values that a copy holds")
    if (
      state.records.some((one) => "fields" in one) &&
      before.records.length > 0
    )
      if (!after.setAside) say("no copy set aside")
    // Only [Do not add] may replace one, and every pair here is added.
    const earlier = device.setAside
    if (earlier && after.setAside?.savedAt !== earlier.savedAt)
      say("the copy has another date")
    if (earlier && show(copy) !== show(earlier.records))
      say("the copy holds something else")

    // The tasks of the device come after those of the account.
    const places = (list: readonly { fields?: Fields }[]) =>
      list.map((one) => show(one.fields?.["position"]) ?? "")
    const isTask = ({ kind }: { kind: string }) => kind === "task"
    const theirs = downloaded.filter((one) => isTask(one) && one.fields)
    const ours = after.records.filter(
      (one) => isTask(one) && !find(theirs, one),
    )
    const last = places(theirs).toSorted().at(-1) ?? ""
    if (places(ours).some((place) => place <= last)) say("a task is not last")
  }

  // 7. A second time, there is nothing to do.
  if (again.add.length > 0)
    say(`again: ${again.add.map((one) => one.do).join()}`)
  if (again.sheet) say("asks twice")
  return mistakes
}

const SCENES = { joining: createJoining, resuming: createResuming }

async function run(scene: keyof typeof SCENES, seed: number, faulty?: Compare) {
  const pair = SCENES[scene](createRandom(seed))
  const compared = await compareWith(
    pair.device,
    pair.state,
    faulty && { run: faulty },
  )
  return findMistakes(pair, compared)
}

describe("random pairs of data sets", { timeout: 30_000 }, () => {
  const blocks = BLOCKS.flatMap((from) => [
    { scene: "joining" as const, from },
    { scene: "resuming" as const, from },
  ])
  it.each(blocks)(
    "$scene, after $from: nothing typed disappears, and a second time changes nothing",
    async ({ scene, from }) => {
      for (let seed = from + 1; seed <= from + BLOCK; seed += 1)
        expect({ seed, mistakes: await run(scene, seed) }).toEqual({
          seed,
          mistakes: [],
        })
    },
  )
})

/** `compare`, given something else, or with an answer changed. */
const reads =
  (change: (input: ComparisonInput) => Partial<ComparisonInput>): Compare =>
  (input) =>
    compare({ ...input, ...change(input) })
const answers =
  (
    change: (result: Comparison, input: ComparisonInput) => Partial<Comparison>,
  ): Compare =>
  (input) => {
    const result = compare(input)
    return { ...result, ...change(result, input) }
  }
const without = (isGone: (operation: SyncOperation) => boolean) =>
  answers(({ add }) => ({ add: add.filter((one) => !isGone(one)) }))
const changeRows = (change: (row: QueueRow) => QueueRow) =>
  answers(({ add }) => ({
    add: add.map((one) =>
      one.do === "queue" ? { ...one, row: change(one.row) } : one,
    ),
  }))
const readsMemory = (
  change: (
    memory: NonNullable<ComparisonInput["device"]["memory"]>,
  ) => Partial<NonNullable<ComparisonInput["device"]["memory"]>>,
) =>
  reads(({ device }) => ({
    device: {
      ...device,
      memory: device.memory && { ...device.memory, ...change(device.memory) },
    },
  }))
const readsQueue = (
  change: (queue: readonly QueueRow[]) => readonly QueueRow[],
) =>
  reads(({ device }) => ({
    device: { ...device, queue: change(device.queue) },
  }))
const readsAccount = (change: (record: AnyRecord) => AnyRecord) =>
  reads(({ downloaded }) => ({ downloaded: downloaded.map(change) }))

const replacesCopy = (isFaulty: (result: Comparison) => boolean) =>
  answers((result, { device, now }) => ({
    add:
      device.setAside && isFaulty(result)
        ? [{ do: "setAside", savedAt: now }, ...result.add]
        : result.add,
  }))

const showsNotKept = (
  list: (result: Comparison) => Comparison["differences"],
) =>
  answers((result) => ({
    sheet: result.sheet && { ...result.sheet, notKept: list(result) },
  }))

const PLANTED: {
  rule: string
  mistake: string
  scene: keyof typeof SCENES
  faulty: Compare
}[] = [
  {
    rule: "the common point counts the present epoch of each side",
    mistake: "only the restores of the device are read",
    scene: "resuming",
    faulty: readsMemory(({ position }) => ({ epoch: "?", position })),
  },
  {
    rule: "a device ahead sends back what differs",
    mistake: "the account always wins",
    scene: "resuming",
    faulty: readsMemory(() => ({ position: 1 })),
  },
  {
    rule: "the common point of a restore",
    mistake: "the position of the device is taken instead",
    scene: "resuming",
    faulty: changeRows((row) => ({ ...row, seen: 100 })),
  },
  {
    rule: "without an epoch in common nothing is replaced",
    mistake: "a difference is not said",
    scene: "resuming",
    faulty: answers(() => ({ differences: [] })),
  },
  {
    rule: "an accepted edit that the server lost waits again",
    mistake: "it is dropped",
    scene: "resuming",
    faulty: readsQueue((queue) =>
      queue.filter(({ accepted }) => accepted === null),
    ),
  },
  {
    rule: "a waiting edit keeps its id and its time",
    mistake: "it becomes a repair",
    scene: "resuming",
    faulty: changeRows((row) => ({ ...row, at: null })),
  },
  {
    rule: "a field is left to its waiting or refused row",
    mistake: "refused rows are forgotten",
    scene: "resuming",
    faulty: readsQueue((queue) =>
      queue.filter(({ refused }) => refused.length === 0),
    ),
  },
  {
    rule: "a field with a waiting or refused row is left to that row",
    mistake: "every row is forgotten",
    scene: "resuming",
    faulty: readsQueue(() => []),
  },
  {
    rule: "a deletion wins",
    mistake: "the item stays",
    scene: "resuming",
    faulty: without((one) => one.do === "remove"),
  },
  {
    rule: "the text of a deletion that had not seen it is offered back",
    mistake: "no offer",
    scene: "resuming",
    faulty: without((one) => one.do === "offer"),
  },
  {
    rule: "a deletion that waits is not undone",
    mistake: "deletions are forgotten",
    scene: "resuming",
    faulty: readsQueue((queue) => queue.filter((row) => !isDeletion(row))),
  },
  {
    rule: "an edit never leaves before the creation of its item",
    mistake: "the repair goes to the end",
    scene: "resuming",
    faulty: answers(({ add }) => ({
      add: add.toSorted(
        (a, b) =>
          Number(a.do === "queue" && a.row.at === null) -
          Number(b.do === "queue" && b.row.at === null),
      ),
    })),
  },
  {
    rule: "a newer kind is kept and never sent",
    mistake: "it is removed here",
    scene: "resuming",
    faulty: answers(({ add }, { device }) => ({
      add: [
        ...add,
        ...device.records
          .filter(({ kind }) => kind === "deck")
          .map(({ kind, record }) => ({ do: "remove" as const, kind, record })),
      ],
    })),
  },
  {
    rule: "what the account lacks is sent",
    mistake: "nothing is sent",
    scene: "joining",
    faulty: without((one) => one.do === "queue"),
  },
  {
    rule: "the account's value is kept",
    mistake: "the device's value stays here",
    scene: "joining",
    faulty: answers(({ add }, { device }) => ({
      add: add.filter((one) => one.do !== "put" || !find(device.records, one)),
    })),
  },
  {
    rule: "the values that differ are said",
    mistake: "they are not",
    scene: "joining",
    faulty: answers(() => ({ differences: [] })),
  },
  {
    rule: "a cleared field stays cleared, and absent is not null",
    mistake: "null is read as absent",
    scene: "joining",
    faulty: readsAccount(({ fields, ...record }) => ({
      ...record,
      ...(fields && {
        fields: Object.fromEntries(
          Object.entries(fields).filter(([, value]) => value !== null),
        ),
      }),
    })),
  },
  {
    rule: "a joining item only fills",
    mistake: "it has the time of the sign-in",
    scene: "joining",
    faulty: (input) => changeRows((row) => ({ ...row, at: input.now }))(input),
  },
  {
    rule: "one calendar for one school timetable",
    mistake: "the calendar of the server is not looked at",
    scene: "joining",
    faulty: readsAccount((record) =>
      record.calendar ? { ...record, calendar: null } : record,
    ),
  },
  {
    rule: "the account remembers merged calendars",
    mistake: "the memory is not read",
    scene: "joining",
    faulty: readsAccount(({ mergedInto, ...record }) =>
      mergedInto === undefined ? record : { ...record, kind: "forgotten" },
    ),
  },
  {
    rule: "tasks go after those of the account",
    mistake: "they stay where they were",
    scene: "joining",
    faulty: answers(({ add }) => ({
      add: add.map((one) => {
        if (one.do !== "put" || one.kind !== "task") return one
        const { position: _, ...fields } = one.fields
        return { ...one, fields }
      }),
    })),
  },
  {
    rule: "a task follows its event",
    mistake: "the owner is not moved",
    scene: "joining",
    faulty: answers(({ add }, { device }) => ({
      add: add.map((one) => {
        const old = one.do === "put" && find(device.records, one)
        if (!old || one.do !== "put" || one.kind !== "task") return one
        const { owner: _, ...fields } = one.fields
        return { ...one, fields }
      }),
    })),
  },
  {
    rule: "the text of a deletion is offered back when joining",
    mistake: "no offer",
    scene: "joining",
    faulty: without((one) => one.do === "offer"),
  },
  {
    rule: "nothing leaves before the student agrees",
    mistake: "no sheet",
    scene: "joining",
    faulty: answers(() => ({ sheet: null })),
  },
  {
    rule: "a copy is set aside before joining a full account",
    mistake: "no copy",
    scene: "joining",
    faulty: without((one) => one.do === "setAside"),
  },
  {
    rule: "a copy that is already there stays",
    mistake: "[Add] replaces it",
    scene: "joining",
    faulty: replacesCopy(({ sheet }) => sheet !== null),
  },
  {
    rule: "a copy that is already there stays",
    mistake: "a joining without a question replaces it",
    scene: "joining",
    faulty: replacesCopy(({ sheet }) => sheet === null),
  },
  {
    rule: "the sheet shows the values that no copy will hold",
    mistake: "it does not",
    scene: "joining",
    faulty: showsNotKept(() => []),
  },
  {
    rule: "the sheet shows only the values that no copy will hold",
    mistake: "it shows every value that differs",
    scene: "joining",
    faulty: showsNotKept(({ differences }) => differences),
  },
]

describe(
  "a planted mistake is found by the same pairs",
  { timeout: 30_000 },
  () => {
    it.each(PLANTED)("$rule: $mistake", async ({ scene, faulty }) => {
      let found = 0
      for (let seed = 1; seed <= BLOCK && found === 0; seed += 1)
        // A mistake may also be one that the model of the server refuses.
        found = await run(scene, seed, faulty).then(
          (mistakes) => mistakes.length,
          () => 1,
        )
      expect(found).toBeGreaterThan(0)
    })
  },
)
