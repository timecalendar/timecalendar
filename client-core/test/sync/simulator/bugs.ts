import { type Plugin, runnerImport } from "vite"
import { type App, loadOldApp } from "./apps"
import { ASKED_AGAIN_BUGS } from "./askedAgainBugs"
import { GONE_WITH_EVENT_BUGS } from "./goneWithEventBugs"
import { BOTH_TEXTS_BUGS } from "./bothTextsBugs"
import { EXCUSE_BUGS } from "./excuseBugs"
import { SHOWN_TASK_BUGS } from "./shownTaskBugs"
import { WITH_EVENT_BUGS } from "./withEventBugs"
import { MOVED_TO_DELETED_BUGS } from "./movedToDeletedBugs"
import { SERIES_BUGS } from "./seriesBugs"
import { SERIES_EDIT_BUGS } from "./seriesEditBugs"
import type { WorldOptions } from "./world"

// The 54 bugs of the research (X06, `sim/x06-mutants.ts`), planted again in the
// code that ships. The research had three designs, so several of them are the same
// mistake: each one is written once here, with all its names there.

const ENGINE = "src/sync/engine"
const SERVER = "test/sync/simulator/server.ts"
const COMPARISON = "src/sync/comparison"
const WORLD = "test/sync/simulator/world.ts"

type Patch = readonly [file: string, find: string, replace: string]
export type Bug = {
  readonly name: string
  readonly what: string
  /** Its names in the research, or none for a rule that is newer than it. */
  readonly research: readonly string[]
  readonly patches: readonly Patch[]
  /** Two tabs at once show it in some orders only: this many are tried. */
  readonly orders?: number
}

/** The usual order, when a bug does not depend on it. */
export const getOrders = ({ orders }: Bug): readonly WorldOptions["order"][] =>
  orders ? Array.from({ length: orders }, (_, n) => n + 1) : [undefined]

const inBoth = (name: string) => [`F1/${name}`, `F3/${name}`]
const inThree = (name: string) => [...inBoth(name), `F2/${name}`]

/**
 * The line of a text that came back beside another one does not take its id, so only
 * `besideRef` finds it. With the id, `restoredRef` finds it too.
 */
const LINE_KEEPS_ITS_ID: Patch = [
  `${ENGINE}/offers.ts`,
  "moved.set(keyOf(item), earlier)",
  "void earlier",
]

export const RESEARCH_BUGS: readonly Bug[] = [
  {
    name: "zero",
    what: "a repair replaces a value that another repair wrote",
    research: ["F3T/zero", "F2/zero"],
    patches: [
      [
        SERVER,
        "(change.at === null || present.typed > typed)",
        "present.typed > typed",
      ],
    ],
  },
  {
    name: "noProof",
    what: "the server does not count as seen what a replaced edit wrote",
    research: ["F3T/noProof"],
    patches: [
      [
        SERVER,
        "for (const id of getReplaced(change)) {",
        "for (const id of []) {",
      ],
    ],
  },
  {
    name: "noCap",
    what: "`seen` stays above the restore point",
    research: ["F3T/noCap", "F2/noCap"],
    patches: [
      [
        `${COMPARISON}/history.ts`,
        "seen: Math.min(row.seen, commonPoint)",
        "seen: row.seen",
      ],
    ],
  },
  {
    name: "noAccepted",
    what: "a new edit does not count its own accepted version as seen",
    research: ["F3T/noAccepted"],
    patches: [
      [
        `${ENGINE}/queueEdit.ts`,
        "          getOwnVersion(own, field),\n        ),",
        "          isRepair ? getOwnVersion(own, field) : 0,\n        ),",
      ],
    ],
  },
  {
    name: "noIds",
    what: "the server does not remember the ids of the changes",
    research: ["F3T/noIds", ...inThree("noIds")],
    patches: [
      [SERVER, "const first = known.get(change.id)", "const first = undefined"],
    ],
  },
  {
    name: "also",
    what: "a new edit forgets the ids it replaces",
    research: ["F3T/also", "F3/also"],
    patches: [[`${ENGINE}/queueEdit.ts`, "replaced: before,", "replaced: [],"]],
  },
  {
    name: "alsoDelete",
    what: "a deletion forgets the ids it replaces",
    research: ["F3/alsoDelete"],
    patches: [
      [
        `${ENGINE}/queueEdit.ts`,
        "{ replaced, removed },",
        "{ replaced: [], removed },",
      ],
    ],
  },
  {
    name: "alsoServer",
    what: "the server applies an edit that another one already replaced",
    research: ["F3/alsoServer"],
    patches: [
      [
        SERVER,
        "for (const id of getReplaced(change))\n",
        "for (const id of [])\n",
      ],
    ],
  },
  {
    name: "noRepair",
    what: "after a restore, nobody gives back what the server forgot",
    research: ["F3T/noRepair", ...inThree("noRepair")],
    patches: [
      [
        `${COMPARISON}/history.ts`,
        "memory.position > commonPoint",
        "memory.position > commonPoint && false",
      ],
    ],
  },
  {
    name: "absent",
    what: "an item missing from a full download is deleted here",
    research: inThree("absent"),
    patches: [
      [
        `${COMPARISON}/items.ts`,
        "    plan.rows.set(key, [repair, ...edits])\n",
        "    plan.remove(key)\n",
      ],
    ],
  },
  {
    name: "createId",
    what: "a comparison creates again, under a new id, an item already waiting",
    research: inBoth("createId"),
    patches: [
      [
        `${COMPARISON}/items.ts`,
        "  if (!creation || isPart) {",
        "  if (true) {",
      ],
    ],
  },
  {
    name: "forgets",
    what: "an accepted edit is forgotten before the position passes it",
    research: inBoth("forgets"),
    patches: [
      [
        `${ENGINE}/answer.ts`,
        "accepted !== null && accepted <= position",
        "accepted !== null",
      ],
    ],
  },
  {
    name: "newId",
    what: "a new id at every try",
    research: inThree("newId"),
    patches: [
      [
        `${ENGINE}/client.ts`,
        "const { changes } = outgoing\n",
        `if (outgoing.changes.length > 0 && !this.isRenamed) {
          this.isRenamed = true
          const sent = new Set(outgoing.changes.map(({ id }) => id))
          const rows = snapshot.queue.filter(({ id }) => sent.has(id))
          await this.#apply([
            { do: "unqueue", ids: [...sent] },
            ...rows.map((row) => ({
              do: "queue",
              row: { ...row, id: this.#options.platform.newId() },
            })),
          ], snapshot)
          continue
        }
        this.isRenamed = false
        const { changes } = outgoing\n`,
      ],
    ],
  },
  {
    name: "overwrites",
    what: "a download replaces a value that is not sent yet",
    research: inThree("overwrites"),
    patches: [
      [
        `${ENGINE}/answer.ts`,
        "Object.entries(fields).filter(([name]) => !own.has(name))",
        "Object.entries(fields)",
      ],
    ],
  },
  {
    name: "oldEpoch",
    what: "the server keeps its epoch after a restore",
    research: inThree("oldEpoch"),
    patches: [
      [
        SERVER,
        "for (const account of accounts.values()) startEpoch(account, newId())",
        "",
      ],
    ],
  },
  {
    name: "noFull",
    what: "an updated app does not download everything again",
    research: inThree("noFull"),
    patches: [
      [
        `${ENGINE}/client.ts`,
        "if (memory.format !== this.#format) {",
        "if (false) {",
      ],
    ],
  },
  {
    name: "undelete",
    what: "a download brings back an item whose deletion is not sent yet",
    research: inThree("undelete"),
    patches: [[`${ENGINE}/answer.ts`, "if (rows.some(isDeleting) || ", "if ("]],
  },
  {
    name: "allFields",
    what: "an edit of one field also sends the others",
    research: inBoth("allFields"),
    patches: [
      [
        `${ENGINE}/queueEdit.ts`,
        "return Object.keys(fields).flatMap((field) => {",
        "return Object.keys({ ...records[0]?.fields, ...fields }).flatMap((field) => {",
      ],
      [
        `${ENGINE}/queueEdit.ts`,
        "{ memory, rows, now, newId }: Context,\n): Operations {",
        "{ memory, rows, records, now, newId }: Context,\n): Operations {",
      ],
    ],
  },
  {
    name: "tasks",
    what: "the server keeps the tasks of a deleted event",
    research: inBoth("tasks"),
    patches: [
      [
        SERVER,
        'if (kind === "personalEvent")\n      items.push(',
        "if (false)\n      items.push(",
      ],
    ],
  },
  {
    name: "movedTask",
    what: "an event is deleted with a task that was moved to it, and nobody says so",
    research: [],
    patches: [
      [SERVER, '...(item === items[0] ? [] : ["owner"]),', ""],
      // The list of tasks says so too.
      [SERVER, "        isNotShown(item) ||\n", ""],
    ],
  },
  {
    name: "creation",
    what: "a creation sends every field of the item, not the ones it names",
    research: ["F3/creation"],
    patches: [
      [
        `${ENGINE}/request.ts`,
        "    row.fields.flatMap((field) => {",
        '    (row.action === "create" ? Object.keys(record.fields) : row.fields).flatMap((field) => {',
      ],
    ],
  },
  {
    name: "asNull",
    what: "a value that is no longer here is sent as an empty one",
    research: ["F3/asNull"],
    patches: [
      [
        `${ENGINE}/request.ts`,
        "return value === undefined ? [] : [[field, value] as const]",
        "return [[field, value ?? null]]",
      ],
      [
        `${ENGINE}/request.ts`,
        "const values = record ? getValues(row, record) : {}",
        "const values = getValues(row, record ?? { ...row, fields: {} })",
      ],
    ],
  },
  {
    name: "marker",
    what: "the deletion of an item that the server never knew leaves no trace",
    research: ["F3/marker"],
    patches: [
      [
        SERVER,
        "if (live.length === 0 || !isLive(items[0])) mark(kind, record)",
        "",
      ],
    ],
  },
  {
    name: "sameRow",
    what: "a second edit takes the id of the first one",
    research: ["F3/sameRow"],
    patches: [
      [
        `${ENGINE}/queueEdit.ts`,
        '        id: newId(),\n        action: "set",',
        '        id: before.find(isOnlyHere)?.id ?? newId(),\n        action: "set",',
      ],
    ],
  },
  {
    name: "firstTime",
    what: "an edit keeps the time of the one it replaces",
    research: ["F2/firstTime"],
    patches: [
      [
        `${ENGINE}/queueEdit.ts`,
        "at: isRepair ? getRepairTime(before) : now,",
        "at: isRepair ? getRepairTime(before) : (rows.find((row) => isAbout(row, field))?.at ?? now),",
      ],
    ],
  },
  {
    name: "noRaise",
    what: "an accepted edit does not give its version to the next one",
    research: ["F2/noRaise"],
    patches: [
      [
        `${ENGINE}/answer.ts`,
        "seen: Math.max(later.seen, version)",
        "seen: later.seen",
      ],
    ],
  },
  {
    name: "deletes",
    what: "a deletion that comes from the account is queued as one of the student",
    research: ["F2/deletes"],
    patches: [
      [
        `${ENGINE}/offers.ts`,
        "    draft.unqueue(rows)\n    draft.remove(ref)\n",
        `  draft.unqueue(rows)
  draft.remove(ref)
  draft.enqueue({
    ...ref, id: crypto.randomUUID(), action: "delete", fields: [],
    at: new Date().toISOString(), seen: 0, replaces: [], accepted: null, refused: [],
  })\n`,
      ],
    ],
  },
  {
    name: "noCount",
    what: "the number of items is not compared",
    research: ["F2/noCount"],
    patches: [
      [
        `${ENGINE}/client.ts`,
        "if (!this.#isCountDue || inAccount === null) return true",
        "return true",
      ],
    ],
  },
  {
    name: "byName",
    what: "an answer also ends a later edit of the same field",
    research: ["F2/byName"],
    patches: [
      [
        `${ENGINE}/answer.ts`,
        "  const row = draft.row(change.id)\n\n",
        `  const row = draft.row(change.id)
  draft.unqueue(draft.rowsOf(change).filter((one) =>
    one.id !== change.id && one.fields.some((name) => name in (change.set ?? {}))))\n\n`,
      ],
    ],
  },
  {
    name: "echo",
    what: "a value that comes from the account is queued as one of the student",
    research: ["F2/echo"],
    patches: [
      [
        `${ENGINE}/answer.ts`,
        "  draft.put({\n    ...ref,\n    fields: withoutFieldsOf(",
        `  for (const name of Object.keys(fields))
    if (name in withoutFieldsOf(later, fields)) draft.enqueue({
      ...ref, id: crypto.randomUUID(), action: "set", fields: [name],
      at: new Date().toISOString(), seen: 0, replaces: [], accepted: null, refused: [],
    })
  draft.put({\n    ...ref,\n    fields: withoutFieldsOf(`,
      ],
    ],
  },
]

/** Rules that are newer than the research: the contract, and what was found here. */
export const NEW_BUGS: readonly Bug[] = [
  {
    name: "replacedIsOlder",
    what: "a copied phone hears that a newer text won, although the item is deleted",
    research: [],
    patches: [
      [
        SERVER,
        'const isGone = change.delete || result.status === "gone"',
        "const isGone = change.delete",
      ],
    ],
  },
  ...SERIES_BUGS,
  ...SERIES_EDIT_BUGS,
  ...MOVED_TO_DELETED_BUGS,
  ...WITH_EVENT_BUGS,
  ...SHOWN_TASK_BUGS,
  ...ASKED_AGAIN_BUGS,
  ...GONE_WITH_EVENT_BUGS,
  ...EXCUSE_BUGS,
  ...BOTH_TEXTS_BUGS,
  {
    name: "saysNothingNew",
    what: "a device that hears of a restore offers nothing that it did not offer before",
    research: [],
    patches: [
      [
        "src/sync/comparison/compare.ts",
        "    now,\n  })\n  return {\n    sheet: null,",
        "    now,\n  })\n  if (isRestored) for (const one of plan.offers) if (!device.offers.some((old) => keyOf(old) === keyOf(one))) plan.dropOffer(one)\n  return {\n    sheet: null,",
      ],
    ],
  },
  {
    name: "oldLineTakesNewOne",
    what: "a text that the student asked for loses, and its new line ends with the first one, after 30 days",
    research: [],
    patches: [
      [
        "src/sync/engine/offers.ts",
        "      if (!isAwaited(items, sendingRows)) draft.dropOffer(offer)\n",
        "      if (!isAwaited(items, sendingRows)) {\n        draft.dropOffer(offer)\n        if (Date.parse(before.now) - Date.parse(offer.offeredAt) > DAYS_OFFERED * DAY) for (const one of draft.offers) if (!one.restored) draft.dropOffer(one)\n      }\n",
      ],
    ],
  },
  {
    name: "forgetsAfterRestore",
    what: "a device forgets a text it was told of, because the server was restored since",
    research: [],
    patches: [
      [
        "src/sync/comparison/compare.ts",
        "  })\n  sendMissing(plan, account)\n",
        "  })\n  sendMissing(plan, account)\n  if (isRestored) for (const one of device.offers) plan.dropOffer(one)\n",
      ],
    ],
  },
  {
    name: "stateNotRead",
    what: "a tab reads the queue again, and goes on saying what it said before",
    research: [],
    patches: [
      [
        `${ENGINE}/client.ts`,
        "      if (missing.length === 0) {\n        this.#show(snapshot)\n",
        "      if (missing.length === 0) {\n        this.#shown = snapshot\n",
      ],
    ],
  },
  {
    name: "offeredTaskAlone",
    what: "the event of an offered task meets one of the account, and [Do not add] leaves the task to the old one",
    research: [],
    patches: [["src/sync/comparison/compare.ts", ", ...renamedOffers]", "]"]],
  },
  {
    name: "closedTaskJoins",
    what: "the text of an event comes back, and its line takes a closed one of a task that nobody asked for",
    research: [],
    patches: [
      [
        `${ENGINE}/offers.ts`,
        "  if (!isEnded) draft.offer({ ...line, closed: true, restored: isBack })",
        `  if (!isEnded) {
    const other = draft.offers.filter(
      (one) => one.kind === "task" && one.closed && !one.restored,
    )
    const tasks = [...line.tasks, ...other]
    draft.offer({ ...line, tasks, closed: true, restored: isBack })
  }`,
      ],
    ],
  },
  {
    name: "lineOfNoItem",
    what: "the line of an event that came back beside another text names an id that is on no screen",
    research: [],
    patches: [
      [
        `${ENGINE}/offers.ts`,
        "moved.set(keyOf(item), earlier)",
        'moved.set(keyOf(item), item.kind === "personalEvent" ? crypto.randomUUID() : earlier)',
      ],
    ],
  },
  {
    name: "erasedLeft",
    what: "a device leaves an erased account without a word",
    research: [],
    patches: [
      [`${ENGINE}/client.ts`, "isAccountErased(memory) || isAcc", "isAcc"],
    ],
  },
  {
    name: "replacedAccount",
    what: "the server says that an erased account belongs to somebody else, once it is started again",
    research: [],
    patches: [
      [SERVER, "closedIds.has(asked) ||", "account || closedIds.has(asked) ||"],
    ],
  },
  {
    name: "forgottenEmptied",
    what: "a device whose account the server does not know loses its data",
    research: [],
    patches: [
      [
        `${ENGINE}/client.ts`,
        '    if (code === "OTHER_ACCOUNT") {',
        `    if (code === "ACCOUNT_NOT_STARTED")
      await this.#write(() => [{ do: "erase", parts: ["records"] }])
    if (code === "OTHER_ACCOUNT") {`,
      ],
    ],
  },
  {
    name: "emptiedTakesAll",
    what: "a row without a value takes every other one with it, before the server is asked",
    research: [],
    patches: [
      [
        `${ENGINE}/client.ts`,
        "ids: outgoing.emptied.map(({ id }) => id)",
        "ids: snapshot.queue.map(({ id }) => id)",
      ],
    ],
  },
  {
    name: "forgottenWithoutEdits",
    what: "a device whose account the server does not know loses its edits",
    research: [],
    patches: [
      [
        `${ENGINE}/client.ts`,
        '    if (code === "OTHER_ACCOUNT") {',
        `    if (code === "ACCOUNT_NOT_STARTED")
      await this.#write(() => [{ do: "erase", parts: ["queue"] }])
    if (code === "OTHER_ACCOUNT") {`,
      ],
    ],
  },
  {
    name: "closedLogin",
    what: "the server says that an erased account was deleted, once its student deleted the next one",
    research: [],
    patches: [
      [
        SERVER,
        "closed.has(person) && closedIds.get(asked) === person",
        "closed.has(person)",
      ],
    ],
  },
  {
    name: "unreadLeft",
    what: "a device leaves before the comparison that follows a restore",
    research: [],
    patches: [
      [
        `${ENGINE}/client.ts`,
        "!isInNoAccount && !isRestoreUnread(snapshot)",
        "!isInNoAccount",
      ],
    ],
  },
  {
    name: "unreadDeletion",
    what: "after an unread restore, a deletion that waits is not listed",
    research: [],
    patches: [[`${ENGINE}/client.ts`, "isInNoAccount ? [] : deletions", "[]"]],
  },
  {
    name: "unreadForgotten",
    what: "signing out forgets that the server was restored",
    research: [],
    patches: [
      [
        `${ENGINE}/client.ts`,
        "...this.#leaveDownload(snapshot),",
        '{ do: "erase", parts: ["download"] },',
      ],
    ],
  },
  {
    name: "refusalForgotten",
    what: "a refusal is forgotten when the account changes under the sheet",
    research: [],
    patches: [
      [
        `${ENGINE}/client.ts`,
        'choice === "doNotAdd" && comparison.doNotAdd.length > 0',
        "sheet !== null",
      ],
    ],
  },
  {
    name: "copyReplaced",
    what: "[Add], or a joining without a question, replaces the copy that is already set aside",
    research: [],
    patches: [
      [
        `${COMPARISON}/compare.ts`,
        "(isFull || differences.length > 0) && !device.setAside",
        "isFull || differences.length > 0",
      ],
    ],
  },
  {
    name: "copyKept",
    what: "[Do not add] leaves an older copy in the place of the data that it takes away",
    research: [],
    patches: [
      [
        `${COMPARISON}/compare.ts`,
        "const copy: SyncOperation[] = hasOwn",
        "const copy: SyncOperation[] = hasOwn && !device.setAside",
      ],
    ],
  },
  {
    name: "copyUnsaid",
    what: "the sheet does not say that a copy would be replaced",
    research: [],
    patches: [
      [
        `${COMPARISON}/compare.ts`,
        "replaces: hasOwn ? device.setAside : null",
        "replaces: null",
      ],
    ],
  },
  {
    name: "movedApart",
    what: "two copies of a device send the same moved edit under two ids",
    research: [],
    patches: [
      [
        `${ENGINE}/calendars.ts`,
        'getDerivedId("moved", change, into)',
        "crypto.randomUUID()",
      ],
    ],
  },
  {
    name: "discarded",
    what: "the text sent with a deletion is not read",
    research: [],
    patches: [
      [
        `${ENGINE}/offers.ts`,
        "  const { kind, record, discarded } = marker\n",
        "  const { kind, record, discarded } = (marker = { ...marker, discarded: undefined })\n",
      ],
    ],
  },
  {
    name: "unknownEvent",
    what: "the text of a task whose event is deleted here too is thrown away",
    research: [],
    patches: [[`${ENGINE}/offers.ts`, "!isKnown.has(", "!isEvent.has("]],
  },
  {
    name: "deletionSeen",
    what: "a deletion says that it saw what a repair still hides",
    research: [],
    patches: [
      [
        `${ENGINE}/queueEdit.ts`,
        "seen: getSeen(memory.position, replaced)",
        "seen: memory.position",
      ],
    ],
  },
  {
    name: "recordsLater",
    what: "a full page answers a change without the records that must come with it",
    research: [],
    patches: [[SERVER, "isSpread = false,", "isSpread = true,"]],
  },
  {
    name: "leftOutForgotten",
    what: "a text that the account left out goes with an item that another device deletes",
    research: [],
    patches: [
      [
        `${ENGINE}/offers.ts`,
        "return isLeftOut(ref, text[0]) && !isOffered",
        "return false",
      ],
    ],
  },
  {
    name: "seenTextLeftOut",
    what: "a text that another device saw and deleted is offered as if nobody had it",
    research: [],
    patches: [
      [
        `${ENGINE}/offers.ts`,
        "return isLeftOut(ref, text[0]) && !isOffered",
        "return !isOffered",
      ],
    ],
  },
  {
    name: "refusedOfferedTwice",
    what: "a text that the student replaced comes back beside a refused one",
    research: [],
    patches: [
      [
        `${ENGINE}/offers.ts`,
        `        row.accepted !== null &&
        // A repair is about one field. While it names that one, it was taken.
        (row.action === "create" || row.fields.length === 0) &&
`,
        "",
      ],
    ],
  },
  {
    name: "leftOutOfferedTwice",
    what: "after a restore, the text of a deleted item is in two lines",
    research: [],
    patches: [
      [
        `${ENGINE}/offers.ts`,
        "return isLeftOut(ref, text[0]) && !isOffered",
        "return isLeftOut(ref, text[0])",
      ],
    ],
  },
  {
    name: "closedLineHidden",
    what: "a joining moves a closed line, and no list shows it any more",
    research: [],
    patches: [
      [
        `${COMPARISON}/compare.ts`,
        'import { closeRestored } from "../engine/offers"',
        `import { closeRestored } from "../engine/offers"
import { getEarlierId } from "../engine/earlierOffers"`,
      ],
      [
        `${COMPARISON}/compare.ts`,
        `  const missing = sendMissing(plan, account)
  closeRestored(plan, (ref) => plan.records.get(keyOf(ref))?.fields, {
    offers: device.offers,
    records: device.records,
    queue: device.queue,
    now,
  })
`,
        `  const missing = sendMissing(plan, account)
  closeRestored(plan, (ref) => plan.records.get(keyOf(ref))?.fields, {
    offers: device.offers,
    records: device.records,
    queue: device.queue,
    now,
  })
  for (const offer of plan.offers) {
    if (!offer.closed || offer.restored) continue
    plan.dropOffer(offer)
    plan.offer({ ...offer, record: getEarlierId(offer), restored: true })
  }
`,
      ],
    ],
  },
  {
    name: "openLineClosed",
    what: "a full download moves an open line, and closes it",
    research: [],
    patches: [
      [
        `${COMPARISON}/compare.ts`,
        'import { closeRestored } from "../engine/offers"',
        `import { closeRestored } from "../engine/offers"
import { getEarlierId } from "../engine/earlierOffers"`,
      ],
      [
        `${COMPARISON}/compare.ts`,
        `    isDifferenceSaid: isUnknown,
  })
  sendMissing(plan, account)
  closeRestored(plan, (ref) => plan.records.get(keyOf(ref))?.fields, {
    offers: device.offers,
    records: device.records,
    queue: device.queue,
    now,
  })
`,
        `    isDifferenceSaid: isUnknown,
  })
  sendMissing(plan, account)
  closeRestored(plan, (ref) => plan.records.get(keyOf(ref))?.fields, {
    offers: device.offers,
    records: device.records,
    queue: device.queue,
    now,
  })
  for (const offer of plan.offers) {
    if (offer.closed || offer.restored) continue
    plan.dropOffer(offer)
    plan.offer({ ...offer, record: getEarlierId(offer), closed: true })
  }
`,
      ],
    ],
  },
  {
    name: "deletionSawAccepted",
    what: "a deletion says that it saw what an accepted change hides before its page came",
    research: [],
    patches: [
      [
        `${ENGINE}/queueEdit.ts`,
        "isLaterThan(row, position)",
        "isOnlyHere(row)",
      ],
    ],
  },
  {
    name: "acceptedIsSaved",
    what: "a sign-out says that an accepted change is in the account before its page came",
    research: [],
    patches: [
      [
        `${ENGINE}/client.ts`,
        "queue.map((row) => ({ ...row, accepted: null })),",
        "queue,",
      ],
    ],
  },
  {
    name: "unreadMerge",
    what: "an edit of a merged calendar is lost when the page does not hold the one that stays",
    research: [],
    patches: [
      [
        `${ENGINE}/answer.ts`,
        'one.status === "merged" ? one.into : []',
        "false ? one : []",
      ],
    ],
  },
  {
    name: "redated",
    what: "a corrected creation gives the time of the correction to every field",
    research: [],
    patches: [
      [
        `${ENGINE}/queueEdit.ts`,
        "? createAgain(creation, rows, changed, newId)",
        "? createAgain({ ...creation, at: context.now }, rows, changed, newId)",
      ],
    ],
  },
  {
    name: "addedAgainNow",
    what: "a calendar added again sends its waiting creation with the time of now",
    research: [],
    patches: [
      [
        `${ENGINE}/queueEdit.ts`,
        "  if (creation)\n    return [\n      ...createAgain(creation, rows,",
        "  if (creation)\n    return [\n      ...createAgain({ ...creation, at: now }, rows,",
      ],
    ],
  },
  {
    name: "leftBehind",
    what: "an edit refused with its creation stays refused when that one goes again",
    research: [],
    patches: [
      [
        `${ENGINE}/answer.ts`,
        "if (!isBehind && !isAgain) {",
        "if (!isAgain) {",
      ],
    ],
  },
  {
    name: "stuckWhole",
    what: "an edit refused with its creation is not sent again when it is corrected",
    research: [],
    patches: [
      [
        `${ENGINE}/queueEdit.ts`,
        'action === "set" && refused.some(({ field }) => field === null)',
        'action === "set" && refused.length < 0',
      ],
    ],
  },
  {
    name: "keepsCopy",
    what: "a device without the calendar that stays keeps the values of the copy",
    research: [],
    patches: [
      [
        `${ENGINE}/calendars.ts`,
        "if (!isUnknown || !draft.record(ref)) return",
        "return",
      ],
    ],
  },
  {
    name: "countWaits",
    what: "the items are not counted while an edit waits behind a refused creation",
    research: [],
    patches: [
      [
        `${ENGINE}/client.ts`,
        "if (isMoved || getSendable(queue).length > 0) return true",
        "if (isMoved || queue.some((row) => row.accepted === null && row.refused.length === 0)) return true",
      ],
    ],
  },
  {
    name: "mergeUndeletes",
    what: "a merge brings back a calendar whose deletion is not sent yet",
    research: [],
    patches: [
      [`${ENGINE}/calendars.ts`, "some(isDeleting)", "some(() => false)"],
    ],
  },
  {
    name: "ownText",
    what: "a text not sent yet is not offered back when its item is deleted",
    research: [],
    patches: [[`${ENGINE}/offers.ts`, "|| hasTextBeside(kind, own, {})", ""]],
  },
  {
    name: "forgetsOwn",
    what: "an older text replaces the one typed here, when a page ends between an event and its tasks",
    research: [],
    patches: [[`${ENGINE}/answer.ts`, "isCut: more", "isCut: false"]],
  },
  {
    name: "discardedTooShort",
    what: "a text that a deletion threw away is gone after 25 days, not 30",
    research: [],
    patches: [[SERVER, "deletedAt <= 30 * DAY", "deletedAt <= 25 * DAY"]],
  },
  {
    name: "locationNotKept",
    what: "a deletion throws a place away that it never saw, and keeps nothing",
    research: [],
    patches: [
      [
        SERVER,
        "(name) =>\n            (item.fields[name]?.version ?? 0) >",
        '(name) =>\n            name !== "location" &&\n            (item.fields[name]?.version ?? 0) >',
      ],
    ],
  },
  {
    name: "savesHalf",
    what: "the position of a page is saved although other pages follow",
    research: [],
    patches: [
      [
        `${ENGINE}/client.ts`,
        "if (!result.restart && result.more && result.results.length === 0) {",
        "if (false) {",
      ],
    ],
  },
  {
    name: "removalLast",
    what: "the creation goes before the removal",
    research: [],
    patches: [
      [
        `${ENGINE}/request.ts`,
        'if (row.action === "delete") return 0',
        'if (row.action === "delete") return 2',
      ],
    ],
  },
  {
    name: "throwsWaiting",
    what: "adding a calendar again throws the waiting edits away",
    research: [],
    patches: [
      [
        `${ENGINE}/queueEdit.ts`,
        "records.some((one) => keyOf(one) === editKey)",
        "false",
      ],
    ],
  },
  {
    name: "pageOverLink",
    what: "a page takes away the calendar whose link waits",
    research: [],
    patches: [
      [
        `${ENGINE}/answer.ts`,
        "calendar !== undefined && !hasOwnLink",
        "calendar !== undefined",
      ],
    ],
  },
  {
    name: "shownAsTyped",
    what: "a comparison sends the name that a device shows with the time of the link",
    research: [],
    patches: [
      [
        `${COMPARISON}/items.ts`,
        '    const repair = plan.makeRepair(item, "create", names, refused)\n',
        '    const repair = {\n      ...plan.makeRepair(item, "create", names, refused),\n      at: creation?.at ?? null,\n    }\n',
      ],
    ],
  },
  {
    name: "comparisonOverLink",
    what: "a comparison takes away the calendar whose link waits",
    research: [],
    patches: [
      [
        `${COMPARISON}/items.ts`,
        "rows.some(isOwnLink) ? undefined : calendar",
        "calendar",
      ],
    ],
  },
  {
    name: "secondLinkWins",
    what: "the server replaces a living calendar with the one of a later link",
    research: [],
    patches: [
      [
        SERVER,
        "if (!this.#calendars.isReplacedBy(present.calendar, id)) return null",
        "",
      ],
    ],
  },
  {
    name: "ignoresEveryLink",
    what: "the server ignores a link although its calendar is lost",
    research: [],
    patches: [
      [
        SERVER,
        'present.kind !== "calendar" || !known',
        'present.kind !== "calendar" || true || !known',
      ],
    ],
  },
  {
    name: "renameLosesLink",
    what: "a new name takes the link of a calendar away",
    research: [],
    patches: [
      [
        SERVER,
        "      version,\n      fields: { ...record.fields, ...Object.fromEntries(written) },\n",
        `      version,
      fields: { ...record.fields, ...Object.fromEntries(written) },
      ...(record.version > 0 && "name" in fields && { calendar: "none" }),
`,
      ],
    ],
  },
  {
    name: "refusesLivingCalendar",
    what: "the server refuses a calendar that it has, as one that it lost",
    research: [],
    patches: [
      [SERVER, "if (isCreatedCalendar && !known)", "if (isCreatedCalendar)"],
    ],
  },
  {
    name: "restoreForgetsRemoval",
    what: "after a restore, a calendar removed and not sent yet comes back",
    research: [],
    patches: [
      [
        "comparison/calendars.ts",
        "account: InAccount) {\n  for (const item of plan.listRecords()) {",
        `account: InAccount) {
  for (const key of [...plan.rows.keys()])
    if (key.startsWith(CALENDAR) && account.live.has(key))
      removeRows(plan, key, ({ action }) => action === "delete")
  for (const item of plan.listRecords()) {`,
      ],
    ],
  },
  {
    name: "farFromCreation",
    what: "an edit goes at its own place in the queue, far from its creation",
    research: [],
    patches: [
      [
        `${ENGINE}/request.ts`,
        "if (getRank(edit) === getRank(row)) sendable.add(edit)",
        "if (edit === row) sendable.add(edit)",
      ],
    ],
  },
  {
    name: "keepsUnknown",
    what: "a creation that the server refuses to write, and the account does not have, stays here only",
    research: [],
    patches: [
      [
        `${ENGINE}/answer.ts`,
        'row?.action === "create" && !context.told.has(keyOf(row))',
        "false",
      ],
    ],
  },
  {
    name: "replacesOther",
    what: "a creation says that it replaces an edit of a field that it does not hold",
    research: [],
    patches: [
      [
        `${ENGINE}/queueEdit.ts`,
        "rows.filter((row) => isWithin(row, fields))",
        "rows.filter((row) => row.fields.length >= 0)",
      ],
    ],
  },
  {
    name: "repairHides",
    what: "a value that is only sent back hides the newer text that a deletion threw away",
    research: [],
    patches: [
      [`${ENGINE}/offers.ts`, "rows.filter(({ at }) => at !== null)", "rows"],
    ],
  },
  {
    name: "accountIsPerson",
    what: "the data of an erased account is taken for that of whoever signs in",
    research: [],
    patches: [
      [
        `${COMPARISON}/compare.ts`,
        "memory.person !== person",
        'memory.stopped?.reason !== "notStarted"',
      ],
    ],
  },
  {
    name: "mergeReplaces",
    what: "a calendar that merges puts its values over those of the one that stays",
    research: [],
    patches: [
      [
        SERVER,
        "!(name in kept.fields) && !this.#isOlder(change, own, name, typed)",
        "!this.#isOlder(change, own, name, typed)",
      ],
      [
        SERVER,
        "        ...kept.fields,\n",
        `        ...Object.fromEntries(
          Object.entries(kept.fields).filter(([name]) => !taken.includes(name)),
        ),
`,
      ],
    ],
  },
  {
    name: "repairHidesInComparison",
    what: "the same, when the deletion comes with a full download",
    research: [],
    patches: [
      [
        `${COMPARISON}/deletions.ts`,
        "rows.filter(({ at }) => at !== null)",
        "rows",
      ],
    ],
  },
  {
    name: "stale",
    what: "what was decided is written although the student wrote meanwhile",
    research: [],
    patches: [
      [
        "src/sync/testing/memoryStorage.ts",
        'if (expected !== revision) return "stale"',
        "",
      ],
    ],
  },
  {
    name: "randomRestore",
    what: "two devices restore a deleted item under two ids",
    research: [],
    patches: [
      [
        `${ENGINE}/offers.ts`,
        "for (const item of missing) restore(item, getRestoredId(item))",
        "for (const item of missing) restore(item, crypto.randomUUID())",
      ],
    ],
  },
  {
    name: "restoreWins",
    what: "a restored item replaces what another device typed in it",
    research: [],
    patches: [
      [
        `${ENGINE}/offers.ts`,
        "fields: Object.keys(fields),\n    at: null,",
        'fields: Object.keys(fields),\n    at: "2099-01-01T00:00:00.000Z",',
      ],
    ],
  },
  {
    name: "tasksOfDeleted",
    what: "a download brings back the tasks of an event that is deleted here",
    research: [],
    patches: [
      [`${ENGINE}/answer.ts`, "|| draft.isEventDeletedHere({ fields })", ""],
    ],
  },
  {
    name: "offersOfEvent",
    what: "the offer of a task stays alone when its event is deleted here",
    research: [],
    patches: [
      [
        `${ENGINE}/queueEdit.ts`,
        '...(edit.do === "delete" ? getOffersDeletedHere(edit, context) : []),',
        "",
      ],
    ],
  },
  {
    name: "sameRequest",
    what: "the server does not count as seen what the same request wrote",
    research: [],
    patches: [[SERVER, "this.#written.get(name) ?? 0", "0"]],
  },
  {
    name: "acceptedAbove",
    what: "an edit accepted above the restore point is not sent again",
    research: [],
    patches: [
      [
        `${COMPARISON}/history.ts`,
        "row.accepted !== null && row.accepted <= commonPoint",
        "row.accepted !== null",
      ],
    ],
  },
  {
    name: "presentEpoch",
    what: "the present epoch of the device is left out of the common point",
    research: [],
    patches: [
      [
        `${COMPARISON}/history.ts`,
        "epochsOf(memory).findLast(",
        "memory.restores.findLast(",
      ],
    ],
  },
  {
    name: "mergedCreation",
    what: "an edit sent again after a merge does not name the creation",
    research: [],
    patches: [
      [`${ENGINE}/calendars.ts`, "...from.finished.map(({ id }) => [id]),", ""],
    ],
  },
  {
    name: "mergedEdits",
    what: "what was typed for a calendar that merged is lost",
    research: [],
    patches: [
      [
        `${ENGINE}/calendars.ts`,
        "      if (value === undefined) continue\n",
        "      continue\n",
      ],
    ],
  },
  {
    name: "removalReaches",
    what: "the removal of one of two copies counts as an edit of the one that stays",
    research: [],
    patches: [
      [
        SERVER,
        "        ? present.version\n        : this.#remove(change, kind, change.record)\n",
        `        ? (Object.values(
            this.#account.records.get(keyOf(kind, present.mergedInto ?? ""))
              ?.fields ?? {},
          ).forEach((one) => {
            one.version = this.#account.version + 1
            one.typed = this.#now
          }),
          present.version)
        : this.#remove(change, kind, change.record)
`,
      ],
    ],
  },
  {
    name: "earlierOfTwo",
    what: "of two edits on two copies of a calendar, a merge keeps the earlier one",
    research: [],
    patches: [
      [`${ENGINE}/calendars.ts`, "? timeOf(row) < timeOf(edit.row)", "? false"],
    ],
  },
  {
    name: "mergedRefusal",
    what: "an edit refused with its lost calendar stays refused after a merge",
    research: [],
    patches: [
      [
        `${ENGINE}/calendars.ts`,
        "refused: isRefusedWithCalendar(row) ? [] : row.refused,",
        "",
      ],
    ],
  },
  {
    name: "mergedRepair",
    what: "a value that is only sent again replaces one of the calendar that stays",
    research: [],
    patches: [
      [
        `${ENGINE}/calendars.ts`,
        "  if (edit.row.at === null) return present === undefined && others.length === 0\n",
        "",
      ],
      [`${ENGINE}/calendars.ts`, "row.at === null ? 0 : row.seen", "row.seen"],
    ],
  },
  {
    name: "mergedTooLong",
    what: "after a merge, a later name that is too long replaces a valid one",
    research: [],
    patches: [
      [
        `${ENGINE}/calendars.ts`,
        "getStoredLength(value) > ACCOUNT_LIMITS.texts.calendar.name",
        "false",
      ],
    ],
  },
  {
    name: "mergedChain",
    what: "a repair replaces an edit that waits on the calendar that stays",
    research: [],
    patches: [
      [
        `${ENGINE}/calendars.ts`,
        "return present === undefined && others.length === 0",
        "return present === undefined || others.length > 0",
      ],
      [
        `${ENGINE}/calendars.ts`,
        "    if (!kept.rows.some(({ fields }) => fields.includes(name)))\n",
        "",
      ],
    ],
  },
  {
    name: "mergedLater",
    what: "after a merge, an earlier edit says that it replaced what came after it",
    research: [],
    patches: [
      [
        `${ENGINE}/calendars.ts`,
        "          isOnlyHere(one) &&\n          timeOf(one) <= timeOf(row),",
        "          isOnlyHere(one),",
      ],
    ],
  },
  {
    name: "mergedRawLength",
    what: "a long name is counted as it was typed, not as the account stores it",
    research: [],
    patches: [
      [
        `${ENGINE}/calendars.ts`,
        "getStoredLength(value) >",
        "Array.from(value).length >",
      ],
    ],
  },
  {
    name: "mergedOverRepair",
    what: "after a merge, a repair sends the edit that took its field, as if it came last",
    research: [],
    patches: [
      [
        `${ENGINE}/calendars.ts`,
        'if (row.action !== "set" ||',
        'if (row.at === null || row.action !== "set" ||',
      ],
    ],
  },
  {
    name: "forgetsFirst",
    what: "a long list of replaced edits forgets the first one, the only one that was sent",
    research: [],
    patches: [
      [`${ENGINE}/rows.ts`, ".sort(([, a], [, b]) => a - b)", ".reverse()"],
    ],
  },
  {
    name: "lateDeletion",
    what: "a late answer about a deleted account ends the account that came after it",
    research: [],
    patches: [
      [
        `${ENGINE}/client.ts`,
        "({ account }) => session === this.#session && account === asked.account,",
        "() => true,",
      ],
    ],
  },
  {
    name: "takenText",
    what: "a text that only a restore took is not offered back when its item is deleted",
    research: [],
    patches: [
      [
        `${COMPARISON}/compare.ts`,
        "isRestored && version > commonPoint && (isAhead || isUnknown),",
        "version < 0 && (isAhead || isUnknown),",
      ],
    ],
  },
  {
    name: "silentRestore",
    what: "nothing happens when the student brings back a task whose event is gone",
    research: [],
    patches: [
      [
        `${ENGINE}/offers.ts`,
        "    if (joined) {\n",
        "    if (!joined) return\n    if (joined) {\n",
      ],
    ],
  },
  {
    name: "corrected",
    what: "an old refusal also stops the corrected text",
    research: [],
    patches: [
      [
        `${ENGINE}/answer.ts`,
        "  const row = draft.row(change.id)\n  if (!row) return\n",
        "  const row = draft.row(change.id) ?? draft.queue.find(isOnlyHere)\n  if (!row) return\n",
      ],
    ],
  },
  {
    name: "offersUntold",
    what: "a sign-out does not say that it erases the texts still offered",
    research: [],
    patches: [
      [
        `${ENGINE}/client.ts`,
        "const offered = nameOffers(snapshot.offers)",
        "const offered = nameOffers([])",
      ],
    ],
  },
  {
    name: "closedUntold",
    what: "a sign-out does not say that it erases the texts whose offer was closed",
    research: [],
    patches: [
      [
        `${ENGINE}/client.ts`,
        "const offered = nameOffers(snapshot.offers)",
        "const offered = nameOffers(snapshot.offers.filter((one) => !one.closed))",
      ],
    ],
  },
  {
    name: "removalFollows",
    what: "the server removes the calendar that took in the removed one",
    research: [],
    patches: [
      [
        SERVER,
        "        ? present.version\n        : this.#remove(change, kind, change.record)",
        "        ? present.mergedInto === undefined\n          ? present.version\n          : this.#remove(change, kind, present.mergedInto)\n        : this.#remove(change, kind, change.record)",
      ],
    ],
  },
  {
    name: "offerReplaced",
    what: "a text of the account takes the place of one that only an offer holds",
    research: [],
    patches: [
      [
        `${ENGINE}/earlierOffers.ts`,
        "if (movedToOffer) lines.offer(movedToOffer)",
        "void movedToOffer",
      ],
    ],
  },
  {
    name: "offerStays",
    what: "a line that is offered already hides the text of a later deletion",
    research: [],
    patches: [
      [
        `${ENGINE}/earlierOffers.ts`,
        "for (const offer of [...joined, ",
        "if (present) return\n  for (const offer of [...joined, ",
      ],
    ],
  },
  {
    name: "offeredTaskReplaced",
    what: "a text of the account takes the place of a task that only an offer holds",
    research: [],
    patches: [
      [
        `${ENGINE}/earlierOffers.ts`,
        "joined.set(keyOf({ kind, record: id }), { kind, record: id, fields })",
        "void id",
      ],
    ],
  },
  {
    name: "lineRestarted",
    what: "the days of an earlier text count from the second deletion",
    research: [],
    patches: [
      [
        `${ENGINE}/earlierOffers.ts`,
        "if (movedToOffer) lines.offer(movedToOffer)",
        "if (movedToOffer) lines.offer({ ...movedToOffer, offeredAt: now })",
      ],
    ],
  },
  {
    name: "textInClosedLine",
    what: "a new text of a task comes into a line that the student closed",
    research: [],
    patches: [
      [
        `${ENGINE}/earlierOffers.ts`,
        "closed: !isNew && olds.every(isShut)",
        "closed: olds.every(isShut)",
      ],
    ],
  },
  {
    name: "backUnderDeletion",
    what: "a task is made again under an id whose deletion waits",
    research: [],
    patches: [
      [
        `${ENGINE}/offers.ts`,
        "find(restoredEvent) && !isDeleting",
        "find(restoredEvent)",
      ],
    ],
  },
  {
    name: "newTextOld",
    what: "a new text of a task has the days that are left of its line",
    research: [],
    patches: [
      [
        `${ENGINE}/earlierOffers.ts`,
        "isNew || isAsked || isLost\n",
        "isAsked || isLost\n",
      ],
    ],
  },
  {
    name: "textInTwoLines",
    what: "an earlier text keeps its line when the item shows it again",
    research: [],
    patches: [
      [
        `${ENGINE}/earlierOffers.ts`,
        "for (const offer of [...joined, ...again])",
        "for (const offer of joined)",
      ],
    ],
  },
  {
    name: "lineOfDevice",
    what: "each device gives an earlier text an id of its own",
    research: [],
    patches: [
      [
        `${ENGINE}/earlierOffers.ts`,
        "? getEarlierId(present)\n      : getFreeId(present, offers)",
        "? crypto.randomUUID()\n      : crypto.randomUUID()",
      ],
      [
        `${ENGINE}/earlierOffers.ts`,
        "const record = getFreeId(item, others)",
        "const record = crypto.randomUUID()",
      ],
    ],
  },
  {
    name: "takenTextReplaced",
    what: "a comparison offers the text of the backup in the place of the one shown here",
    research: [],
    patches: [
      [
        `${COMPARISON}/deletions.ts`,
        "...(isHeld && { held: item })",
        "...(false && { held: item })",
      ],
    ],
  },
  {
    name: "takenTextDeleted",
    what: "a page deletes an item, and its text that waits to be given back with it",
    research: [],
    patches: [
      [
        `${ENGINE}/offers.ts`,
        "held: local && isHeld",
        "held: null && local && isHeld",
      ],
    ],
  },
  {
    name: "takenTextForgotten",
    what: "a second restore forgets the text that waits to be given back",
    research: [],
    patches: [
      [
        `${COMPARISON}/deletions.ts`,
        "context.areBothOffered && (hasOtherText || isSentBack(rows))",
        "context.areBothOffered && hasOtherText",
      ],
    ],
  },
  {
    name: "takenTaskReplaced",
    what: "a comparison offers the task of the backup in the place of the one shown here",
    research: [],
    patches: [
      [
        `${COMPARISON}/deletions.ts`,
        "[own, ...(tasksHere.get(event) ?? [])].flatMap(\n      (one) => one?.held",
        "[own].flatMap(\n      (one) => one?.held",
      ],
    ],
  },
  {
    name: "copyMissing",
    what: "no copy is set aside when the account only holds deletions",
    research: [],
    patches: [
      [
        `${COMPARISON}/compare.ts`,
        "isFull || differences.length > 0",
        "isFull",
      ],
    ],
  },
  {
    name: "lineLeftOpen",
    what: "a comparison leaves the line of an event that came back",
    research: [],
    patches: [
      [
        `${COMPARISON}/compare.ts`,
        `  closeRestored(plan, (ref) => plan.records.get(keyOf(ref))?.fields, {
    offers: device.offers,
    records: device.records,
    queue: device.queue,
    now,
  })
  return`,
        "  return",
      ],
    ],
  },
  {
    name: "copyForgotten",
    what: "a joining sets nothing aside, although two values differ",
    research: [],
    patches: [
      [
        `${COMPARISON}/compare.ts`,
        "(isFull || differences.length > 0) && !device.setAside",
        "isFull && differences.length === 0 && !device.setAside",
      ],
    ],
  },
  {
    name: "differenceOfRefusal",
    what: "a refusal says the differences of a joining that did not happen",
    research: [],
    patches: [
      [`${ENGINE}/client.ts`, "isRefused ? [] : differences", "differences"],
    ],
  },
  {
    name: "offerOfSeen",
    what: "a deletion that saw the last text offers it, because the item had a line",
    research: [],
    patches: [
      [
        `${ENGINE}/offers.ts`,
        "fields: event.isMissed ? fields : (present?.fields ?? fields)",
        "fields",
      ],
    ],
  },
  {
    name: "offerDeletedHere",
    what: "the student deletes an event here, and its text replaces the one offered",
    research: [],
    patches: [
      [
        `${ENGINE}/offers.ts`,
        "fields: own?.fields ?? event.fields",
        "fields: event.fields",
      ],
    ],
  },
  {
    name: "offeredTaskDeletedHere",
    what: "the student deletes an event here, and its task replaces the one offered",
    research: [],
    patches: [
      [
        `${ENGINE}/offers.ts`,
        "joinTasks([...present, ...tasks])",
        '[...new Map([...tasks, ...records.filter(({ kind }) => kind === "task")].map((one) => [keyOf(one), one])).values()]',
      ],
    ],
  },
  {
    name: "commonPointTwo",
    what: "a device gives nothing back when the common point is one certain number",
    research: [],
    patches: [
      [
        `${COMPARISON}/history.ts`,
        "memory.position > commonPoint",
        "memory.position > commonPoint && commonPoint !== 2",
      ],
    ],
  },
  {
    name: "lastTold",
    what: "a sign-out says only the last of the changes that wait",
    research: [],
    patches: [
      [
        `${ENGINE}/client.ts`,
        "const { waiting, refused } = getUnsent(snapshot)",
        "const { waiting: all, refused } = getUnsent(snapshot)\n  const waiting = all.slice(-1)",
      ],
    ],
  },
  {
    name: "emptyNote",
    what: "the note of an event that is created after a joining arrives empty",
    research: [],
    patches: [
      [
        `${ENGINE}/request.ts`,
        "const value = record.fields[field]",
        'const value = field === "description" && row.at === null && row.action === "create" && row.seen === 0 ? null : record.fields[field]',
      ],
    ],
  },
  {
    name: "taskOwner",
    what: "a joining attaches the tasks that the account lacks to the last event",
    research: [],
    patches: [
      [
        `${COMPARISON}/compare.ts`,
        "  placeTasksLast(plan, account)",
        `  for (const item of plan.listRecords())
    if (item.kind === "task" && !account.live.has(keyOf(item)))
      plan.put({ ...item, fields: { ...item.fields, owner: { personalEvent: plan.listRecords().filter(({ kind }) => kind === "personalEvent").at(-1)?.record ?? "" } } })
  placeTasksLast(plan, account)`,
      ],
    ],
  },
  {
    name: "noIdsNoClock",
    what: "the server forgets the ids, and compares no time of typing",
    research: [],
    patches: [
      [SERVER, "const first = known.get(change.id)", "const first = undefined"],
      [
        SERVER,
        "present.version > seen && (change.at === null || present.typed > typed)",
        "present.version > seen && typed < 0",
      ],
    ],
  },
  {
    name: "creationSawAll",
    what: "a deletion that names a creation counts as if it had seen every text",
    research: [],
    patches: [
      [
        SERVER,
        "seen = Math.max(seen, wrote.versions[field] ?? 0)",
        "seen = Math.max(seen, this.#account.version)",
      ],
    ],
  },
  {
    name: "nothingSeen",
    what: "the server compares the times, also when the device had read the value",
    research: [],
    patches: [
      [
        SERVER,
        "present.version > seen && (change.at === null || present.typed > typed)",
        "change.at === null ? present.version > seen : present.typed > typed",
      ],
    ],
  },
  {
    name: "lastArrivalWins",
    what: "the server ignores the time of typing, and keeps the value that arrives last",
    research: [],
    patches: [
      [
        SERVER,
        "present.version > seen && (change.at === null || present.typed > typed)",
        "present.version > seen && change.at === null",
      ],
    ],
  },
  {
    name: "readingForgotten",
    what: "a new edit does not count what the device had downloaded as seen",
    research: [],
    patches: [
      [
        `${ENGINE}/queueEdit.ts`,
        "Math.min(getSeen(position, own), ",
        "Math.min(isRepair ? getSeen(position, own) : 0, ",
      ],
    ],
  },
  {
    name: "firstArrivalStays",
    what: "the server keeps a value that the device had not read, whatever the times",
    research: [],
    patches: [
      [
        SERVER,
        "present.version > seen && (change.at === null || present.typed > typed)",
        "present.version > seen",
      ],
    ],
  },
  {
    name: "firstWins",
    what: "the server keeps the value typed first",
    research: [],
    patches: [
      [
        SERVER,
        "(change.at === null || present.typed > typed)",
        "(change.at === null || present.typed < typed)",
      ],
    ],
  },
  {
    name: "removesTheOther",
    what: "the removal of a copy that the account refused removes the one that it has",
    research: [],
    patches: [
      [
        SERVER,
        "        : this.#remove(change, kind, change.record)",
        `        : this.#remove(
            change,
            kind,
            (present ??
              [...this.#account.records.values()].find(
                (one) => kind === "calendar" && isLive(one) && one.kind === kind,
              ))?.record ?? change.record,
          )`,
      ],
    ],
  },
  {
    name: "nameOfFirst",
    what: "the removal of one of two copies gives the other one its first name",
    research: [],
    patches: [
      [
        SERVER,
        "        ? present.version\n        : this.#remove(change, kind, change.record)",
        `        ? (((into) => {
            if (!into || !isLive(into)) return
            const version = ++this.#account.version
            const name = { value: "first", version, typed: this.#now }
            this.#store({ ...into, version, fields: { ...into.fields, name } })
          })(this.#account.records.get(keyOf(kind, present.mergedInto ?? ""))),
          present.version)
        : this.#remove(change, kind, change.record)`,
      ],
    ],
  },
  {
    name: "newRefused",
    what: "the server refuses every new item",
    research: [],
    patches: [
      [
        SERVER,
        'if (!present && !isWhole) return refuseAll("incomplete")',
        'if (!present) return refuseAll("invalid")',
      ],
    ],
  },
  {
    name: "noteNotRepaired",
    what: "a device does not give a note back after a restore",
    research: [],
    patches: [
      [
        `${COMPARISON}/items.ts`,
        "known.includes(name) && !isWrittenOnce(name)",
        'known.includes(name) && !isWrittenOnce(name) && name !== "description"',
      ],
    ],
  },
  {
    name: "allSentBack",
    what: "a device gives back a value that is the one of the backup",
    research: [],
    patches: [
      [
        `${COMPARISON}/items.ts`,
        "!isDecided && isSentBack",
        "own !== undefined && isSentBack",
      ],
    ],
  },
  {
    name: "clearedReturns",
    what: "a note that was cleared before the backup is there again after the restore",
    research: [],
    patches: [
      [
        SERVER,
        "      accounts = copyAll(backup.accounts)\n",
        `      accounts = copyAll(backup.accounts)
      for (const { records } of accounts.values())
        for (const { fields } of [...records.values()].filter(isLive))
          if (fields.description?.value === null)
            fields.description = { ...fields.description, value: "old" }
`,
      ],
    ],
  },
  {
    name: "earlierTaskHere",
    what: "the student deletes an event here, and one of two texts of a task is lost",
    research: [],
    patches: [
      [
        `${ENGINE}/offers.ts`,
        "joinTasks([...present, ...tasks])",
        "[...new Map([...present, ...tasks].map((one) => [keyOf(one), one])).values()]",
      ],
    ],
  },
  {
    name: "earlierTaskRestored",
    what: "a line of a task is restored with its event, and takes the place of another text",
    research: [],
    patches: [
      [
        `${ENGINE}/offers.ts`,
        "joinTasks([...offered.tasks, ...getItems(offer)])",
        "[...new Map([...offered.tasks, ...getItems(offer)].map((one) => [keyOf(one), one])).values()]",
      ],
    ],
  },
  {
    name: "restoredTaskText",
    what: "a later page has another text of a task that was brought back, and it is lost",
    research: [],
    patches: [
      [
        `${ENGINE}/offers.ts`,
        "if (isMissed) offerAlone({ ...ref, fields }, heldThere)",
        "",
      ],
    ],
  },
  {
    name: "restoredTaskUnread",
    what: "a task is deleted, and the engine takes the one brought back for missing",
    research: [],
    patches: [
      [
        `${ENGINE}/answer.ts`,
        "    ...deletions.map((ref) => ({ ...ref, record: getRestoredId(ref) })),\n",
        "",
      ],
    ],
  },
  {
    name: "restoredTaskComes",
    what: "a line opens for a text that the task brought back shows in the same page",
    research: [],
    patches: [
      [
        `${ENGINE}/answer.ts`,
        "closeRestored(draft, (ref) => draft.record(ref)?.fields, {",
        `closeRestored(draft, (ref) => snapshot.records.find((one) => keyOf(one) === keyOf(ref))?.fields, {`,
      ],
    ],
  },
  {
    name: "restoredTaskOwner",
    what: "the other text of a task is offered with the deleted event, not with the one that is back",
    research: [],
    patches: [[`${ENGINE}/offers.ts`, "...(owner && { owner })", ""]],
  },
  {
    name: "besideClosed",
    what: "the line of a text beside the item that is back is closed at the next sync",
    research: [],
    patches: [
      [
        `${ENGINE}/offers.ts`,
        "    const items = getItems(offer)\n    if (offer.restored) {",
        `    const items = getItems(offer)
    const isOld = before.offers.some((one) => keyOf(one) === keyOf(offer))
    const event = eventRef(getOwnerEvent(offer.fields) ?? "")
    if (offer.kind === "task" && isOld && !offer.closed && find(event)) {
      draft.offer({ ...offer, closed: true, restored: false })
      continue
    }
    if (offer.restored) {`,
      ],
    ],
  },
  {
    name: "besideHidden",
    what: "the line of a text beside the item that is back leaves every list at the next sync",
    research: [],
    patches: [
      [
        `${ENGINE}/offers.ts`,
        "    const items = getItems(offer)\n    if (offer.restored) {",
        `    const items = getItems(offer)
    const isOld = before.offers.some((one) => keyOf(one) === keyOf(offer))
    const event = eventRef(getOwnerEvent(offer.fields) ?? "")
    if (offer.kind === "task" && isOld && !offer.closed && find(event)) {
      draft.offer({ ...offer, closed: true, restored: true })
      continue
    }
    if (offer.restored) {`,
      ],
    ],
  },
  {
    name: "besideOtherText",
    what: "the line of a text beside the item that is back shows the one that is back",
    research: [],
    patches: [
      [
        `${ENGINE}/offers.ts`,
        "      fields: { ...keepFamily(item), ...(owner && { owner }) },",
        "      fields: { ...item.fields, ...find(restoredRef(item)) },",
      ],
    ],
  },
  {
    name: "besideOtherItem",
    what: "the line of a text beside the item that is back is of another item",
    research: [],
    patches: [
      [
        `${ENGINE}/offers.ts`,
        "record: getFreeId(item, offers, isTaken)",
        "record: getFreeId({ ...item, record: offer.record }, offers, isTaken)",
      ],
    ],
  },
  {
    name: "retryLosesLink",
    what: "the server creates a calendar without its link when a refused one is sent again",
    research: [],
    patches: [
      [
        SERVER,
        "      target.calendar = known.calendar.id\n",
        "      target.calendar = change.replaces ? null : known.calendar.id\n",
      ],
    ],
  },
  {
    name: "eventWithoutCalendar",
    what: "the server refuses a new event as a calendar that it lost",
    research: [],
    patches: [
      [
        SERVER,
        "if (isCreatedCalendar && !known)",
        'if (!present && kind !== "task" && !known)',
      ],
    ],
  },
  {
    name: "wrongLink",
    what: "a calendar is sent with a link that no server ever gave",
    research: [],
    patches: [
      [
        `${ENGINE}/request.ts`,
        "isNewCalendar ? record?.calendar?.token : undefined",
        'isNewCalendar ? "of-nobody" : undefined',
      ],
    ],
  },
  {
    name: "refusalStays",
    what: "a refused calendar stays refused once another device gave it to the account",
    research: [],
    patches: [
      [
        `${ENGINE}/rows.ts`,
        "  if (!creation) return null\n",
        "  if (rows.length >= 0 || !creation) return null\n",
      ],
    ],
  },
  {
    name: "silentAfterTwoRestores",
    what: "after a second restore, a deletion throws away a text and nothing says it",
    research: [],
    patches: [
      [
        `${COMPARISON}/compare.ts`,
        "      isRestored && version > commonPoint && (isAhead || isUnknown),\n",
        `      memory.restores.length === 0 &&
      isRestored &&
      version > commonPoint &&
      (isAhead || isUnknown),
`,
      ],
    ],
  },
  {
    name: "silentInComparison",
    what: "a whole comparison throws away the text of a deleted item, and nothing says it",
    research: [],
    patches: [
      [
        `${COMPARISON}/deletions.ts`,
        `      isUnseen:
        rows.length > 0 ||
        !marker ||
        marker.discarded !== undefined ||
        context.isUnseenAt(marker.version),
`,
        "      isUnseen: false,\n",
      ],
    ],
  },
  {
    name: "shortNameRefused",
    what: "a name that is not too long is refused as if it were",
    research: [],
    patches: [
      [
        `${ENGINE}/request.ts`,
        "    if (isNewCalendar && link === undefined) {\n",
        `    if (row.kind === "calendar" && row.fields.includes("name") && !isNewCalendar) {
      outgoing.refused.push({ row, reason: "too_long" })
      continue
    }
    if (isNewCalendar && link === undefined) {
`,
      ],
    ],
  },
  {
    name: "textNotSent",
    what: "a task that was brought back is not sent when its text was typed since",
    research: [],
    patches: [
      [
        `${ENGINE}/request.ts`,
        "    const change = toChange(row, values, link)\n",
        `    const isText = (one: QueueRow) =>
      one.action === "set" && one.fields.includes("text")
    const own = queue.filter((one) => keyOf(one) === keyOf(row))
    if (row.kind === "task" && own.length > 1 && own.some(isText)) continue
    const change = toChange(row, values, link)
`,
      ],
    ],
  },
  {
    name: "earlierTextOnly",
    what: "the newer text of a task goes when the line of its event has an earlier one",
    research: [],
    patches: [
      [
        `${ENGINE}/earlierOffers.ts`,
        "    tasks: joinTasks([...waiting, ...before, ...next.tasks]),",
        `    tasks: joinTasks([...waiting, ...before, ...next.tasks]).filter(
      (task, _, all) =>
        next.deletedHere ||
        !all.some(
          (one) => one.record === getEarlierId({ ...one, record: task.record }),
        ),
    ),`,
      ],
    ],
  },
  {
    name: "restoredTwiceApart",
    what: "two devices that restore the other text of a task make two tasks",
    research: [],
    patches: [
      [
        `${ENGINE}/offers.ts`,
        "if (!beside) restore(item, record)",
        "if (!beside) restore(item, target.newId())",
      ],
    ],
  },
  {
    name: "besideUnread",
    what: "a line opens for a text that was brought back beside the other one",
    research: [],
    patches: [[`${ENGINE}/answer.ts`, "    ...lost.map(besideRef),\n", ""]],
  },
  {
    name: "closedUnread",
    what: "a text that nobody has read comes in the page that closes its line",
    research: [],
    patches: [
      [
        `${ENGINE}/offers.ts`,
        "  if (unread.length === 0) return offer\n",
        "  if (unread.length >= 0) return offer\n",
      ],
    ],
  },
  {
    name: "endedBeforeAnswer",
    what: "the line of a task that joins its event ends before the account answers",
    research: [],
    patches: [
      [
        `${ENGINE}/offers.ts`,
        "    if (items.some((item) => isSending(item, sending))) continue\n",
        "",
      ],
    ],
  },
  {
    name: "readBeforeAnswer",
    what: "a line that only waited for the answer about its item counts as read",
    research: [],
    patches: [
      [
        `${ENGINE}/offers.ts`,
        "(one.closed || !isSending(one.item, sending))",
        "(one.closed || !isSending(one.item, sending) || true)",
      ],
    ],
  },
  {
    name: "closedWhileSent",
    what: "a line that the student closed opens again when its text loses",
    research: [],
    patches: [
      [
        `${ENGINE}/offers.ts`,
        "(one.closed || !isSending(one.item, sending))",
        "!isSending(one.item, sending)",
      ],
      [
        `${ENGINE}/offers.ts`,
        "const unread = offer.closed\n",
        "const unread = !offer\n",
      ],
    ],
  },
  {
    name: "readNotWaiting",
    what: "a closed line ends before the account answers about its text",
    research: [],
    patches: [
      [
        `${ENGINE}/offers.ts`,
        "    if (items.some((item) => isSending(item, sending))) continue\n",
        "    if (!offer.closed && items.some((item) => isSending(item, sending)))\n      continue\n",
      ],
    ],
  },
  {
    name: "sentTextExpired",
    what: "the 30 days of a line end while its text is sent",
    research: [],
    patches: [
      [
        `${ENGINE}/offers.ts`,
        "if (open.length === 0 || ",
        "if (open.length >= 0 || ",
      ],
    ],
  },
  {
    name: "closedLineWaits",
    what: "a closed line of a text that is sent outlives its 30 days",
    research: [],
    patches: [
      [
        `${ENGINE}/offers.ts`,
        "({ closed, restored }) => !closed || restored,",
        "() => true,",
      ],
      [`${ENGINE}/offers.ts`, "    if (offer.closed) return true\n", ""],
    ],
  },
  {
    name: "changedTextWaits",
    what: "a line outlives its 30 days, although another text was typed over the one that was sent",
    research: [],
    patches: [
      [
        `${ENGINE}/offers.ts`,
        "!getItems(offer).some((item) => isSending(item, sending))",
        "!getItems(offer).some((item) => sending.has(keyOf(restoredRef(item))))",
      ],
    ],
  },
  {
    name: "queuedWithoutAccount",
    what: "what is brought back without an account waits for one, and keeps its line",
    research: [],
    patches: [
      [`${ENGINE}/offers.ts`, "  if (!isQueued) return\n", ""],
      [`${ENGINE}/offers.ts`, " || !hasAccount(snapshot.memory)", ""],
    ],
  },
  {
    name: "signedOutLineEnds",
    what: "the line of a text that a signed-out device will send ends after 30 days",
    research: [],
    patches: [
      [
        `${ENGINE}/offers.ts`,
        "!hasAccount(snapshot.memory)",
        `snapshot.memory?.status !== "on"`,
      ],
    ],
  },
  {
    name: "refusalEndsLine",
    what: "a refusal ends the line of a text, which is sent again later and loses",
    research: [],
    patches: [
      [
        `${ENGINE}/offers.ts`,
        "row.at === null && isText(row)",
        "row.at === null && row.refused.length === 0 && isText(row)",
      ],
    ],
  },
  {
    name: "refusedLineWaits",
    what: "the line of a refused text outlives its 30 days",
    research: [],
    patches: [
      [
        `${ENGINE}/offers.ts`,
        "snapshot.queue.filter(({ refused }) => refused.length === 0)",
        "snapshot.queue",
      ],
    ],
  },
  {
    name: "refusedBackExpires",
    what: "the line of a text that was brought back ends after 30 days, while the account refuses it",
    research: [],
    patches: [
      [
        `${ENGINE}/offers.ts`,
        "!isAwaited(getItems(offer), awaited)",
        "!isAwaited(getItems(offer), refs)",
      ],
    ],
  },
  {
    name: "orphanWithoutText",
    what: "an event is gone, and its line has its task without the text typed here",
    research: [],
    patches: [
      [
        `${ENGINE}/offers.ts`,
        "...discarded, ...replacing }",
        "...discarded, ...replacing, ...(!discarded && rows.length > 1 && { text: null }) }",
      ],
    ],
  },
  {
    name: "lineEndsEarly",
    what: "a line leaves the list a day before its 30 days are over",
    research: [],
    patches: [
      [
        `${ENGINE}/offers.ts`,
        "offers.filter(({ offeredAt }) => isExpired(offeredAt, now))",
        "offers.filter(({ offeredAt }) => isExpired(offeredAt, now + DAY))",
      ],
    ],
  },
  {
    name: "besideWithoutLast",
    what: "a task goes with its event while a line of it is open: its last text is in no line",
    research: [],
    patches: [
      [
        `${ENGINE}/earlierOffers.ts`,
        "    tasks: joinTasks([...waiting, ...before, ...next.tasks]),",
        `    tasks: joinTasks([
      ...waiting,
      ...before,
      ...(!next.deletedHere &&
      offers
        .values()
        .some((one) => one.kind === "task" && !one.closed && !one.restored)
        ? []
        : next.tasks),
    ]),`,
      ],
    ],
  },
  {
    name: "incompleteSpeaks",
    what: "a value that only waited counts as refused, and the one of a calendar added again is not sent",
    research: [],
    patches: [
      [
        `${ENGINE}/rows.ts`,
        'refused.some(({ reason }) => reason !== "incomplete")',
        "refused.length > 0",
      ],
    ],
  },
  {
    name: "askedTextLost",
    what: "the student asks for a text that is sent already, its line goes, and the text loses",
    research: [],
    patches: [
      [
        `${ENGINE}/offers.ts`,
        "const isEnded = isBack && !isAwaited(getItems(line), getSending(draft.queue))",
        "const isEnded = missing.length === 0",
      ],
    ],
  },
  {
    name: "restoredTextLost",
    what: "the line goes as soon as its text is brought back, and another text wins",
    research: [],
    patches: [
      [
        `${ENGINE}/offers.ts`,
        "const isEnded = isBack && !isAwaited(getItems(line), getSending(draft.queue))",
        "const isEnded = isBack",
      ],
    ],
  },
  {
    name: "ownerNotRead",
    what: "a page does not read the event that is back, and the line of a text that lost goes to the deleted one",
    research: [],
    patches: [
      [`${ENGINE}/answer.ts`, "[...lost, ...offers.flatMap(getItems)]", "lost"],
    ],
  },
  {
    name: "movedLineOpens",
    what: "a closed line makes room for a newer text, and opens again",
    research: [],
    patches: [
      [
        `${ENGINE}/offers.ts`,
        "const unread = offer.closed\n",
        "const unread = !offer\n",
      ],
      [
        `${ENGINE}/offers.ts`,
        "of [item.record, getEarlierId(item)]",
        "of [item.record]",
      ],
    ],
  },
  {
    name: "movedToOtherEvent",
    what: "a task is deleted alone, and its other text goes to the event that was brought back",
    research: [],
    patches: [
      [
        `${ENGINE}/offers.ts`,
        "event === null || find(eventRef(event))\n",
        "event === null\n",
      ],
    ],
  },
  {
    name: "mixedInPage",
    what: "a page deletes an item, and the note given back goes into the line of the other text",
    research: [],
    patches: [[`${ENGINE}/offers.ts`, "...(!isHeld && local)", "...local"]],
  },
  {
    name: "mixedInComparison",
    what: "a comparison deletes an item, and the note given back goes into the line of the other text",
    research: [],
    patches: [
      [
        `${COMPARISON}/deletions.ts`,
        "...(!(isHeld && marker?.discarded) && fields)",
        "...fields",
      ],
    ],
  },
  {
    name: "oldTaskLines",
    what: "a comparison ends the line of a task that got a newer text meanwhile",
    research: [],
    patches: [
      [
        `${COMPARISON}/deletions.ts`,
        "const joined = plan.offerIndex.openTaskOffersOfEvent(event)",
        "const joined = linesBefore.filter(({ kind, fields, closed }) => !closed && getEventOf(kind, fields) === event)",
      ],
      [
        `${COMPARISON}/deletions.ts`,
        "  const offered = new Set<string>()\n",
        `  const linesBefore = plan.offers
  const offered = new Set<string>()
`,
      ],
    ],
  },
  {
    name: "oldLineDate",
    what: "a comparison gives a new text the date of a line that is over",
    research: [],
    patches: [
      [
        `${COMPARISON}/deletions.ts`,
        `  const findOffer = (ref: RecordRef): OfferedText | undefined =>
    plan.findOffer(ref)`,
        `  const once = plan.offers
  const findOffer = (ref: RecordRef): OfferedText | undefined =>
    once.find((offer) => keyOf(offer) === keyOf(ref))`,
      ],
    ],
  },
  {
    name: "mixedWithLine",
    what: "a comparison puts the note of an earlier line into the line of the other text",
    research: [],
    patches: [
      [
        `${COMPARISON}/deletions.ts`,
        "      fields,\n      tasks,\n",
        "      fields: { ...old?.fields, ...fields },\n      tasks,\n",
      ],
    ],
  },
  {
    name: "sentBackLost",
    what: "a page deletes an item without the note that only this device gives back, and the note is lost",
    research: [],
    patches: [
      [
        `${ENGINE}/offers.ts`,
        "hasTextBeside(kind, own, replacing)",
        "Object.keys(own).some((name) => !(name in replacing) && discarded[name] !== undefined)",
      ],
      [
        `${ENGINE}/offers.ts`,
        "...(!isHeld && local)",
        "...(discarded === undefined && local)",
      ],
    ],
  },
  {
    name: "formsApart",
    what: "an accent stored in another way makes another text",
    research: [],
    patches: [
      [
        `${ENGINE}/earlierOffers.ts`,
        "!isSame(name, value, other[name] ?? null)",
        '(typeof value === "string" ? value !== other[name] : !isSame(name, value, other[name] ?? null))',
      ],
    ],
  },
  {
    name: "refusedForever",
    what: "a refused calendar that another phone added again is still said to be missing",
    research: [],
    patches: [[`${COMPARISON}/items.ts`, "  plan.sendRefused(key)\n", ""]],
  },
  {
    name: "linkOfNobody",
    what: "a whole comparison keeps the creation of a calendar whose link this device does not have",
    research: [],
    patches: [
      [
        `${COMPARISON}/items.ts`,
        "keepLastCreation(plan, key, canBeCreated(here))",
        "keepLastCreation(plan, key)",
      ],
    ],
  },
  {
    name: "ownLinkDropped",
    what: "a whole comparison drops the new link of this device, once the account has another",
    research: [],
    patches: [
      [
        `${COMPARISON}/items.ts`,
        "keepLastCreation(plan, key, canBeCreated(here))",
        'keepLastCreation(plan, key, here.kind !== "calendar")',
      ],
    ],
  },
  {
    name: "refusedHoldsAll",
    what: "one refused value holds back the others, although the account has the item by now",
    research: [],
    patches: [
      [
        `${ENGINE}/rows.ts`,
        '({ action, refused }) => action === "create" && refused.length > 0',
        '({ action, refused }) => action === "create" && refused.length > 0 && refused.every(({ reason }) => reason === "calendar_not_found")',
      ],
    ],
  },
  {
    name: "fullForEver",
    what: "an item that a full account refused stays refused, although the account has it by now",
    research: [],
    patches: [
      [
        `${ENGINE}/rows.ts`,
        '({ action, refused }) => action === "create" && refused.length > 0',
        '({ action, refused }) => action === "create" && refused.length > 0 && !refused.some(({ reason }) => reason === "account_full")',
      ],
    ],
  },
  {
    name: "correctionStuck",
    what: "a refused creation does not go again once the student has corrected it",
    research: [],
    patches: [
      [
        `${ENGINE}/queueEdit.ts`,
        `const isCorrected = (creation?.refused ?? []).some(
    ({ field }) => field === null || changed.includes(field),
  )`,
        "const isCorrected = false",
      ],
    ],
  },
  {
    name: "linkUnknown",
    what: "the server does not find the calendar of a good link",
    research: [],
    patches: [
      [
        SERVER,
        'const known = this.#calendars.byToken.get(link ?? "")',
        'const known = link === "token-11" ? undefined : this.#calendars.byToken.get(link ?? "")',
      ],
    ],
  },
  {
    name: "refusedNameLost",
    what: "the name typed on a refused calendar goes away with the refusal",
    research: [],
    patches: [
      [
        `${ENGINE}/rows.ts`,
        "    return isBehind(row) ? renew(row, newId()) : row\n  })",
        "    return row\n  }).filter((row) => !isBehind(row))",
      ],
    ],
  },
  {
    name: "refusedNameNow",
    what: "the name typed on a refused calendar takes the time of the repair",
    research: [],
    patches: [
      [
        `${ENGINE}/rows.ts`,
        "isBehind(row) ? renew(row, newId()) : row",
        'isBehind(row) ? { ...renew(row, newId()), at: "2027-01-01T00:00:00.000Z" } : row',
      ],
    ],
  },
  {
    name: "latePage",
    what: "a page from before an accepted edit gives the older value back",
    research: [],
    patches: [
      [
        `${ENGINE}/rows.ts`,
        "row.accepted === null || row.accepted > version",
        "row.accepted === null",
      ],
    ],
  },
  {
    name: "latePageOverLink",
    what: "a page from before an accepted link takes the calendar away",
    research: [],
    patches: [
      [
        `${ENGINE}/answer.ts`,
        'action === "create" && refused.length === 0',
        'action === "create" && refused.length === 0 && rows.some(isWaiting)',
      ],
    ],
  },
  {
    name: "creationAsOneEdit",
    what: "an earlier creation is sent again as one edit of several fields",
    research: [],
    patches: [
      [
        `${COMPARISON}/items.ts`,
        "creation ? plan.splitCreation(rows, creation) : rows",
        'rows.map((row) => (row === creation ? { ...row, action: "set" as const } : row))',
      ],
    ],
  },
  {
    name: "emptyCreation",
    what: "a creation whose values were all typed again is sent with nothing in it",
    research: [],
    patches: [
      [
        `${COMPARISON}/items.ts`,
        "isWaiting(row) && row.fields.length === 0",
        "false",
      ],
    ],
  },
  {
    name: "linkGoesWithValues",
    what: "a new link is forgotten once every value beside it was typed again",
    research: [],
    patches: [
      [
        `${COMPARISON}/items.ts`,
        "rows.length < waiting.length && !calendar && here.calendar",
        "false",
      ],
    ],
  },
  {
    name: "linkBringsOldValue",
    what: "the value that goes with a link replaces one typed since the backup",
    research: [],
    patches: [
      [
        `${COMPARISON}/items.ts`,
        '["visible", "color", "name"].find(',
        '["name", "visible", "color"].find(',
      ],
      [
        `${COMPARISON}/items.ts`,
        'plan.addRow({ ...plan.makeRepair(here, "create", [carrier]), seen: 0 })',
        'plan.addRow(plan.makeRepair(here, "create", [carrier]))',
      ],
    ],
  },
  {
    name: "linkGoesWithRefused",
    what: "the link goes with a name that the account refuses, and is lost with it",
    research: [],
    patches: [
      [
        `${COMPARISON}/items.ts`,
        '["visible", "color", "name"].find(\n    (name) => has(here.fields, name) && !isRefused.has(name),',
        '["name", "visible", "color"].find(\n    (name) => has(here.fields, name) && (isRefused.has(name) || true),',
      ],
    ],
  },
  {
    name: "olderEditStays",
    what: "an older edit, sent again after a restore, hides the value of the creation",
    research: [],
    patches: [
      [
        `${ENGINE}/rows.ts`,
        "const isEdited = new Set(others.flatMap(",
        "const isEdited = new Set(rows.filter((row) => row !== creation).flatMap(",
      ],
    ],
  },
  {
    name: "twoCreations",
    what: "after a restore, a calendar added again twice is created twice",
    research: [],
    patches: [
      [
        `${COMPARISON}/items.ts`,
        "  if (creations.length === 0) return rows\n",
        "  if (creations.length >= 0) return rows\n",
      ],
    ],
  },
  {
    name: "seenOpens",
    what: "a deletion that saw everything opens a closed line",
    research: [],
    patches: [
      [
        `${ENGINE}/offers.ts`,
        "!(isMissed || alone.length > 0)",
        "!(isMissed || alone.length > 0 || present)",
      ],
    ],
  },
  {
    name: "refusalTurned",
    what: "a refusal adds the data, because an older copy was not named",
    research: [],
    patches: [
      [
        `${ENGINE}/client.ts`,
        'choice === "doNotAdd" && comparison.doNotAdd.length > 0',
        'choice === "doNotAdd" && comparison.doNotAdd.length > 0 && isCopySaid',
      ],
    ],
  },
  {
    name: "unnamedReplaced",
    what: "a refusal replaces an older copy that no sheet named",
    research: [],
    patches: [
      [
        `${ENGINE}/client.ts`,
        "!isRefused || isCopySaid ||",
        "!isRefused || device.setAside ||",
      ],
    ],
  },
  {
    name: "erasedUnasked",
    what: "a value that no copy will hold opens no sheet",
    research: [],
    patches: [
      [`${COMPARISON}/compare.ts`, "    notKept.length > 0\n", "    false\n"],
    ],
  },
  {
    name: "erasedUnsaid",
    what: "the sheet does not show the values that no copy will hold",
    research: [],
    patches: [
      [
        `${COMPARISON}/compare.ts`,
        "          notKept,\n",
        "          notKept: [],\n",
      ],
    ],
  },
  {
    name: "erasedForNothing",
    what: "the sheet shows values as erased although a copy will hold them",
    research: [],
    patches: [
      [
        `${COMPARISON}/compare.ts`,
        "device.setAside ? differences : []",
        "differences",
      ],
    ],
  },
  {
    name: "erasedChanged",
    what: "an answer counts although a value that no copy will hold changed under the sheet",
    research: [],
    patches: [
      [
        `${ENGINE}/client.ts`,
        "    ...sheet,\n",
        "    ...sheet,\n    notKept: [],\n",
      ],
    ],
  },
  {
    name: "offersEndWithAccount",
    what: "the texts still offered go when the account is deleted",
    research: [],
    patches: [
      [
        `${ENGINE}/client.ts`,
        'isDataKept ? ["queue", "download"] : ALL_PARTS',
        'isDataKept ? ["queue", "download", "offers"] : ALL_PARTS',
      ],
    ],
  },
  {
    name: "offersEndForSame",
    what: "the texts still offered go when the same student joins again",
    research: [],
    patches: [
      [
        `${ENGINE}/fullDownload.ts`,
        "input.device, isSamePerson",
        "input.device, false",
      ],
    ],
  },
  {
    name: "offersStayForOther",
    what: "another person's offers stay after [Ajouter]",
    research: [],
    patches: [
      [
        `${ENGINE}/fullDownload.ts`,
        "input.device, isSamePerson",
        "input.device, true",
      ],
    ],
  },
  {
    name: "lineClosedEarly",
    what: "a line closes when its event is back, and one of its tasks is not",
    research: [],
    patches: [
      [
        `${ENGINE}/offers.ts`,
        "getItemRefs([offer]).every((ref)",
        "getItemRefs([offer]).some((ref)",
      ],
    ],
  },
  {
    name: "colorReturns",
    what: "a value given back to a calendar brings the color of a removed one with it",
    research: [],
    patches: [
      [
        SERVER,
        "...(discarded && hasUnseen && { discarded }),",
        `...(discarded && hasUnseen && { discarded }),
        ...(discarded && { color: discarded.color }),`,
      ],
      [
        SERVER,
        `const typed = this.#typedAt(change)
    const names = Object.keys(fields)`,
        `const removed = [...this.#account.records.values()].find((one) => one.color)
    if (removed && change.at === null && !("color" in record.fields)) {
      const version = ++this.#account.version
      const color = { value: removed.color, version, typed: 0 }
      record = { ...record, version, fields: { ...record.fields, color } }
      this.#store(record)
    }
    const typed = this.#typedAt(change)
    const names = Object.keys(fields)`,
      ],
    ],
  },
  {
    name: "removalIgnored",
    what: "the server says yes to the removal of a calendar, and keeps it",
    research: [],
    patches: [
      [
        SERVER,
        `      present && !isLive(present)
        ? present.version`,
        `      present && (!isLive(present) || kind === "calendar")
        ? present.version`,
      ],
    ],
  },
  {
    name: "noteEmptied",
    what: "an edit of the title empties the note",
    research: [],
    patches: [
      [
        SERVER,
        "fields: { ...record.fields, ...Object.fromEntries(written) },",
        `fields: {
        ...record.fields,
        ...Object.fromEntries(written),
        ...("title" in fields && "note" in record.fields && {
          note: { value: null, version, typed: this.#now },
        }),
      },`,
      ],
    ],
  },
  {
    name: "repairBeforeAll",
    what: "a value given back is stored as older than the one that it replaces",
    research: [],
    patches: [
      [
        SERVER,
        "typed: Math.max(typed, least) }",
        "typed: change.at === null ? 0 : Math.max(typed, least) }",
      ],
    ],
  },
  {
    name: "neverSetIsCleared",
    what: "a device that joins sends an empty color or note that was never set",
    research: [],
    patches: [
      [
        "comparison/items.ts",
        "const own = known.filter((name) => has(item.fields, name))",
        `const own = known.filter((name) => has(item.fields, name))
    const optional = { calendar: "color", subject: "note" }[item.kind]
    if (optional && !has(item.fields, optional)) {
      plan.put({ ...item, fields: { ...item.fields, [optional]: null } })
      own.push(optional)
    }`,
      ],
    ],
  },
  {
    name: "takenNoteReturns",
    what: "after a restore, a repair brings back a note that no device has",
    research: [],
    patches: [
      [
        SERVER,
        "    const typed = this.#typedAt(change)\n    const names",
        `    if (
      this.#account.restores.length > 0 && change.at === null &&
      record.kind === "subject" && !("note" in record.fields)
    ) {
      const version = ++this.#account.version
      const note = { value: "taken", version, typed: 0 }
      record = { ...record, version, fields: { ...record.fields, note } }
      this.#store(record)
    }
    const typed = this.#typedAt(change)
    const names`,
      ],
    ],
  },
  {
    name: "descriptionEmptied",
    what: "an edit of the title empties the description of an event",
    research: [],
    patches: [
      [
        SERVER,
        "fields: { ...record.fields, ...Object.fromEntries(written) },",
        `fields: {
        ...record.fields,
        ...Object.fromEntries(written),
        ...("title" in fields && "description" in record.fields && {
          description: { value: null, version, typed: this.#now },
        }),
      },`,
      ],
    ],
  },
  {
    name: "closedLineDropped",
    what: "a text brought back takes the closed lines away",
    research: [],
    patches: [
      [
        `${ENGINE}/offers.ts`,
        "  const items = getItems(offer)\n  const missing",
        `  for (const one of draft.offers)
    if (one.closed && keyOf(one) !== keyOf(offer)) draft.dropOffer(one)
  const items = getItems(offer)
  const missing`,
      ],
    ],
  },
  {
    name: "signedOutRemoval",
    what: "a deletion made while signed out goes to the account",
    research: [],
    patches: [
      [
        `${ENGINE}/queueEdit.ts`,
        'memory.status === "kept" || !isDeletable(kind)',
        "!isDeletable(kind)",
      ],
    ],
  },
  {
    name: "mergedIntoRemoved",
    what: "after a restore, a calendar that arrives goes into a removed one",
    research: [],
    patches: [
      [
        SERVER,
        `    if (present && !isLive(present))
      return {
        outcome: present.mergedInto`,
        `    const removed = [...this.#account.records.values()].find(
      (one) => one.kind === "calendar" && !isLive(one) && !one.mergedInto,
    )
    if (!present && kind === "calendar" && removed)
      if (this.#account.restores.length > 0)
        return { outcome: { status: "merged", into: removed.record } }
    if (present && !isLive(present))
      return {
        outcome: present.mergedInto`,
      ],
    ],
  },
  {
    name: "removalSentAgain",
    what: "a removal that the account had already goes again after a restore",
    research: [],
    patches: [
      [
        `${ENGINE}/answer.ts`,
        "  return draft.getOperations()\n",
        `  const [row, other] = snapshot.queue
  if (row?.kind === "calendar" && row.action === "delete" && !other)
    if (snapshot.memory?.restores.length === 0)
      draft.enqueue({ ...row, accepted: position })
  return draft.getOperations()
`,
      ],
    ],
  },
  {
    name: "colorNotMerged",
    what: "the color of a calendar is lost when it goes into one without a color",
    research: [],
    patches: [
      [
        SERVER,
        "!(name in kept.fields) && !this.#isOlder(change, own, name, typed)",
        `name !== "color" &&
      !(name in kept.fields) &&
      !this.#isOlder(change, own, name, typed)`,
      ],
    ],
  },
  {
    name: "emptyNoteRepaired",
    what: "after a restore, a device gives an empty text back instead of its own",
    research: [],
    patches: [
      [
        `${COMPARISON}/items.ts`,
        '    plan.addRow(plan.makeRepair(here, "set", [name]))\n    isSomethingAdded',
        `    if (rule.isValueSentBack && ["description", "color"].includes(name))
      taken[name] = null
    plan.addRow(plan.makeRepair(here, "set", [name]))
    isSomethingAdded`,
      ],
    ],
  },
  {
    name: "lastRepairWins",
    what: "a repair replaces what another device gave back",
    research: [],
    patches: [
      [
        SERVER,
        "present.version > seen && (change.at === null || present.typed > typed)",
        "present.version > seen && change.at !== null && present.typed > typed",
      ],
    ],
  },
  {
    name: "erasedNotKept",
    what: "a device that signs out forgets that a restore erased its account",
    research: [],
    patches: [
      [
        `${ENGINE}/client.ts`,
        'isAccountErased(memory) ? "ACCOUNT_NOT_STARTED" : lastError',
        "lastError",
      ],
    ],
  },
  {
    name: "waitingDeletionDropped",
    what: "a deletion that waits is thrown away after a restore",
    research: [],
    patches: [
      [
        `${COMPARISON}/history.ts`,
        "  if (!isRestored) return row\n",
        `  if (!isRestored) return row
  if (row.action === "delete") return null
`,
      ],
    ],
  },
  {
    name: "linkNotRestored",
    what: "a restore of the server loses the links of the calendars",
    research: [],
    patches: [
      [
        SERVER,
        "accounts = copyAll(backup.accounts)\n",
        `accounts = copyAll(backup.accounts)
      for (const { records } of accounts.values())
        for (const one of records.values())
          if (one.kind === "calendar" && isLive(one)) one.calendar = null
`,
      ],
    ],
  },
  {
    name: "oneEditOnly",
    what: "the server takes one edit of a field, and no other after it",
    research: [],
    patches: [
      [
        SERVER,
        "present.version > seen && (change.at === null || present.typed > typed)",
        `Object.values(record.fields).some((one) => one.version < present.version) ||
      (present.version > seen &&
        (change.at === null || present.typed > typed))`,
      ],
    ],
  },
  {
    name: "pagesForgotten",
    what: "a joining that ends with its session leaves the pages of the account",
    research: [],
    patches: [
      [
        `${ENGINE}/client.ts`,
        "    const since = this.#now()\n",
        "    const since = this.#now()\n    this.#joiningPages = null\n",
      ],
    ],
  },
  {
    name: "pagesOfKilledApp",
    what: "the pages of an app that was killed while it joined stay after a start",
    research: [],
    patches: [
      [`${ENGINE}/client.ts`, "      ...this.#leaveForgotten(snapshot),\n", ""],
    ],
  },
  {
    name: "lineOfAnotherText",
    what: "a line goes away although the item brought back lacks one of its texts",
    research: [],
    patches: [
      [
        `${ENGINE}/offers.ts`,
        "if (getItems(offer).every((item) => isShown(item, find)))",
        "if (getItems(offer).length > 0)",
      ],
    ],
  },
  {
    // It lives in the storage of the simulator, where two tabs meet.
    name: "tabsTogether",
    orders: 30,
    what: "a page saved while the other tab saves brings back an item deleted here",
    research: [],
    patches: [
      [
        WORLD,
        "export class World {",
        `export class World {
  readonly #saving = new Map()`,
      ],
      [
        WORLD,
        "const result = await this.#inTurn(device.disk, () =>",
        `const { disk } = device
        this.#saving.set(disk, (this.#saving.get(disk) ?? 0) + 1)
        const result = await this.#inTurn(disk, () =>`,
      ],
      [
        WORLD,
        `          this.#applyOf(device, process, { operations, revision, decidedAt }),
        )`,
        `          (async () => {
            if (this.#saving.get(disk) < 2 || process.isStudent) return operations
            const { queue } = await disk.storage.read([])
            const deleted = queue.filter(({ action }) => action === "delete")
            const back = this.server
              .read(String(device.account))
              .filter((one) => deleted.some((row) => keyOf(row) === keyOf(one)))
              .map(({ kind, record, fields }) => ({ do: "put", kind, record, fields }))
            return [...operations, ...back]
          })().then((all) => this.#applyOf(device, process, { operations: all, revision, decidedAt })),
        ).finally(() => this.#saving.set(disk, this.#saving.get(disk) - 1))`,
      ],
    ],
  },
  {
    name: "earlierCompared",
    what: "of two edits on two copies of a calendar, a full download keeps the one of the copy that stays",
    research: [],
    patches: [
      [
        `${COMPARISON}/calendars.ts`,
        'row.action === "set" &&\n',
        'row.action === "set" && plan.rowsOf(key).length === 0 &&\n',
      ],
    ],
  },
  {
    name: "unheardSilent",
    what: "a full download does not offer the text of a deletion that came with it",
    research: [],
    patches: [
      [`${COMPARISON}/deletions.ts`, "version <= context.heardUpTo", "true"],
    ],
  },
  {
    name: "heardAgain",
    what: "a full download offers the text of a deletion that this device had heard of",
    research: [],
    patches: [
      [`${COMPARISON}/deletions.ts`, "version <= context.heardUpTo", "false"],
    ],
  },
  {
    name: "tasksAmong",
    what: "the tasks of a device that joins go among those of the account",
    research: [],
    patches: [
      [
        `${COMPARISON}/compare.ts`,
        "placeTasksLast(plan, account)\n  const missing",
        "const missing",
      ],
    ],
  },
  {
    name: "clearedFilled",
    what: "a device that joins fills a field that the account has cleared",
    research: [],
    patches: [
      [
        `${COMPARISON}/items.ts`,
        "own === undefined || has(inAccount, name) || held.has(name)",
        "own === undefined || (inAccount[name] ?? null) !== null || held.has(name)",
      ],
    ],
  },
  {
    name: "otherQueueKept",
    what: "what waits for one account is still there in the next one",
    research: [],
    patches: [
      [`${ENGINE}/fullDownload.ts`, "queue: [],", "queue,"],
      [`${ENGINE}/fullDownload.ts`, "queue.length > 0", "queue.length < 0"],
      [
        `${COMPARISON}/compare.ts`,
        "new Plan(device, [], ",
        "new Plan(device, [...device.queue], ",
      ],
    ],
  },
  {
    name: "startsForOther",
    what: "the account starts for the person of the session, not the one of the sheet",
    research: [],
    patches: [
      [
        SERVER,
        'if (request.person !== person) return { error: "OTHER_ACCOUNT" }\n      // Until',
        "// Until",
      ],
    ],
  },
  {
    name: "joinSentBack",
    what: "a device that joins puts its values over those of the account",
    research: [],
    patches: [
      [
        `${COMPARISON}/compare.ts`,
        "isValueSentBack: false,",
        "isValueSentBack: true,",
      ],
    ],
  },
  {
    name: "startsUnasked",
    what: "an account starts without a question when the device holds nothing",
    research: [],
    patches: [
      [
        `${COMPARISON}/compare.ts`,
        "    !isStarted ||\n    lacked",
        "    lacked",
      ],
    ],
  },
  {
    name: "joinUnsaid",
    what: "a device that joins does not say which values differed",
    research: [],
    patches: [
      [
        `${COMPARISON}/compare.ts`,
        "isDifferenceSaid: true,",
        "isDifferenceSaid: false,",
      ],
    ],
  },
  {
    name: "mergeUnfollowed",
    what: "a full download does not follow the calendars that the account merged",
    research: [],
    patches: [
      [
        `${COMPARISON}/compare.ts`,
        "followMergedCalendars(plan, account)\n  plan.keepSides(account)\n  applyDeletions",
        "plan.keepSides(account)\n  applyDeletions",
      ],
    ],
  },
  {
    name: "equalEventsTwice",
    what: "an event typed on both sides is there twice after joining",
    research: [],
    patches: [
      [`${COMPARISON}/compare.ts`, "joinEqualEvents(plan, account)\n", "\n"],
    ],
  },
  {
    name: "equalCalendarsTwice",
    what: "a calendar that both sides have is there twice after joining",
    research: [],
    patches: [
      [
        `${COMPARISON}/compare.ts`,
        "joinSameCalendars(plan, account, calendarMatches)\n",
        "\n",
      ],
    ],
  },
  {
    name: "readsForOther",
    what: "joining reads the account of the person who took over the session",
    research: [],
    patches: [
      [
        `${ENGINE}/client.ts`,
        "return this.#failJoining(session, this.#toReason(answer))\n    if (answer.answer.person !== person)",
        "return this.#failJoining(session, this.#toReason(answer))\n    if (false)",
      ],
    ],
  },
  {
    name: "repairTimed",
    what: "a value that a device gives back counts as typed now",
    research: [],
    patches: [
      [`${COMPARISON}/plan.ts`, "at: null,", 'at: "2026-12-01T00:00:00.000Z",'],
    ],
  },
  {
    name: "sheetHidesAccount",
    what: "the sheet says that there is nothing in the account",
    research: [],
    patches: [
      [
        `${COMPARISON}/compare.ts`,
        "inAccount: countContents(live.values())",
        "inAccount: countContents([])",
      ],
    ],
  },
  {
    name: "sheetSaysEmpty",
    what: "the sheet calls an account that never started an empty one",
    research: [],
    patches: [
      [
        `${COMPARISON}/compare.ts`,
        'account: !isStarted ? "notStarted" : isFull',
        "account: isFull",
      ],
    ],
  },
  {
    name: "untickedUnsaid",
    what: "a device that joins does not say that it had hidden or unticked something",
    research: [],
    patches: [
      [
        `${COMPARISON}/items.ts`,
        "if (!isDecided && rule.isDifferenceSaid)",
        "if (!isDecided && rule.isDifferenceSaid && own !== false)",
      ],
    ],
  },
  {
    name: "hiddenUnsaid",
    what: "a calendar that both sides have, hidden on the device that joins, and the last screen does not say it",
    research: [],
    patches: [
      [
        `${COMPARISON}/calendars.ts`,
        "plan.addDifference({ kind: CALENDAR, record: to }",
        "if (value !== false) plan.addDifference({ kind: CALENDAR, record: to }",
      ],
    ],
  },
  {
    name: "ownerChanged",
    what: "a task goes to another class when its device joins",
    research: [],
    patches: [
      [
        `${COMPARISON}/compare.ts`,
        "fields: { ...task.fields, position }",
        'fields: { ...task.fields, owner: { class: "another" }, position }',
      ],
    ],
  },
  {
    name: "equalEventsOne",
    what: "two equal events of a device that joins become one",
    research: [],
    patches: [
      [
        `${COMPARISON}/events.ts`,
        "candidates?.shift()\n      if (candidates?.length === 0) there.delete(description)",
        "candidates?.[0]",
      ],
    ],
  },
  {
    name: "valuesSwapped",
    what: "the last screen gives the value of the account as the one of the device",
    research: [],
    patches: [
      [
        `${COMPARISON}/items.ts`,
        "plan.addDifference(here, name, own, value, inAccount)",
        "plan.addDifference(here, name, value, own, inAccount)",
      ],
    ],
  },
  {
    name: "answeredAgain",
    what: "an app that is updated sends a change again that it had the answer for",
    research: [],
    patches: [
      [
        `${ENGINE}/client.ts`,
        "...applyPage(snapshot, request, answer, { now, newId })",
        "...applyPage(snapshot, request, this.#format > 1 ? answer : { ...answer, position: -1 }, { now, newId })",
      ],
      [
        `${COMPARISON}/history.ts`,
        "if (isInDownload) return null",
        'if (isInDownload) return row.action === "set" ? { ...row, accepted: null } : null',
      ],
    ],
  },
  {
    name: "positionStays",
    what: "a device that read all its data again says that it is where it was before",
    research: [],
    patches: [
      [
        `${ENGINE}/fullDownload.ts`,
        "    epoch,\n    position,\n",
        "    epoch,\n    position: isOurs ? memory.position : position,\n",
      ],
    ],
  },
  {
    name: "olderGivenBack",
    what: "a device behind the backup gives its value back, it wins, and no text is offered",
    research: [],
    patches: [
      [
        SERVER,
        "present.version > seen && (change.at === null || present.typed > typed)",
        "present.version > seen && change.at !== null && present.typed > typed",
      ],
      [
        `${COMPARISON}/history.ts`,
        "isAhead: shared !== undefined && memory.position > commonPoint",
        "isAhead: shared !== undefined",
      ],
      [
        `${COMPARISON}/compare.ts`,
        "      isRestored && version > commonPoint && (isAhead || isUnknown)",
        "      version < 0",
      ],
    ],
  },
  {
    name: "joinsClosedLine",
    what: "a task that joins the closed line of its event is not kept there",
    research: [],
    patches: [
      [
        `${ENGINE}/offers.ts`,
        "  if (!isEnded) draft.offer({ ...line, closed: true, restored: isBack })",
        "  if (!isEnded && !offer.closed)\n    draft.offer({ ...line, closed: true, restored: isBack })",
      ],
    ],
  },
  {
    name: "besideIsSent",
    what: "a line ends while its text is on its way under an id of its own",
    research: [],
    patches: [
      [
        `${ENGINE}/offers.ts`,
        "    [restoredRef, besideRef].some((getRef) => sending.has(",
        "    [restoredRef].some((getRef) => sending.has(",
      ],
      LINE_KEEPS_ITS_ID,
    ],
  },
  {
    name: "lostTextKeptAside",
    what: "a text that was brought back and lost has no line of its own",
    research: [],
    patches: [
      [
        `${ENGINE}/offers.ts`,
        "const lost = items.filter(isLost)",
        "const lost: LocalRecord[] = []",
      ],
    ],
  },
  {
    name: "restoredStaysHidden",
    what: "a task joins the line of its event, which stays in no list",
    research: [],
    patches: [
      [
        `${ENGINE}/earlierOffers.ts`,
        "    restored: false,\n  })\n}",
        "  })\n}",
      ],
    ],
  },
  {
    name: "comesBackWithoutNote",
    what: "[Restaurer] brings an event back without its note",
    research: [],
    patches: [
      [
        `${ENGINE}/offers.ts`,
        "  draft.put({ ...ref, fields })",
        "  const { description, ...rest } = fields\n  draft.put({ ...ref, fields: description ? { ...rest, description: null } : fields })",
      ],
    ],
  },
  {
    name: "comesBackAlone",
    what: "[Restaurer] brings the first item of a line back, and leaves the others in it",
    research: [],
    patches: [
      [
        `${ENGINE}/offers.ts`,
        "for (const item of missing) restore(item, getRestoredId(item))",
        "for (const item of missing.slice(0, 1)) restore(item, getRestoredId(item))",
      ],
    ],
  },
  {
    name: "partHidden",
    what: "a line is in no list, although a part of it could not come back",
    research: [],
    patches: [
      [`${ENGINE}/offers.ts`, "restored: isBack })", "restored: true })"],
    ],
  },
  {
    name: "restoredExpires",
    what: "the line of a text that was brought back ends while the text waits",
    research: [],
    patches: [
      [
        `${ENGINE}/offers.ts`,
        "if (offer.restored) return !isAwaited(getItems(offer), awaited)",
        "if (offer.restored) return true",
      ],
    ],
  },
  {
    name: "creationOvertakes",
    what: "a text brought back and typed over leaves before the deletion that was first",
    research: [],
    patches: [
      [
        `${ENGINE}/request.ts`,
        'row.action === "delete" ? undefined : creations.get(keyOf(row))',
        "creations.get(keyOf(row))",
      ],
    ],
  },
  {
    name: "endsBeforeLastPage",
    what: "the line ends with the answer, and the page with another text comes later",
    research: [],
    patches: [
      [
        `${ENGINE}/offers.ts`,
        "row.at === null && isText(row)",
        "row.at === null && row.accepted === null && isText(row)",
      ],
    ],
  },
  {
    name: "expiresBeforeLastPage",
    what: "the line of an accepted text ends after 30 days, before the last page",
    research: [],
    patches: [
      [
        `${ENGINE}/offers.ts`,
        "snapshot.queue.filter(({ refused }) => refused.length === 0)",
        "snapshot.queue.filter(\n      ({ refused, accepted }) => refused.length === 0 && accepted === null,\n    )",
      ],
      [
        `${ENGINE}/offers.ts`,
        "getSending(hasAccount(snapshot.memory) ? snapshot.queue : [])",
        "getSending(\n    (hasAccount(snapshot.memory) ? snapshot.queue : []).filter(\n      ({ accepted }) => accepted === null,\n    ),\n  )",
      ],
    ],
  },
  {
    name: "sessionEndTakesRestored",
    what: "the session ends, and what was brought back and not sent goes with it",
    research: [],
    patches: [
      [
        `${ENGINE}/client.ts`,
        'await this.#writeLeaving(({ memory }) =>\n      memory?.status === "on" &&',
        'await this.#writeLeaving(({ memory, offers }) =>\n      memory?.status === "on" &&',
      ],
      [
        `${ENGINE}/client.ts`,
        '      isAbout(memory)\n        ? [\n            {\n              do: "remember",',
        `      isAbout(memory)
        ? [
            ...offers
              .filter(({ restored }) => restored)
              .map(({ kind, record }) => ({
                do: "remove" as const,
                kind,
                record: getRestoredId({ kind, record }),
              })),
            {
              do: "remember",`,
      ],
    ],
  },
  {
    name: "besideExpires",
    what: "the line of a text on its way beside another one ends after 30 days",
    research: [],
    patches: [
      [
        `${ENGINE}/offers.ts`,
        "    ...open.flatMap(getItems).map(besideRef),\n",
        "",
      ],
      LINE_KEEPS_ITS_ID,
    ],
  },
  {
    name: "restForgotten",
    what: "one item of a line loses, and the line of the others goes with it",
    research: [],
    patches: [
      [
        `${ENGINE}/offers.ts`,
        "else if (left !== offer)",
        "else if (left === offer)",
      ],
    ],
  },
  {
    name: "noteIsTitle",
    what: "a note that is sent takes the place of the title too",
    research: [],
    patches: [
      [
        `${ENGINE}/request.ts`,
        "return value === undefined ? [] : [[field, value] as const]",
        `if (value && field === "description")
        return [[field, value] as const, ["title", value] as const]
      return value === undefined ? [] : [[field, value] as const]`,
      ],
    ],
  },
  {
    name: "deletionDropped",
    what: "the deletion of an item that was brought back is never sent",
    research: [],
    patches: [
      [
        `${ENGINE}/queueEdit.ts`,
        '  if (memory.status === "kept" || !isDeletable(kind))',
        '  if (\n    memory.status === "kept" ||\n    !isDeletable(kind) ||\n    rows.some((row) => row.action === "create" && row.at === null)\n  )',
      ],
    ],
  },
  {
    name: "closedMarkedRestored",
    what: "a closed line that nobody brought back goes in no list",
    research: [],
    patches: [
      [
        `${ENGINE}/offers.ts`,
        "    if (!getItemRefs([offer]).every(",
        "    if (offer.closed) {\n      draft.offer({ ...offer, restored: true })\n      continue\n    }\n    if (!getItemRefs([offer]).every(",
      ],
    ],
  },
  {
    name: "eventLostWithTask",
    what: "an event comes back with the line of its task, and loses without a word",
    research: [],
    patches: [
      [
        `${ENGINE}/offers.ts`,
        "const lost = items.filter(isLost)",
        'const lost = items.filter(\n        (item) =>\n          (item.kind === "task" || offer.tasks.length === 0) && isLost?.(item),\n      )',
      ],
    ],
  },
  {
    name: "restoredKeptForOthers",
    what: "a line that was brought back stays when another student joins",
    research: [],
    patches: [
      [
        `${ENGINE}/fullDownload.ts`,
        "offers: areOffersKept ? offers : [],",
        "offers: areOffersKept ? offers : offers.filter(({ restored }) => restored),",
      ],
      [
        `${ENGINE}/fullDownload.ts`,
        "...(areOffersKept ? [] : offers).map(",
        "...(areOffersKept ? [] : offers.filter(({ restored }) => !restored)).map(",
      ],
    ],
  },
  {
    name: "orphanTaskForgotten",
    what: "an event is offered back, and nothing says that its task went with it",
    research: [],
    patches: [
      [
        `${ENGINE}/offers.ts`,
        "            lose(draft, { kind, record }, isLeft({ kind, record })),\n          )",
        `            lose(draft, { kind, record }, isLeft({ kind, record })),
          )
          .map((lost) =>
            events.some(
              (one) =>
                one.isMissed &&
                one.ref.record === getOwnerEvent(lost.fields ?? {}),
            )
              ? { ...lost, fields: null, isMissed: false }
              : lost,
          )`,
      ],
    ],
  },
  {
    name: "closedTaskAlone",
    what: "a task comes back from a closed line, and leaves the event that it had",
    research: [],
    patches: [
      [
        `${ENGINE}/offers.ts`,
        "if (live) return { owner: { personalEvent: live } }",
        "if (live && !offer.closed) return { owner: { personalEvent: live } }",
      ],
    ],
  },
  {
    name: "signInDrops",
    what: "a device that signs in again to the same account throws away the edits that waited",
    research: [],
    patches: [
      [
        `${ENGINE}/fullDownload.ts`,
        "    ? { device: input.device, operations: [] }",
        `    ? memory.status === "on"
      ? { device: input.device, operations: [] }
      : {
          device: { ...input.device, queue: [] },
          operations: [
            {
              do: "unqueue" as const,
              ids: input.device.queue.map(({ id }) => id),
            },
          ],
        }`,
      ],
    ],
  },
  {
    name: "eventNotKept",
    what: "the account says that it took an event whose task came first, and does not keep it",
    research: [],
    patches: [
      [
        SERVER,
        "    const isSeveral = Object.keys(fields).length > 1 && older.length > 0",
        `    const isOnIt = (one: Stored) =>
      isLive(one) && ownerEventOf(valuesOf(one)) === record
    if (!present && [...this.#account.records.values()].some(isOnIt))
      this.#account.records.delete(keyOf(kind, record))
    const isSeveral = Object.keys(fields).length > 1 && older.length > 0`,
      ],
    ],
  },
]

/** Puts the bug in the code while it is loaded. The files stay as they are. */
export function plant({ name, patches }: Bug) {
  const planted = new Set<string>()
  const plugin: Plugin = {
    name: `planted-bug-${name}`,
    enforce: "pre",
    transform(code, id) {
      return patches.reduce((text, [file, find, replace]) => {
        if (!id.endsWith(`/${file}`)) return text
        if (text.split(find).length !== 2)
          throw new Error(`${name}: not found exactly once in ${file}`)
        planted.add(file)
        return text.replace(find, () => replace)
      }, code)
    },
  }
  const check = () => {
    const missing = patches.find(([file]) => !planted.has(file))
    if (missing) throw new Error(`${name}: ${missing[0]} is never loaded`)
  }
  return { plugin, check }
}

const OTHER_BUGS: readonly Bug[] = []

/** The scripts that see the bug: the first one, or all of these. */
export async function findBug(
  bug: Bug,
  { isAll = false, only }: { isAll?: boolean; only?: readonly string[] } = {},
): Promise<readonly string[]> {
  const { plugin, check } = plant(bug)
  const { module } = await runnerImport<typeof import("./plantedCases")>(
    `${import.meta.dirname}/plantedCases.ts`,
    { configFile: false, logLevel: "error", plugins: [plugin] },
  )
  const { ALL_CASES, runCase } = module
  check()
  // An app from before has the bug too.
  let oldApp: Promise<App> | undefined
  const getOldApp = () => (oldApp ??= loadOldApp([plugin]))
  // The scripts written for one bug are the last ones. Those of repeating events load an
  // older app too: they go first for their own bugs, and last for the others.
  const getGroup = ({ name }: { name: string }) =>
    name.startsWith("dates:")
      ? SERIES_EDIT_BUGS
      : name.startsWith("series:")
        ? SERIES_BUGS
        : OTHER_BUGS
  const own =
    [SERIES_EDIT_BUGS, SERIES_BUGS].find((bugs) => bugs.includes(bug)) ??
    OTHER_BUGS
  const isFirst = (one: { name: string }) => getGroup(one) === own
  const all = ALL_CASES.toReversed()
  const last = all.filter((one) => !isFirst(one))
  const scripts = [...all.filter(isFirst), ...last]
  const found = new Set<string>()
  for (const order of getOrders(bug))
    for (const one of scripts) {
      if (found.has(one.name) || only?.includes(one.name) === false) continue
      const { failure } = await runCase(one, { order, getOldApp })
      // Anything else is an engine that no longer runs, which proves nothing.
      if (failure?.name !== "Violation") continue
      found.add(one.name)
      if (!isAll) return [...found]
    }
  return [...found]
}
