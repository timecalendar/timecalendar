import type {
  AnyChange,
  Fields,
  LocalRecord,
  OfferedText,
} from "../../../src/sync/contract"
import { type Exception, Violation } from "./judge"
import type { Action, Script } from "./script"
import { toText } from "./toText"
import type { End } from "./world"

// Scripts written by hand. The first two groups come from the research (X06),
// the third from X01, the others from the ticket and from the reviews of the
// contract. When a script begins with two devices, number 2 is their copy.

export type Case = {
  readonly name: string
  readonly script: Script
  /** The exceptions of D02 that the judge uses. All of them, and no other. */
  readonly accepts: readonly Exception[]
  /**
   * The same on the real server, when it differs there: a change waits when the
   * page is full, where the model takes one. The phone asks once more, so the
   * restore of the script comes before that change is accepted.
   */
  readonly acceptsOnServer?: readonly Exception[] | undefined
  /** What must be true at the end, beyond the rules of the judge. */
  readonly check: ((end: End) => void) | null
  /** The same on the real server, for a script whose situation it never brings. */
  readonly checkOnServer?: ((end: End) => void) | undefined
  /** The rule of the judge that it breaks, for a case that nothing prevents. */
  readonly breaks: string | null
  /** For what happens at once, when only some orders show the end. */
  readonly order?: number | undefined
}
type Expected = Partial<Omit<Case, "name" | "script">>

// --- The kinds of `KIND_CHOICES`, and their fields ---------------------------

export const CALENDAR = 0
export const EVENT = 1
export const TASK = 2
const HIDDEN = 3
export const MARK = 4
export const SUBJECT = 5
/** Of an event and of a subject: a title, a color, and a longer text. */
export const [title, color, note] = [0, 1, 3]
const emoji = 2
export const calendarColor = 2
/** Of an event. */
export const exam = 4
export const location = 5
const DAY = 1440

// --- The actions -------------------------------------------------------------

export const edit = (d: number, field = title, kind = 0, n = 0): Action => ({
  a: "edit",
  d,
  kind,
  n,
  field,
})
export const type = (
  d: number,
  value: string | null,
  field = title,
  kind = 0,
): Extract<Action, { a: "edit" }> => ({
  a: "edit",
  d,
  kind,
  n: 0,
  field,
  value,
})
export const clear = (d: number, field: number): Action => ({
  a: "clear",
  d,
  kind: 0,
  n: 0,
  field,
})
export const add = (d: number, kind = 0, n = 0): Action => ({
  a: "add",
  d,
  kind,
  n,
})
export const remove = (d: number, kind = 0, n = 0): Action => ({
  a: "delete",
  d,
  kind,
  n,
})
export const undo = (d: number): Action => ({ a: "undo", d })
const move = (d: number, n: number, to: number): Action => ({
  a: "move",
  d,
  n,
  to,
})
export const tooLong = (d: number): Action => ({ a: "tooLong", d, n: 0 })
const openForm = (d: number): Action => ({ a: "openForm", d, kind: 0, n: 0 })
const saveForm = (
  d: number,
  field: number,
  mode: "all" | "changed",
): Action => ({
  a: "saveForm",
  d,
  field,
  mode,
})
export const bringBack = (d: number, n = 0): Action => ({
  a: "restoreOffer",
  d,
  n,
})
/** Brings the line back that says this text. */
export const bringBackText = (d: number, text: string) =>
  ({ a: "restoreOffer", d, n: 0, text }) satisfies Action
export const sync = (d: number): Action => ({ a: "sync", d, fates: [] })
export const step = (
  d: number,
  fate: "ok" | "loseRequest" | "loseAnswer" | "twice" = "ok",
): Action => ({ a: "step", d, fate })
/** One request, and the student types before the answer is written. */
export const typeDuringAnswer = (
  d: number,
  value: string,
  field = title,
): Action => ({
  a: "step",
  d,
  fate: "ok",
  busy: { before: 0, kind: 0, n: 0, field, value },
})
export const wait = (hours: number): Action => ({ a: "wait", hours })
export const clock = (d: number, minutes: number): Action => ({
  a: "clock",
  d,
  minutes,
})
export const signOut = (d: number) =>
  ({ a: "signOut", d, mode: "keep" }) satisfies Action
export const signIn = (
  d: number,
  account = 0,
  choice: "add" | "doNotAdd" = "add",
): Action => ({
  a: "signIn",
  d,
  account,
  choice,
})
const backUp: Action = { a: "backUp", d: 0 }
/** The backup of device 0 on a new device. The old one lives on, or not. */
const copy: Action = { a: "fromBackup", d: 0 }
const replace: Action = { a: "fromBackup", d: 0, lost: true }
export const clone = (d: number): Action => ({ a: "clone", d })
const withoutQueue: Action = { a: "withoutQueue", d: 0 }
const withQueue: Action = { a: "withQueue", d: 0 }
export const downgrade = (d: number): Action => ({ a: "downgrade", d })
export const upgrade = (d: number): Action => ({ a: "upgrade", d })
const restart = upgrade
const wipe: Action = { a: "wipe", d: 0 }
export const backUpServer: Action = { a: "backUpServer" }
export const restoreServer = { a: "restoreServer" } satisfies Action
export const forget: Action = { a: "forget" }
/** The server no longer has the calendars of the first address. */
export const loseCalendar: Action = { a: "loseCalendar", n: 0 }
const loseSeveral: Action = { a: "loseCalendar", n: 0, several: true }
export const addAgain = (d: number, n = 0): Action => ({ a: "addAgain", d, n })
export const slow = (
  d: number,
  e: number,
  minutes: number,
  field = title,
  fate: "ok" | "loseAnswer" | "twice" = "ok",
): Extract<Action, { a: "slow" }> => ({
  a: "slow",
  d,
  e,
  minutes,
  kind: 0,
  n: 0,
  field,
  fate,
})
/** The student deletes an item while a request of the same device is on its way. */
export const removeDuring = (
  d: number,
  kind = 0,
  n = 0,
): Extract<Action, { a: "slow" }> => ({
  a: "slow",
  d,
  e: d,
  does: "delete",
  minutes: 0,
  kind,
  n,
  field: title,
  fate: "ok",
})

export const script = (
  kinds: readonly number[],
  shared: number,
  actions: readonly Action[],
  more: Partial<Script> = {},
): Script => ({
  devices: 2,
  signedIn: true,
  oldApp: false,
  accounts: 1,
  kinds,
  shared,
  page: 1000,
  actions,
  ...more,
})
export const define = (
  name: string,
  defined: Script,
  { accepts = [], check = null, breaks = null, ...rest }: Expected = {},
): Case => ({ name, script: defined, accepts, check, breaks, ...rest })

// --- What is there at the end ------------------------------------------------

export function demand(isTrue: boolean, what: string, found: unknown): void {
  if (!isTrue)
    throw new Violation(
      "CASE",
      `expected ${what}, found ${JSON.stringify(found)}`,
    )
}
export const ofKind = (records: readonly LocalRecord[], kind: string) =>
  records.filter((one) => one.kind === kind)

/** The account holds exactly these items of a kind, in any order. */
export const holds =
  (kind: string, ...expected: readonly Fields[]) =>
  ({ accounts: [account = []] }: End): void => {
    const found = ofKind(account, kind)
    const isFound = (fields: Fields) =>
      found.some((one) =>
        Object.entries(fields).every(
          ([name, value]) => toText(one.fields[name]) === toText(value),
        ),
      )
    demand(
      found.length === expected.length && expected.every(isFound),
      `${kind} ${JSON.stringify(expected)}`,
      found.map(({ fields }) => fields),
    )
  }
/** One of several items of a kind has this text in its first field. */
export const hasTitle =
  (kind: string, value: string) =>
  ({ accounts: [account = []] }: End): void => {
    const found = ofKind(account, kind).map(({ fields }) => fields["title"])
    demand(found.includes(value), `a ${kind} with ${value}`, found)
  }
/** One item of a kind, and the last text typed in its first field. */
export const ends = (kind: string, value: string, field = "title") =>
  holds(kind, { [field]: value })

/** So many calendars, and the server has each of them. */
const isLinked =
  (count = 1) =>
  ({ accounts: [account = []] }: End): void => {
    const found = ofKind(account, "calendar")
    demand(
      found.length === count && found.every(({ calendar }) => calendar),
      `${count} calendars that the server has`,
      found,
    )
  }

/** No calendar of the account is on the server. */
const isLost = ({ accounts: [account = []] }: End): void => {
  const found = ofKind(account, "calendar")
  demand(
    found.every(({ calendar }) => calendar === null),
    "calendars that the server lost",
    found,
  )
}

/** The calendar of the first link that arrived for one added again. */
const keepsFirstLink = ({ accounts: [account = []], requests }: End) => {
  const first = requests
    .flatMap(({ request }) => request.changes)
    .find(({ link, set = {} }) => link !== undefined && !("name" in set))
  const found = ofKind(account, "calendar").map((one) => one.calendar?.token)
  demand(
    found.length === 1 && found[0] === first?.link,
    `the calendar of ${first?.link}`,
    found,
  )
}

/** The calendar of the last link that arrived for one added again. */
const keepsLastLink = ({ accounts: [account = []], requests }: End) => {
  const last = requests
    .flatMap(({ request }) => request.changes)
    .findLast(({ link, set = {} }) => link !== undefined && !("name" in set))
  const found = ofKind(account, "calendar").map((one) => one.calendar?.token)
  demand(
    found.length === 1 && found[0] === last?.link,
    `the calendar of ${last?.link}`,
    found,
  )
}

export const offersOf = ({ devices }: End, d: number, isClosed = false) =>
  (devices[d]?.offers ?? []).filter(({ closed }) => closed === isClosed)
const textsOf = (offers: readonly OfferedText[]) => JSON.stringify(offers)

/** One open line on this device, about an item with this number of tasks. */
export const offers =
  (d: number, kind: string, tasks: number, ...texts: readonly string[]) =>
  (end: End): void => {
    const found = offersOf(end, d)
    demand(
      found.length === 1 &&
        found[0]?.kind === kind &&
        found[0].tasks.length === tasks &&
        texts.every((text) => textsOf(found).includes(text)),
      `device ${d} to offer one ${kind} with ${tasks} tasks and ${texts.join(", ")}`,
      found,
    )
  }
/** One open line on this device for each of these texts, and no other. */
export const lines =
  (d: number, ...texts: readonly string[]) =>
  (end: End): void => {
    const found = offersOf(end, d).map(
      ({ fields }) => fields["title"] ?? fields["text"],
    )
    demand(
      found.length === texts.length &&
        texts.every((text) => found.includes(text)),
      `device ${d} to offer ${texts.join(" and ")}, each in a line`,
      found,
    )
  }
export const offersNothing =
  (...devices: readonly number[]) =>
  (end: End): void => {
    for (const d of devices)
      demand(
        offersOf(end, d).length === 0,
        `no line on device ${d}`,
        offersOf(end, d),
      )
  }
/** The student finds this text on the account screen of this device. */
export const canRead = (d: number, text: string) => (end: End) => {
  const found = [...offersOf(end, d), ...offersOf(end, d, true)]
  demand(textsOf(found).includes(text), `device ${d} to show ${text}`, found)
}
/** What a device asked of the account for its items, in the order it did. */
const sentBy = ({ requests }: End, d: number) =>
  requests
    .filter(({ device }) => device === d)
    .flatMap(({ request }) => request.changes)
const neverSends =
  (d: number, what: string, isWrong: (change: AnyChange) => boolean) =>
  (end: End): void => {
    const wrong = sentBy(end, d).filter(isWrong)
    demand(wrong.length === 0, `device ${d} to send no ${what}`, wrong)
  }
export const all =
  (...checks: readonly ((end: End) => void)[]) =>
  (end: End): void => {
    for (const check of checks) check(end)
  }

// --- The disputed cases of the research (X06, part A) -------------------------

const DISPUTED: readonly Case[] = [
  define(
    "copy 1: unsent edit in the backup; the old phone sends it and edits again",
    script([SUBJECT], 1, [
      edit(0),
      backUp,
      sync(0),
      edit(0),
      sync(0),
      copy,
      sync(2),
    ]),
  ),
  define(
    "copy 2: batch frozen, request lost, then backup; the old phone goes on",
    script([SUBJECT], 1, [
      edit(0),
      step(0, "loseRequest"),
      backUp,
      sync(0),
      edit(0),
      sync(0),
      copy,
      sync(2),
    ]),
  ),
  define(
    "copy 3: batch frozen, ANSWER lost, then backup; the old phone goes on",
    script([SUBJECT], 1, [
      edit(0),
      step(0, "loseAnswer"),
      backUp,
      sync(0),
      edit(0),
      sync(0),
      copy,
      sync(2),
    ]),
  ),
  define(
    "copy 4: an unsent new item in the backup; the old phone sends it and edits it",
    script([EVENT], 0, [
      add(0),
      backUp,
      sync(0),
      edit(0),
      sync(0),
      copy,
      sync(2),
    ]),
  ),
  define(
    "copy 5: frozen batch in the backup; the LAPTOP edits the field since",
    script([SUBJECT], 1, [
      edit(0),
      step(0, "loseAnswer"),
      backUp,
      sync(0),
      sync(1),
      edit(1),
      sync(1),
      copy,
      sync(2),
    ]),
  ),
  define(
    "copy 6: the old phone is lost; the backup holds the only copy of an edit",
    script([SUBJECT], 1, [edit(0), backUp, replace, sync(2)]),
  ),
  define(
    "copy 7: as 6, and the laptop changed ANOTHER field of the record since",
    script([SUBJECT], 1, [
      edit(0),
      backUp,
      clear(1, 1),
      edit(1, 1),
      edit(1, 1),
      sync(1),
      replace,
      sync(2),
    ]),
  ),
  define(
    "copy 8: as 6, and the laptop had changed the SAME field before that edit",
    script([SUBJECT], 1, [
      edit(1),
      wait(1),
      edit(0),
      backUp,
      sync(1),
      replace,
      sync(2),
    ]),
  ),
  define(
    "copy 9: as 3, and the keychain marker came along, so nobody notices",
    script([SUBJECT], 1, [
      edit(0),
      step(0, "loseAnswer"),
      backUp,
      sync(0),
      edit(0),
      sync(0),
      copy,
      sync(2),
    ]),
  ),
  define(
    "copy 10: as 9, and the server forgot the ids (90 days)",
    script([SUBJECT], 1, [
      edit(0),
      step(0, "loseAnswer"),
      backUp,
      sync(0),
      edit(0),
      sync(0),
      forget,
      copy,
      sync(2),
    ]),
  ),
  define(
    "copy 11: as 3, and the server forgot the ids (90 days)",
    script([SUBJECT], 1, [
      edit(0),
      step(0, "loseAnswer"),
      backUp,
      sync(0),
      edit(0),
      sync(0),
      forget,
      copy,
      sync(2),
    ]),
  ),
  define(
    "copy 12: an unsent delete in the backup; the old phone sent it and undid it",
    script([EVENT], 1, [
      remove(0),
      backUp,
      sync(0),
      undo(0),
      sync(0),
      copy,
      sync(2),
    ]),
  ),
  define(
    "copy 13: both phones live on and edit different fields",
    script([SUBJECT], 1, [
      edit(0),
      step(0, "loseAnswer"),
      backUp,
      copy,
      edit(0, 1),
      edit(2),
      sync(2),
      sync(0),
    ]),
  ),
  define(
    "rollback 1: an edit made with the bundle that has no sync",
    script([SUBJECT], 1, [withoutQueue, edit(0), sync(1), withQueue]),
    { breaks: "AGREE" },
  ),
  define(
    "rollback 2: a new item made with it",
    script([EVENT], 0, [withoutQueue, add(0), withQueue]),
  ),
  define(
    "rollback 3: a delete made with it",
    script([EVENT], 1, [withoutQueue, remove(0), withQueue]),
    { breaks: "OWN DELETION" },
  ),
  define(
    "rollback 4: a batch was frozen before, the same field is edited with it",
    script([SUBJECT], 1, [
      edit(0),
      step(0, "loseAnswer"),
      withoutQueue,
      edit(0),
      sync(1),
      edit(1),
      sync(1),
      withQueue,
    ]),
  ),
  define(
    "rollback 5: an unsent edit, then the field is edited with it",
    script([SUBJECT], 1, [edit(0), withoutQueue, edit(0), withQueue]),
  ),
  define(
    "downgrade 1: another device fills a field the old version does not know",
    script([EVENT], 1, [
      downgrade(0),
      sync(0),
      edit(1, note),
      edit(1, note),
      sync(1),
      sync(0),
    ]),
  ),
  define(
    "downgrade 2: an unsent edit of that field, then the old version",
    script([EVENT], 1, [edit(0, note), edit(0, note), downgrade(0), sync(0)]),
  ),
  define(
    "downgrade 3: the phone had the field, another device changes it meanwhile",
    script([EVENT], 1, [
      edit(0, note),
      edit(0, note),
      sync(0),
      sync(1),
      downgrade(0),
      sync(0),
      edit(1, note),
      edit(1, note),
      sync(1),
      sync(0),
      edit(0),
    ]),
  ),
  define(
    "wipe 1: the tables are emptied by accident",
    script([EVENT, SUBJECT], 2, [wipe, sync(0)]),
  ),
  define(
    "wipe 2: and there was an unsent edit",
    script([SUBJECT], 1, [edit(0), wipe, sync(0)]),
    {
      accepts: ["lostDevice"],
    },
  ),
  define(
    "keep 1: edits on both sides while signed out",
    script([SUBJECT], 1, [signOut(0), edit(0), edit(1, 1), sync(1), signIn(0)]),
  ),
  define(
    "keep 2: the same field on both sides while signed out",
    script([SUBJECT], 1, [signOut(0), edit(0), edit(1), sync(1), signIn(0)]),
  ),
  define(
    "keep 3: a new item, and a task deleted, while signed out",
    script([EVENT, TASK], 2, [signOut(0), add(0), remove(0, 1), signIn(0)]),
    { accepts: ["signedOut"] },
  ),
  define(
    "keep 4: a frozen batch, then sign out, edit, sign in",
    script([SUBJECT], 1, [
      edit(0),
      step(0, "loseAnswer"),
      signOut(0),
      edit(0),
      signIn(0),
    ]),
  ),
  define(
    "accounts 1: keep, then another account with 'add', then the first again",
    script(
      [EVENT],
      1,
      [
        signOut(0),
        signIn(0, 1),
        sync(0),
        edit(0),
        sync(0),
        edit(1),
        sync(1),
        signOut(0),
        signIn(0),
      ],
      { accounts: 2 },
    ),
  ),
  define(
    "accounts 2: an unsent delete for one account, then the other",
    script(
      [EVENT],
      1,
      [remove(0), signOut(0), signIn(0, 1), sync(0), signOut(0), signIn(0)],
      {
        accounts: 2,
      },
    ),
    { accepts: ["joined"] },
  ),
  define(
    "accounts 3: 'remove' on return to another account",
    script(
      [EVENT],
      1,
      [edit(0), signOut(0), signIn(0, 1, "doNotAdd"), sync(0), add(0)],
      {
        accounts: 2,
      },
    ),
    { accepts: ["joined"] },
  ),
  define(
    "restore 1: the server forgets an accepted edit",
    script([SUBJECT], 1, [
      backUpServer,
      edit(0),
      sync(0),
      sync(1),
      restoreServer,
    ]),
  ),
  define(
    "restore 2: the server forgets an accepted delete",
    script([EVENT], 1, [
      backUpServer,
      remove(0),
      sync(0),
      sync(1),
      restoreServer,
    ]),
    { accepts: ["restoredItem"] },
  ),
  define(
    "restore 3: the server forgets a new item, and an unsent edit waits on it",
    script([EVENT], 0, [
      backUpServer,
      add(0),
      sync(0),
      sync(1),
      edit(1),
      restoreServer,
      sync(0),
      sync(1),
    ]),
  ),
  define(
    "restore 4: accepted, answer lost, restore",
    script([SUBJECT], 1, [
      backUpServer,
      edit(0),
      step(0, "loseAnswer"),
      restoreServer,
    ]),
  ),
  define(
    "restore 5: after the restore one phone edits first, the other still has the newer copy",
    script([SUBJECT], 1, [
      backUpServer,
      edit(0),
      sync(0),
      sync(1),
      restoreServer,
      sync(1),
      edit(1),
      sync(1),
      sync(0),
    ]),
  ),
  define(
    "restore 6: a phone that was offline since before the snapshot has an unsent edit",
    script([SUBJECT], 1, [
      edit(1),
      backUpServer,
      clear(0, note),
      edit(0, 1),
      sync(0),
      restoreServer,
      sync(1),
      sync(0),
    ]),
  ),
  define(
    "change and change back while another device changed it",
    script([SUBJECT], 1, [
      edit(1),
      sync(1),
      wait(1),
      { a: "editBack", d: 0, kind: 0, n: 0, field: title },
      sync(0),
    ]),
  ),
  define(
    "change and change back, first half already sent",
    script([SUBJECT], 1, [edit(0), step(0), edit(1, 1), sync(1), sync(0)]),
  ),
  define(
    "a field cleared on one phone, another field changed on the other",
    script([EVENT], 1, [
      edit(0, note),
      edit(0, note),
      sync(0),
      sync(1),
      clear(0, note),
      edit(1),
      sync(1),
      sync(0),
    ]),
  ),
  define(
    "a field cleared offline while the other phone changed it before",
    script([EVENT], 1, [
      edit(0, note),
      edit(0, note),
      sync(0),
      sync(1),
      edit(1, note),
      edit(1, note),
      sync(1),
      wait(1),
      clear(0, note),
      sync(0),
    ]),
  ),
  define(
    "a field cleared, answer lost, then filled again",
    script([EVENT], 1, [
      edit(0, note),
      edit(0, note),
      sync(0),
      clear(0, note),
      step(0, "loseAnswer"),
      edit(0, note),
      edit(0, note),
      sync(0),
    ]),
  ),
  define(
    "form 1: opened before a sync, saved after it, writes ALL fields (the app today)",
    script([EVENT], 1, [
      openForm(0),
      edit(1),
      sync(1),
      sync(0),
      saveForm(0, 1, "all"),
      sync(0),
    ]),
  ),
  define(
    "form 2: as form 1, writes only what differs from the opening",
    script([EVENT], 1, [
      openForm(0),
      edit(1),
      sync(1),
      sync(0),
      saveForm(0, 1, "changed"),
      sync(0),
    ]),
  ),
  define(
    "form 3: writes only what changed, and the same field changed elsewhere",
    script([EVENT], 1, [
      openForm(0),
      edit(1),
      sync(1),
      sync(0),
      saveForm(0, 0, "changed"),
      sync(0),
    ]),
  ),
  define(
    "restore twice 1: the same backup, one phone sees both",
    script([SUBJECT], 1, [
      backUpServer,
      edit(0),
      sync(0),
      restoreServer,
      sync(0),
      edit(0),
      sync(0),
      sync(1),
      restoreServer,
    ]),
  ),
  define(
    "restore twice 2: the same backup, one phone sleeps through the first",
    script([EVENT, SUBJECT], 2, [
      backUpServer,
      edit(1),
      sync(1),
      sync(0),
      restoreServer,
      sync(0),
      edit(0),
      sync(0),
      restoreServer,
      sync(0),
      edit(0, 1),
      sync(0),
      sync(1),
    ]),
  ),
  define(
    "restore twice 3: new items after each restore, then the phone that slept",
    script([EVENT], 1, [
      backUpServer,
      add(1),
      sync(1),
      restoreServer,
      add(0),
      add(0),
      sync(0),
      restoreServer,
      sync(0),
      add(0),
      add(0),
      add(0),
      sync(0),
      sync(1),
    ]),
  ),
  define(
    "form 4: writes ALL fields, and the edit of the other phone is not here yet",
    script([EVENT], 1, [
      openForm(0),
      edit(1),
      sync(1),
      saveForm(0, 1, "all"),
      sync(0),
    ]),
  ),
  define(
    "copy 14: as 1, the old phone's clock was a day ahead, the new phone's is right",
    script([SUBJECT], 1, [
      clock(0, 1440),
      edit(0),
      backUp,
      sync(0),
      edit(0),
      sync(0),
      copy,
      clock(2, 0),
      sync(2),
    ]),
  ),
  define(
    "copy 15: as 1, the old phone's clock was a day behind, the new phone's is right",
    script([SUBJECT], 1, [
      clock(0, -1440),
      edit(0),
      backUp,
      sync(0),
      edit(0),
      sync(0),
      copy,
      clock(2, 0),
      sync(2),
    ]),
  ),
  define(
    "copy 16: as 14, but the newer value was typed on the laptop",
    script([SUBJECT], 1, [
      clock(0, 1440),
      edit(0),
      backUp,
      sync(0),
      sync(1),
      edit(1),
      sync(1),
      replace,
      clock(2, 0),
      sync(2),
    ]),
  ),
  define(
    "a01 seed 944: edit, delete, sign out with keep before sending",
    script([EVENT], 1, [
      edit(0),
      edit(1, note),
      remove(1),
      signOut(1),
      sync(0),
    ]),
    { accepts: ["notSentYet"] },
  ),
  define(
    "a01 seed 952: the same on one phone",
    script([EVENT], 0, [
      add(0),
      edit(0),
      sync(0),
      edit(0, note),
      remove(0),
      signOut(0),
      edit(0),
    ]),
    { accepts: ["notSentYet"] },
  ),
  define(
    "a01 seed 953: a good title, then a title that is too long, both unsent",
    script([EVENT], 1, [edit(0), tooLong(0), sync(0), sync(1)]),
    { accepts: ["refused"] },
  ),
  define(
    "clock 7: sent, a second edit before any download, then the clock is put forward a day",
    script([SUBJECT], 1, [
      edit(0),
      step(0),
      edit(0),
      clock(0, 1440),
      sync(0),
      sync(1),
    ]),
  ),
  define(
    "clock 8: the answer is lost, a second edit, then the clock is put forward a day",
    script([SUBJECT], 1, [
      edit(0),
      step(0, "loseAnswer"),
      edit(0),
      clock(0, 1440),
      sync(0),
      sync(1),
    ]),
  ),
  define(
    "restore 8: two phones repair at the same time, the one with the older copy sends last",
    script([SUBJECT], 1, [
      backUpServer,
      edit(0),
      sync(0),
      sync(1),
      edit(1),
      sync(1),
      restoreServer,
      step(0),
      step(0),
      step(1),
      step(1),
      sync(1),
      sync(0),
    ]),
  ),
  define(
    "restore 9: an old unsent edit from before the restore, a newer one from after it",
    script([SUBJECT], 1, [
      backUpServer,
      edit(1, 1),
      sync(1),
      edit(1, 1),
      sync(1),
      edit(1, 1),
      sync(1),
      sync(0),
      edit(0),
      restoreServer,
      sync(1),
      edit(1),
      sync(1),
      sync(0),
    ]),
  ),
  define(
    "copy 17: an unsent new item in the backup, the copy downloads everything before it sends",
    script([EVENT], 0, [
      add(0),
      backUp,
      copy,
      downgrade(2),
      step(2),
      sync(0),
      edit(0),
      sync(0),
      sync(2),
    ]),
  ),
  define(
    "restore 11: accepted but not pulled yet, the other phone saw it and replaced it after the restore",
    script([SUBJECT], 1, [
      backUpServer,
      edit(1),
      step(1),
      sync(0),
      restoreServer,
      edit(0),
      sync(0),
      sync(1),
      sync(0),
    ]),
  ),
  define(
    "restore 10: a new item is lost, two phones repair at the same time, the older copy is sent last",
    script([SUBJECT], 0, [
      backUpServer,
      add(0),
      sync(0),
      sync(1),
      edit(1),
      sync(1),
      restoreServer,
      step(0),
      step(0),
      step(1),
      step(1),
      sync(1),
      sync(0),
    ]),
  ),
  define(
    "downgrade 4: an unsent delete, then a full download comes first",
    script([EVENT], 1, [
      remove(0),
      edit(1),
      sync(1),
      downgrade(0),
      step(0),
      sync(0),
    ]),
  ),
  define(
    "tasks 1: an event is deleted on a phone that has not seen the newest task",
    script([EVENT, TASK], 1, [add(1, 1), sync(1), remove(0), sync(0), sync(1)]),
  ),
  define(
    "clock 1: sent, then the clock is put back a day, then a second edit before any download",
    script([SUBJECT], 1, [
      edit(0),
      step(0),
      clock(0, -1440),
      edit(0),
      sync(0),
      sync(1),
    ]),
  ),
  define(
    "clock 2: sent and downloaded, then the clock is put back a day, then a second edit",
    script([SUBJECT], 1, [
      edit(0),
      sync(0),
      clock(0, -1440),
      edit(0),
      sync(0),
      sync(1),
    ]),
  ),
  define(
    "clock 3: two edits offline, the clock is put back a day in between",
    script([SUBJECT], 1, [edit(0), clock(0, -1440), edit(0), sync(0), sync(1)]),
  ),
  define(
    "clock 4: the answer is lost, the clock is put back a day, then a second edit",
    script([SUBJECT], 1, [
      edit(0),
      step(0, "loseAnswer"),
      clock(0, -1440),
      edit(0),
      sync(0),
      sync(1),
    ]),
  ),
  define(
    "clock 5: offline edit, then the clock is put FORWARD a day, while a newer edit came from elsewhere",
    script([SUBJECT], 1, [edit(0), edit(1), sync(1), clock(0, 1440), sync(0)]),
  ),
  define(
    "clock 6: offline edit, then the clock is put BACK a day, while a newer edit came from elsewhere",
    script([SUBJECT], 1, [edit(0), edit(1), sync(1), clock(0, -1440), sync(0)]),
    { accepts: ["clock"] },
  ),
  define(
    "slow request: a second edit of the same field while the first is on its way",
    script([SUBJECT], 1, [edit(0), slow(0, 0, 5, title, "ok"), sync(0)]),
  ),
  define(
    "slow request: it wins over a later title, and the event is deleted meanwhile (seed 186697644)",
    script([EVENT], 1, [
      type(1, "A"),
      type(0, "B"),
      sync(0),
      { ...removeDuring(1), minutes: 5 },
    ]),
    { accepts: ["delay"], check: offersNothing(0) },
  ),
  define(
    // Found by "Repeating personal events", seed 752732. In this order the device
    // reads the second answer, and its page has no room for the result. The real
    // server leaves such a change, so this is for the model only.
    "slow request: it arrives twice and wins, and its answer does not say so",
    script(
      [EVENT],
      1,
      [type(0, "A"), add(1), sync(1), slow(0, 1, 5, title, "twice"), sync(1)],
      {
        page: 1,
        isSpread: true,
      },
    ),
    {
      accepts: ["delay"],
      check: holds("personalEvent", { title: "A" }, {}),
      order: 1,
    },
  ),
  define(
    "slow request, and its answer is lost",
    script([SUBJECT], 1, [
      edit(0),
      slow(0, 0, 5, title, "loseAnswer"),
      sync(0),
    ]),
  ),
  define(
    "slow request here, a later edit elsewhere arrives first",
    script([SUBJECT], 1, [
      edit(0),
      slow(1, 1, 0, title, "ok"),
      step(1),
      slow(0, 2, 5, 1, "ok"),
      sync(0),
    ]),
    { accepts: ["delay"] },
  ),
  define(
    "copy made between creating an item and editing it, nothing sent yet",
    script([EVENT], 0, [
      add(0),
      backUp,
      wait(1),
      edit(0),
      sync(0),
      copy,
      sync(2),
    ]),
  ),
  define(
    "a01 clone 1: copy with an unsent edit, the original types a newer value and sends, then the copy sends",
    script([SUBJECT], 1, [edit(0), clone(0), edit(0), sync(0), sync(2)]),
  ),
  define(
    "a01 clone 2: copy with an unsent new event, the original deletes it, then the copy sends",
    script([EVENT], 0, [
      add(0),
      clone(0),
      remove(0),
      sync(0),
      sync(2),
      sync(0),
    ]),
  ),
  define(
    "a01 clone 3: ticked and unticked offline while the other phone ticked",
    script([HIDDEN], 1, [edit(0), edit(0), edit(1), sync(1), sync(0)]),
  ),
  define(
    "a01 C02-2: restored phone holds an unsent description, the laptop changed only the colour",
    script([EVENT], 1, [
      edit(0, note),
      edit(0, note),
      backUp,
      edit(1, 1),
      sync(1),
      replace,
      sync(2),
    ]),
  ),
  define(
    "a01 C02-4: keep, an emoji on a new subject, sign in, merge brings a colour, killed, colour changed on the laptop",
    script([SUBJECT], 0, [
      signOut(0),
      add(1),
      edit(1, 1),
      edit(1, 1),
      sync(1),
      add(0),
      edit(0, 2),
      signIn(0),
      step(0),
      edit(1, 1),
      edit(1, 1),
      sync(1),
      sync(0),
    ]),
  ),
  define(
    "a refused text, then a good one",
    script([EVENT], 1, [
      tooLong(0),
      sync(0),
      edit(1),
      sync(1),
      sync(0),
      edit(0),
      sync(0),
    ]),
  ),
]

// --- The deletions of the research (X06, part C) ------------------------------

const DELETIONS: readonly Case[] = [
  define(
    "text typed before the delete, sent after it",
    script([EVENT], 1, [edit(1), wait(1), remove(0), sync(0), sync(1)]),
  ),
  define(
    "text typed after the delete, on a phone that had not seen it",
    script([EVENT], 1, [remove(0), wait(1), edit(1), sync(0), sync(1)]),
  ),
  define(
    "as above, but the edit arrives first",
    script([EVENT], 1, [remove(0), wait(1), edit(1), sync(1), sync(0)]),
  ),
  define(
    "text typed first, arrives first; the delete was typed later without seeing it",
    script([EVENT], 1, [edit(1), wait(1), remove(0), sync(1), sync(0)]),
  ),
  define(
    "a tick after the delete",
    script([TASK], 1, [remove(0), wait(1), edit(1, 1), sync(0), sync(1)]),
  ),
  define(
    "a move after the delete",
    script([TASK], 3, [remove(0), wait(1), move(1, 0, 2), sync(0), sync(1)]),
  ),
  define(
    "a colour after the delete",
    script([EVENT], 1, [remove(0), wait(1), edit(1, 1), sync(0), sync(1)]),
  ),
  define(
    "a tick AND a text after the delete, sent in two requests",
    script([TASK], 1, [
      remove(0),
      sync(0),
      wait(1),
      edit(1, 1),
      step(1),
      edit(1),
      sync(1),
    ]),
  ),
  define(
    "an event with tasks is deleted, its title is edited later elsewhere",
    script([EVENT, TASK], 2, [remove(0), wait(1), edit(1), sync(0), sync(1)]),
  ),
  define(
    "an event with tasks is deleted, the TEXT of a task is edited later elsewhere",
    script([EVENT, TASK], 2, [
      remove(0),
      wait(1),
      edit(1, 0, 1),
      sync(0),
      sync(1),
    ]),
  ),
  define(
    "an event is deleted, a NEW task is added to it later elsewhere",
    script([EVENT, TASK], 1, [remove(0), wait(1), add(1, 1), sync(0), sync(1)]),
  ),
  define(
    "one task was deleted earlier, then its event; the event comes back",
    script([EVENT, TASK], 4, [
      remove(0, 1),
      sync(0),
      wait(1),
      remove(0),
      sync(0),
      wait(1),
      edit(1),
      sync(1),
    ]),
  ),
  define(
    "undo of an event with its tasks",
    script([EVENT, TASK], 2, [remove(0), sync(0), sync(1), undo(0), sync(0)]),
  ),
  define(
    "undo before the delete was sent",
    script([EVENT, TASK], 2, [remove(0), undo(0), sync(0)]),
  ),
  define(
    "undo here, while another phone edited it",
    script([EVENT, TASK], 2, [
      remove(0),
      wait(1),
      edit(1),
      sync(1),
      undo(0),
      sync(0),
    ]),
  ),
  define(
    "both phones delete, one undoes",
    script([EVENT], 1, [
      remove(1),
      wait(1),
      remove(0),
      undo(0),
      sync(0),
      sync(1),
    ]),
  ),
  define(
    "content erased after 30 days, then a late text",
    script([EVENT], 1, [
      remove(0),
      sync(0),
      wait(400),
      forget,
      edit(1),
      sync(1),
    ]),
  ),
  define(
    "content erased, then a late edit of ALL fields",
    script([EVENT], 1, [
      remove(0),
      sync(0),
      forget,
      edit(1),
      edit(1, 1),
      edit(1, 2),
      sync(1),
    ]),
  ),
  define(
    "a laptop with a clock 3 days ahead edited before the delete",
    script([EVENT], 1, [
      clock(1, 4320),
      edit(1),
      wait(1),
      remove(0),
      sync(0),
      sync(1),
    ]),
  ),
  define(
    "a text after the delete, phone then rebooted",
    script([EVENT], 1, [
      remove(0),
      wait(1),
      edit(1),
      restart(1),
      wait(24),
      sync(0),
      sync(1),
    ]),
  ),
]

// --- The rare paths of the first prototype (X01) -------------------------------
//
// Two are not here: two requests that end in another order need a real server
// (T54), and the start and the end of an event are one field now.

const RARE_PATHS: readonly Case[] = [
  define(
    "a cleared note stays cleared after signing out with the data and back",
    script([SUBJECT], 1, [
      type(0, "a note", note),
      sync(0),
      sync(1),
      signOut(1),
      clear(0, note),
      sync(0),
      signIn(1),
    ]),
    { check: holds("subject", { note: null }) },
  ),
  define(
    "a lost answer, signed out with the data, a newer edit elsewhere, back",
    script([SUBJECT], 1, [
      edit(1),
      step(1, "loseAnswer"),
      signOut(1),
      sync(0),
      type(0, "newer"),
      sync(0),
      signIn(1),
    ]),
    { check: ends("subject", "newer") },
  ),
  define(
    "accepted, then a restore of the server before the next download",
    script(
      [SUBJECT],
      1,
      [
        signIn(0),
        sync(0),
        backUpServer,
        type(0, "mine"),
        step(0),
        restoreServer,
      ],
      { signedIn: false },
    ),
    { check: ends("subject", "mine") },
  ),
  define(
    "the same request twice at the same moment",
    script([SUBJECT], 1, [type(1, "mine"), step(1, "twice")]),
    { check: ends("subject", "mine") },
  ),
  define(
    "a task moved on one device, another one moved on the other",
    script([TASK], 5, [move(0, 0, 2), move(1, 4, 1), sync(0), sync(1)]),
  ),
  define(
    // Seed 15226821. Nobody else has the task, and the account never had it.
    "a task deleted while signed out, before it was ever sent",
    script([TASK], 0, [add(0), signOut(0), remove(0)]),
    { check: holds("task") },
  ),
  define(
    // Seed 15207818. The same, once a restore took it from the account.
    "a task deleted while signed out, after a restore that took it",
    script([TASK], 0, [
      backUpServer,
      add(0),
      sync(0),
      signOut(0),
      restoreServer,
      remove(0),
    ]),
    { check: holds("task") },
  ),
  define(
    "a task deleted while signed out comes back",
    script([TASK], 1, [signOut(1), remove(1), signIn(1)]),
    { accepts: ["signedOut"] },
  ),
  define(
    "an edit is accepted, its answer lost, another device edits the same field",
    script([SUBJECT], 1, [
      edit(1),
      { a: "sync", d: 1, fates: ["loseAnswer", "loseRequest", "loseRequest"] },
      sync(0),
      type(0, "newer"),
      sync(0),
    ]),
    { check: ends("subject", "newer") },
  ),
  define(
    "an event deleted while another device adds a task to it",
    script([EVENT, TASK], 2, [add(1, 1), remove(0), sync(0), sync(1)]),
    {
      check: all(
        holds("personalEvent"),
        holds("task"),
        offers(1, "personalEvent", 2),
      ),
    },
  ),
  define(
    "an update brings a field that the version before skipped",
    script(
      [SUBJECT],
      1,
      [type(0, "an emoji", emoji), sync(0), sync(1), upgrade(1)],
      {
        oldApp: true,
      },
    ),
    { check: holds("subject", { emoji: "an emoji" }) },
  ),
]

// --- The ticket, and the reviews of the contract --------------------------------

/** Device 1 typed the title, device 0 deletes the event without seeing it. */
const EVENT_LOST = [type(1, "unseen"), sync(1), remove(0), sync(0), sync(1)]
/** An event with two tasks that device 0 knows and one that it never saw. */
const THREE_TASKS = [
  add(0, 1),
  sync(0),
  sync(1),
  add(1, 1),
  sync(1),
  remove(0),
  sync(0),
]
const RESTORED_TWICE = all(
  holds("personalEvent", { title: "after" }),
  (end) =>
    demand(
      ofKind(end.accounts[0] ?? [], "task").length === 3,
      "three tasks",
      end.accounts,
    ),
  offersNothing(0),
  // The title of device 1 came after the other one, and lost.
  offers(1, "personalEvent", 0, "personalEvent title"),
)

/**
 * Device 0 adds the calendar that the account got from another device, and reads
 * that one before its own is sent: a page ends after its first change.
 */
export const BOTH_COPIES: readonly Action[] = [add(0, 1), add(0), step(0)]

const RULES: readonly Case[] = [
  define(
    "ticket: an edit made during a download in several pages, with the clock moved back",
    script(
      [EVENT],
      1,
      [
        add(1),
        add(1),
        add(1),
        add(1),
        type(1, "elsewhere"),
        sync(1),
        clock(0, -DAY),
        step(0),
        type(0, "mine"),
        sync(0),
      ],
      { page: 2 },
    ),
    {
      check: (end) =>
        demand(
          (end.accounts[0] ?? []).some(({ fields }) => fields.title === "mine"),
          "the edit made meanwhile",
          end.accounts,
        ),
    },
  ),
  define(
    "ticket: one deleted event restored on two devices is one event",
    script([EVENT], 1, [
      ...EVENT_LOST,
      bringBack(0),
      bringBack(1),
      sync(0),
      sync(1),
    ]),
    { check: all(ends("personalEvent", "unseen"), offersNothing(0, 1)) },
  ),

  define(
    "review 1: accepted at the end of a page, not downloaded yet, then a restore to before it",
    script(
      [EVENT, TASK],
      1,
      [
        add(0, 1),
        add(0, 1),
        add(0, 1),
        sync(0),
        sync(1),
        backUpServer,
        type(0, "mine"),
        step(0),
        remove(1),
        step(1),
        step(1),
        restoreServer,
      ],
      { page: 1 },
    ),
    { accepts: ["restoredItem"] },
  ),
  define(
    "review 2: an answer that comes after the session changed",
    script(
      [SUBJECT],
      1,
      [
        type(0, "mine"),
        signOut(0),
        type(1, "elsewhere"),
        sync(1),
        signIn(0, 1),
        sync(0),
        signOut(0),
        signIn(0),
      ],
      { accounts: 2 },
    ),
  ),
  define(
    "review 3: an old refusal arrives after the student corrected the text",
    script([EVENT], 1, [
      tooLong(0),
      {
        a: "sync",
        d: 0,
        fates: [],
        busy: { before: 0, kind: 0, n: 0, field: title, value: "corrected" },
      },
    ]),
    { check: ends("personalEvent", "corrected") },
  ),
  define(
    "random: the student types elsewhere, after a tab read a refused text for the last time",
    script([EVENT], 1, [
      tooLong(1),
      {
        a: "tabs",
        d: 1,
        fates: ["loseRequest", "loseRequest"],
        busy: { before: 2, kind: 0, n: 0, field: 3, value: "typed elsewhere" },
      },
    ]),
    {
      accepts: ["refused"],
      check: ends("personalEvent", "typed elsewhere", "description"),
    },
  ),
  define(
    "review 4: a device of the first epoch meets a server restored twice, to before it",
    script([SUBJECT], 1, [
      backUpServer,
      type(1, "first"),
      sync(1),
      restoreServer,
      type(0, "#222222", color),
      sync(0),
      restoreServer,
      sync(1),
      sync(0),
    ]),
  ),

  define(
    "contract 2: a creation, its answer lost, the clock set back, the title edited",
    script([SUBJECT], 0, [
      add(0),
      step(0, "loseAnswer"),
      clock(0, -DAY),
      type(0, "edited"),
      sync(0),
      sync(1),
    ]),
    { check: ends("subject", "edited") },
  ),
  define(
    "contract 2: again with a subject that the account already has",
    script([SUBJECT], 0, [
      add(1),
      type(1, "elsewhere"),
      sync(1),
      wait(1),
      add(0),
      step(0, "loseAnswer"),
      clock(0, -DAY),
      type(0, "edited"),
      sync(0),
      sync(1),
    ]),
    { check: ends("subject", "edited") },
  ),
  define(
    "contract 3: a copied phone sends an edit already replaced, while a newer text exists elsewhere",
    script([SUBJECT], 1, [
      edit(0),
      clone(0),
      edit(0),
      sync(0),
      sync(1),
      type(1, "newer"),
      sync(1),
      sync(2),
    ]),
    { check: ends("subject", "newer") },
  ),
  define(
    "contract 3: the copied phone had replaced that edit too, before the newer text",
    script([SUBJECT], 1, [
      edit(0),
      clone(0),
      edit(2),
      edit(0),
      sync(0),
      sync(1),
      type(1, "newer"),
      sync(1),
      sync(2),
    ]),
    { check: ends("subject", "newer") },
  ),
  define(
    "contract 4: a task accepted and its answer lost, the event edited elsewhere, then deleted here",
    script([EVENT, TASK], 2, [
      { ...type(0, "mine"), kind: 1 },
      step(0, "loseAnswer"),
      type(1, "elsewhere"),
      sync(1),
      remove(0),
      sync(0),
      sync(1),
    ]),
    {
      check: all(
        holds("personalEvent"),
        offers(0, "personalEvent", 1, "mine", "elsewhere"),
        offers(1, "personalEvent", 1, "mine", "elsewhere"),
      ),
    },
  ),
  define(
    "contract 5: two devices restore an event with two known tasks and one unseen, one edits it",
    script([EVENT, TASK], 2, [
      ...THREE_TASKS,
      sync(1),
      bringBack(0),
      type(0, "after"),
      sync(0),
      bringBack(1),
      sync(1),
      sync(0),
    ]),
    { check: RESTORED_TWICE },
  ),
  define(
    "contract 6: a third device holds a task that it never sent",
    script(
      [EVENT, TASK],
      2,
      [
        add(2, 1),
        ...THREE_TASKS,
        sync(1),
        bringBack(0),
        type(0, "after"),
        sync(0),
        sync(2),
      ],
      { devices: 3 },
    ),
    {
      check: all(
        holds("personalEvent", { title: "after" }),
        offersNothing(0),
        offers(2, "personalEvent", 4),
      ),
    },
  ),
  define(
    "contract 6: the third device restores its task",
    script(
      [EVENT, TASK],
      2,
      [
        add(2, 1),
        ...THREE_TASKS,
        sync(1),
        bringBack(0),
        type(0, "after"),
        sync(0),
        sync(2),
        bringBack(2),
        sync(2),
      ],
      { devices: 3 },
    ),
    {
      check: all(
        holds("personalEvent", { title: "after" }),
        offersNothing(0, 2),
      ),
    },
  ),
  define(
    "contract 7: a task offered alone, then its event deleted elsewhere, then restored",
    script([EVENT, TASK], 2, [
      { ...type(1, "unseen"), kind: 1 },
      sync(1),
      remove(0, 1),
      sync(0),
      sync(1),
      remove(1),
      sync(1),
      sync(0),
      bringBack(0),
      sync(0),
      sync(1),
    ]),
    {
      check: all(
        (end) =>
          demand(
            ofKind(end.accounts[0] ?? [], "personalEvent").length === 1,
            "one event",
            end.accounts,
          ),
        holds("task", { text: "unseen" }),
      ),
    },
  ),
  define(
    "contract 7: the same, restored on the device that deleted the event",
    script([EVENT, TASK], 2, [
      { ...type(1, "unseen"), kind: 1 },
      sync(1),
      remove(0, 1),
      sync(0),
      sync(1),
      remove(1),
      bringBack(1),
      sync(1),
      sync(0),
    ]),
    {
      check: all(
        (end) =>
          demand(
            ofKind(end.accounts[0] ?? [], "personalEvent").length === 1,
            "one event",
            end.accounts,
          ),
        holds("task", { text: "unseen" }),
      ),
    },
  ),
  define(
    "contract 7: the line of the task was closed, and nothing is left of its event: the task comes back alone",
    script([EVENT, TASK], 2, [
      { ...type(1, "unseen"), kind: 1 },
      sync(1),
      remove(0, 1),
      sync(0),
      sync(1),
      { a: "closeOffer", d: 1, n: 0 },
      remove(1),
      sync(1),
      { a: "restoreOffer", d: 1, n: 0, closed: true },
      sync(1),
    ]),
    { check: all(offersNothing(1), holds("task", { text: "unseen" })) },
  ),
  define(
    "contract 7: the closed line of a task comes back with the event, when that one is offered",
    script([EVENT, TASK], 2, [
      { ...type(1, "unseen"), kind: 1 },
      sync(1),
      remove(0, 1),
      sync(0),
      sync(1),
      { a: "closeOffer", d: 1, n: 0 },
      type(1, "event text"),
      sync(1),
      remove(0),
      sync(0),
      sync(1),
      { a: "restoreOffer", d: 1, n: 1, closed: true },
      sync(1),
    ]),
    {
      check: all(
        ends("personalEvent", "event text"),
        holds("task", { text: "unseen" }),
        offersNothing(1),
      ),
    },
  ),
  define(
    "contract 9: several pages behind, a creation and its own edits wait, each answer lost once",
    script(
      [EVENT],
      0,
      [
        add(0),
        type(0, "mine"),
        type(0, "#123456", color),
        type(0, "a description", note),
        add(1),
        add(1),
        add(1),
        add(1),
        sync(1),
        {
          a: "sync",
          d: 0,
          fates: [
            "loseAnswer",
            "ok",
            "loseAnswer",
            "ok",
            "loseAnswer",
            "ok",
            "loseAnswer",
          ],
        },
      ],
      { page: 1 },
    ),
    {
      check: (end) =>
        demand(
          (end.accounts[0] ?? []).some(
            ({ fields }) =>
              fields.title === "mine" &&
              fields.color === "#123456" &&
              fields.description === "a description",
          ),
          "every edit",
          end.accounts,
        ),
    },
  ),
  define(
    "merge: a calendar that was already there, its answer lost, then renamed",
    script([CALENDAR], 0, [
      add(1),
      sync(1),
      add(0),
      step(0, "loseAnswer"),
      clock(0, -DAY),
      type(0, "my name"),
      sync(0),
      sync(1),
    ]),
    { check: ends("calendar", "my name", "name") },
  ),
  define(
    "merge: an edit sent again names the creation, whose value had filled the field",
    script([CALENDAR], 0, [
      add(1),
      sync(1),
      // The second one of the same address has a color.
      add(0, 0, 2),
      typeDuringAnswer(0, "#222222", calendarColor),
      clock(0, DAY),
      sync(0),
      sync(1),
    ]),
    { check: ends("calendar", "#222222", "color") },
  ),
]

// --- One script for each planted bug that no other script finds ---------------

const GUARDS: readonly Case[] = [
  define(
    "guard zero: two repairs of one field, the first to come decides",
    script([SUBJECT], 0, [
      add(0),
      type(0, "first"),
      sync(0),
      sync(1),
      type(0, "second"),
      sync(0),
      restoreServer,
      sync(1),
      sync(0),
      sync(1),
    ]),
    { accepts: ["restore"], check: ends("subject", "first") },
  ),
  define(
    // The real server leaves the change that has no room, so this is for the model only.
    "guard noAccepted: accepted above the position, edited again, then the clock goes ahead",
    script(
      [SUBJECT],
      3,
      [
        edit(1, title, 0, 1),
        edit(1, title, 0, 2),
        sync(1),
        type(0, "first"),
        step(0),
        type(0, "second"),
        clock(0, DAY),
        forget,
        sync(0),
      ],
      { page: 2, isSpread: true },
    ),
    { check: hasTitle("subject", "second") },
  ),
  define(
    "guard noRaise: edited again while the answer comes, then the clock goes ahead",
    script([SUBJECT], 1, [
      type(0, "first"),
      typeDuringAnswer(0, "second"),
      clock(0, DAY),
      forget,
      sync(0),
    ]),
    { check: ends("subject", "second") },
  ),
  define(
    // The real server leaves the change that has no room, so this is for the model only.
    "guard acceptedAbove: accepted above the position, then a restore to that position",
    script(
      [SUBJECT],
      3,
      [
        edit(1, title, 0, 1),
        edit(1, title, 0, 2),
        sync(1),
        backUpServer,
        type(0, "mine"),
        step(0),
        restoreServer,
        sync(0),
      ],
      { page: 2, isSpread: true },
    ),
    { check: hasTitle("subject", "mine") },
  ),
  define(
    "guard sameRequest: a creation, its answer lost, edited, then the clock goes ahead",
    script([SUBJECT], 0, [
      add(0),
      step(0, "loseAnswer"),
      type(0, "edited"),
      clock(0, DAY),
      sync(0),
    ]),
    { check: ends("subject", "edited") },
  ),
  define(
    "guard tasksOfDeleted: the first page brings a task of an event just deleted here",
    script(
      [EVENT, TASK],
      2,
      [edit(1, title, 1), add(1), add(1), add(1), sync(1), remove(0), sync(0)],
      { page: 2 },
    ),
  ),
  define(
    "guard firstTime: an unsent edit is typed again after an edit elsewhere",
    script([SUBJECT], 1, [
      type(0, "early"),
      wait(1),
      type(1, "elsewhere"),
      wait(1),
      type(0, "last"),
      sync(1),
      sync(0),
      sync(1),
    ]),
    { check: ends("subject", "last") },
  ),
  define(
    "guard alsoServer: a copied phone sends an edit typed with a clock ahead, replaced since",
    script([SUBJECT], 1, [
      clock(0, DAY),
      type(0, "early"),
      backUp,
      clock(0, 0),
      type(0, "last"),
      sync(0),
      copy,
      clock(2, 0),
      sync(2),
      sync(0),
    ]),
    { check: ends("subject", "last") },
  ),
  define(
    "guard alsoDelete: a text is sent, its answer lost, then its item is deleted here",
    script([EVENT], 1, [
      type(0, "mine"),
      step(0, "loseAnswer"),
      remove(0),
      sync(0),
      sync(1),
    ]),
    { check: all(offersNothing(0, 1), holds("personalEvent")) },
  ),
  define(
    "guard marker: an item deleted before it was sent, its copy comes after 180 days",
    script([EVENT], 0, [
      add(0),
      backUp,
      remove(0),
      sync(0),
      forget,
      copy,
      sync(2),
    ]),
    { check: holds("personalEvent") },
  ),
  define(
    "guard undelete: the first page brings an item that was just deleted here",
    script(
      [EVENT],
      1,
      [edit(1), add(1), add(1), add(1), sync(1), remove(0), sync(0)],
      { page: 2 },
    ),
  ),
  define(
    "guard deletes: a device that learns a deletion does not send it",
    script([EVENT], 1, [remove(0), sync(0), sync(1)]),
    {
      check: neverSends(1, "deletion", (change) => change.delete === true),
    },
  ),
  define(
    "guard createId: a creation waits during a comparison",
    script([EVENT], 0, [signOut(0), add(0), signIn(0), sync(0)]),
    {
      check: (end) => {
        const sent = sentBy(end, 0).filter(({ set }) => set !== undefined)
        demand(sent.length === 1, "one creation", sent)
      },
    },
  ),
  define(
    "guard creation: it sends the fields it names, not one that came meanwhile",
    script([SUBJECT], 0, [
      signOut(0),
      add(0),
      add(1),
      type(1, "#222222", color),
      sync(1),
      signIn(0),
      sync(0),
    ]),
    {
      check: neverSends(
        0,
        "color",
        ({ set }) => set !== undefined && "color" in set,
      ),
    },
  ),
  define(
    "guard noFull: an app that learnt a field downloads everything again",
    script([EVENT], 1, [
      downgrade(0),
      sync(0),
      edit(1, note),
      sync(1),
      sync(0),
      upgrade(0),
      sync(0),
    ]),
    {
      check: ({ requests }) => {
        const positions = requests
          .filter(({ device }) => device === 0)
          .map(({ request }) => request.position)
        const again = positions.filter(
          (position, index) =>
            position === 0 && Math.max(0, ...positions.slice(0, index)) > 0,
        )
        demand(again.length === 1, "a second download", positions)
      },
    },
  ),
]

// --- What 14,000 random scripts found that no other script does ---------------

const FROM_RANDOM: readonly Case[] = [
  define(
    "random: an event is refused, its tasks reach the account without it",
    script([EVENT, TASK], 2, [tooLong(0), signIn(0), sync(0)], {
      signedIn: false,
    }),
    {
      accepts: ["refused"],
      check: ({ accounts: [account = []] }) => {
        const kinds = account.map(({ kind }) => kind)
        demand(
          kinds.includes("task") && !kinds.includes("personalEvent"),
          "a task and no event",
          kinds,
        )
      },
    },
  ),
  define(
    "random: an edit is sent, forgotten by a restore, and sent again with another clock",
    script([SUBJECT], 1, [
      backUpServer,
      type(1, "early"),
      step(1, "loseAnswer"),
      restoreServer,
      clock(1, -DAY),
      type(0, "late"),
      sync(0),
      sync(1),
      sync(0),
    ]),
    { accepts: ["clock"], check: ends("subject", "early") },
  ),
  define(
    // Seed 543001677 of the series. The second account has nothing to give back.
    "random: a clock changes before an edit goes again after a restore, with two accounts",
    script(
      [EVENT],
      1,
      [
        edit(0, color),
        { a: "kill", d: 0, after: 7 },
        sync(0),
        edit(1, color),
        clock(0, -300),
        restoreServer,
        sync(1),
        sync(0),
      ],
      { accounts: 2 },
    ),
    { accepts: ["clock"] },
  ),
  define(
    "random: a value given back after a restore meets an older edit made signed out",
    script([SUBJECT], 1, [
      backUpServer,
      signOut(1),
      type(1, "older"),
      type(0, "newer"),
      sync(0),
      restoreServer,
      signIn(1),
      sync(1),
      sync(0),
    ]),
    { accepts: ["restore"], check: ends("subject", "older") },
  ),
  define(
    "random: a calendar with a color is deleted, then its address is added again",
    script([CALENDAR], 1, [
      type(0, "#222222", calendarColor),
      sync(0),
      remove(0),
      sync(0),
      sync(1),
      add(1),
      sync(1),
    ]),
    { check: holds("calendar", { visible: true }) },
  ),
  define(
    "random: an event with a task is deleted before the first sync, then all is removed",
    script(
      [EVENT, TASK],
      2,
      [signIn(0), remove(0), sync(0), { a: "signOut", d: 0, mode: "remove" }],
      { signedIn: false },
    ),
    { check: all(holds("personalEvent"), holds("task")) },
  ),
  define(
    "random: a time is offered back, then the device takes the data of another account",
    script(
      [EVENT],
      1,
      [
        remove(0),
        sync(0),
        edit(1, 2),
        step(1),
        { a: "signOut", d: 1, mode: "ended" },
        signIn(1, 1, "doNotAdd"),
      ],
      { accounts: 2 },
    ),
    { accepts: ["joined"], check: holds("personalEvent") },
  ),
  define(
    "random: a merged calendar gets a color, then the one that stayed is deleted",
    script([CALENDAR], 0, [
      // The first two of the same address, and the second has a color.
      add(1),
      sync(1),
      add(0, 0, 2),
      type(0, "#222222", calendarColor),
      sync(0),
      sync(1),
      remove(1),
      sync(1),
      sync(0),
      add(1),
      type(1, "#333333", calendarColor),
      sync(1),
    ]),
    { check: ends("calendar", "#333333", "color") },
  ),
  define(
    "random: a device that kept its data comes back to its account, which has a calendar of the same address",
    script([CALENDAR], 1, [
      signOut(1),
      type(0, "from the laptop"),
      sync(0),
      signIn(1, 0, "doNotAdd"),
      sync(1),
    ]),
    { check: ends("calendar", "from the laptop", "name") },
  ),
  define(
    "random: a color is changed, then changed back, then the clock is changed",
    script([SUBJECT], 1, [
      type(1, "#111111", color),
      type(0, "#222222", color),
      type(0, "#333333", color),
      clock(0, DAY),
      sync(1),
      sync(0),
      sync(1),
    ]),
    { accepts: ["clock"], check: ends("subject", "#111111", "color") },
  ),
  define(
    "random: a refused text covers one that a restore took from the account",
    script([EVENT], 1, [
      { a: "signOut", d: 1, mode: "remove" },
      backUpServer,
      type(0, "accepted"),
      sync(0),
      restoreServer,
      type(0, "not sent"),
      tooLong(0),
      sync(0),
    ]),
    { accepts: ["refused"] },
  ),
  define(
    "random: a yes typed over a creation, whose device then changed its clock",
    script([SUBJECT], 0, [
      add(1),
      clock(1, -DAY),
      type(1, "mine"),
      add(0),
      type(0, "later"),
      sync(0),
      sync(1),
      sync(0),
    ]),
    { accepts: ["clock"], check: ends("subject", "mine") },
  ),
  define(
    "random: a task and then its event are deleted, while its text changes elsewhere",
    script([EVENT, TASK], 2, [
      remove(1, 1),
      type(0, "unseen text", title, 1),
      remove(1),
      sync(0),
      sync(1),
      sync(0),
    ]),
    { check: all(canRead(0, "unseen text"), canRead(1, "unseen text")) },
  ),
  define(
    "random: an item is deleted before its repair brought the newer text",
    script([TASK], 1, [
      backUpServer,
      // Accepted after the backup: the comparison repairs what differs.
      edit(1, 1),
      sync(1),
      restoreServer,
      type(0, "unseen text"),
      sync(0),
      { a: "signOut", d: 1, mode: "ended" },
      signIn(1, 0, "doNotAdd"),
      remove(1),
      sync(1),
      sync(0),
    ]),
    { check: all(canRead(0, "unseen text"), canRead(1, "unseen text")) },
  ),
  define(
    // Seed 17107999. The account has the event of device 0, so only the title that
    // is too long is refused. The copy sends the same change with the good title,
    // and gets that first result again (`design.md`).
    "random: a copy sends a creation again, and hears that the title of its first device is too long",
    script(
      [EVENT],
      1,
      [
        signIn(0),
        sync(0),
        signIn(1),
        restoreServer,
        signIn(1),
        clone(1),
        tooLong(1),
        signIn(0),
        sync(0),
        sync(1),
        sync(2),
      ],
      { signedIn: false },
    ),
    {
      accepts: ["refused"],
      check: ends("personalEvent", "personalEvent title 1"),
    },
  ),
  define(
    "random: a copy sends a creation that its first device made too long since",
    script([EVENT], 0, [
      add(0),
      clone(0),
      tooLong(0),
      type(0, "#333333", color),
      sync(0),
      sync(2),
      sync(0),
    ]),
    { accepts: ["refused"] },
  ),
  define(
    "random: a restore takes a text that only a signed-out device still shows",
    script([SUBJECT], 1, [
      backUpServer,
      type(0, "shown there"),
      sync(0),
      { a: "signOut", d: 1, mode: "ended" },
      restoreServer,
      { a: "signOut", d: 0, mode: "ended" },
      signIn(1),
    ]),
    { accepts: ["notSentYet"] },
  ),
  define(
    "random: a calendar added after the backup is deleted, and another has its address",
    script(
      [CALENDAR],
      0,
      [
        add(0),
        add(2),
        backUpServer,
        sync(0),
        sync(1),
        remove(0),
        type(1, "my name"),
        restoreServer,
        sync(2),
        sync(0),
        sync(1),
      ],
      { devices: 3 },
    ),
    { check: holds("calendar", { visible: true }) },
  ),
  define(
    "random: an event is restored before the page that brings its task",
    script(
      [EVENT, TASK],
      2,
      [
        type(1, "unseen title"),
        sync(1),
        remove(0),
        step(0),
        step(0),
        bringBack(0),
        sync(0),
        sync(1),
      ],
      { page: 1 },
    ),
    { check: ends("personalEvent", "unseen title") },
  ),
  define(
    "random: the tables are emptied with an edit in the queue, and it is never sent",
    script([SUBJECT], 1, [
      type(1, "typed first"),
      type(0, "typed later"),
      wipe,
      sync(0),
      sync(1),
    ]),
    { accepts: ["lostDevice"], check: ends("subject", "typed first") },
  ),
  define(
    "random: a calendar is merged by a page that does not hold the one that stays",
    script(
      [CALENDAR, EVENT],
      0,
      [
        add(0),
        add(0, 1),
        add(0, 1, 1),
        add(0, 1, 2),
        sync(0),
        // Its color fills the one that stays, which then comes last.
        add(1, 0, 2),
        typeDuringAnswer(1, "my name"),
        sync(1),
        sync(0),
      ],
      { page: 2, isSpread: true },
    ),
    { check: ends("calendar", "my name", "name") },
  ),
  define(
    "copies: the older of two copies of a calendar is removed, and the new one stays",
    script(
      [CALENDAR, EVENT],
      0,
      [
        add(1),
        sync(1),
        ...BOTH_COPIES,
        step(0),
        remove(0, 0, 1),
        sync(0),
        sync(1),
      ],
      { page: 1 },
    ),
    { accepts: ["duplicate"], check: holds("calendar", {}) },
  ),
  define(
    "copies: the older of two copies is removed after the account merged the two",
    script(
      [CALENDAR, EVENT],
      0,
      [
        add(1),
        sync(1),
        ...BOTH_COPIES,
        step(0, "loseAnswer"),
        remove(0, 0, 1),
        sync(0),
        sync(1),
      ],
      { page: 2 },
    ),
    { check: holds("calendar") },
  ),
  define(
    "copies: the older of two copies is removed during the request that merges the two",
    script(
      [CALENDAR, EVENT],
      0,
      [
        add(1),
        sync(1),
        ...BOTH_COPIES,
        removeDuring(0, 0, 1),
        sync(0),
        sync(1),
      ],
      { page: 2 },
    ),
    { check: holds("calendar") },
  ),
  define(
    "an event is deleted during a request, and its page brings it and its task",
    script([EVENT, TASK], 2, [
      type(1, "elsewhere"),
      type(1, "elsewhere", title, 1),
      sync(1),
      removeDuring(0),
      sync(0),
      sync(1),
    ]),
    { check: all(holds("personalEvent"), holds("task")) },
  ),
  define(
    // The real server leaves the change that has no room, so this is for the model only.
    "between pages: a page with results ends between a deleted event and its task, edited here",
    script(
      [EVENT, TASK, SUBJECT],
      3,
      [
        type(1, "sent, and the answer is lost", title, 2),
        step(1, "loseAnswer"),
        remove(2),
        type(0, "older", title, 1),
        add(0),
        sync(0),
        sync(2),
        type(1, "typed here", title, 1),
        sync(1),
      ],
      { page: 2, isSpread: true, devices: 3 },
    ),
    { check: offers(1, "personalEvent", 2, "older", "typed here") },
  ),
  define(
    "between pages: a page with results brings a merge, and not the calendar that stays",
    script(
      [CALENDAR, EVENT],
      0,
      [
        add(1),
        sync(1),
        add(0, 1),
        // Its color fills the one that stays, which then comes last.
        add(0, 0, 2),
        step(0),
        typeDuringAnswer(0, "my name"),
        sync(0),
        sync(1),
      ],
      { page: 1, isSpread: true },
    ),
    { check: ends("calendar", "my name", "name") },
  ),
  define(
    "random: a device restores its own text, and the later one stays on the others",
    script(
      [EVENT],
      1,
      [
        type(1, "typed first"),
        type(0, "typed later"),
        sync(0),
        remove(2),
        sync(2),
        sync(0),
        sync(1),
        bringBackText(1, "typed first"),
        sync(1),
        sync(0),
      ],
      { devices: 3 },
    ),
    {
      check: all(
        hasTitle("personalEvent", "typed first"),
        canRead(0, "typed later"),
        canRead(1, "typed later"),
      ),
    },
  ),
  define(
    "random: a device hides what a restore took by a new edit, then loses its data",
    script([SUBJECT], 1, [
      signOut(1),
      type(0, "taken by the restore"),
      sync(0),
      restoreServer,
      type(0, "never sent"),
      wipe,
      sync(0),
    ]),
    { accepts: ["lostDevice"] },
  ),
  define(
    "random: a restore takes an event, whose new title is refused, and its task goes on",
    script([EVENT, TASK], 0, [
      add(0),
      sync(0),
      restoreServer,
      tooLong(0),
      add(0, 1),
      sync(0),
      sync(1),
    ]),
    { accepts: ["refused"] },
  ),
  define(
    // Seed 8325140. Edge case 72: the note waits behind the event, on its device.
    "refused: a restore took an event whose title is refused now, with a note",
    script([EVENT], 0, [
      add(0),
      sync(0),
      sync(1),
      type(0, "my note", note),
      sync(0),
      tooLong(0),
      restoreServer,
      sync(0),
      sync(1),
    ]),
    { accepts: ["refused"] },
  ),
  define(
    // Seed 8306788. Deleted before the account started again, and never sent.
    "erased account: a calendar removed before it starts again, and added since",
    script(
      [CALENDAR],
      0,
      [
        add(0),
        signIn(0),
        sync(0),
        restoreServer,
        remove(0),
        add(0),
        signIn(0),
        sync(0),
      ],
      { signedIn: false },
    ),
  ),
  define(
    "random: an old backup with an edit to send arrives after a restore of the server",
    script([SUBJECT], 1, [
      type(0, "from the backup"),
      backUp,
      type(1, "typed later"),
      sync(1),
      sync(0),
      sync(1),
      restoreServer,
      copy,
      sync(0),
      sync(1),
      sync(2),
    ]),
    { accepts: ["restore"], check: ends("subject", "from the backup") },
  ),
  define(
    // Seed 8432866. The backup has the value that was put back, so no device sends
    // it, and the value in between returns (D02, 3).
    "restore: a value put back, and a device that signs in with the one in between",
    script([EVENT], 1, [
      type(0, "put back"),
      sync(0),
      sync(1),
      backUpServer,
      type(1, "in between"),
      sync(1),
      sync(0),
      signOut(0),
      type(1, "put back"),
      sync(1),
      restoreServer,
      signIn(0),
      sync(0),
      sync(1),
    ]),
    { accepts: ["restore"], check: ends("personalEvent", "in between") },
  ),
  define(
    // Seed 7663118 of the offers. Device 1 brings the event back, and only device 0
    // had the note, which it threw away with the event (D02, 9).
    "erased account: an event deleted before the account starts again, with a note",
    script(
      [EVENT],
      0,
      [
        add(0),
        signIn(0),
        sync(0),
        signIn(1),
        type(0, "only here", note),
        sync(0),
        restoreServer,
        remove(0),
        signIn(0),
        signIn(1),
      ],
      { signedIn: false },
    ),
    {
      accepts: ["restoredItem", "unheard"],
      check: holds("personalEvent", {}),
    },
  ),
  define(
    // Seed 8556597. The title that a joining brings only fills (D02, 5).
    "erased account: two devices bring two titles, and the first one deletes the event",
    script(
      [EVENT],
      0,
      [
        add(0),
        type(0, "first"),
        signIn(0),
        sync(0),
        signIn(1),
        restoreServer,
        type(0, "second"),
        signIn(1),
        signIn(0),
        sync(1),
        sync(0),
        remove(1),
      ],
      { signedIn: false },
    ),
    { accepts: ["overtaken"], check: holds("personalEvent") },
  ),
  define(
    // Seed 8897110. The "yes" that device 0 leaves behind is not the one that its
    // copy brings: device 0 typed it later, and never sent it (D04).
    "erased account: an exam typed again, and left behind by [Do not add]",
    script(
      [EVENT],
      0,
      [
        add(0),
        type(0, "yes", exam),
        signIn(0),
        sync(0),
        signIn(1),
        clone(0),
        type(1, "no", exam),
        clear(0, exam),
        restoreServer,
        type(0, "yes", exam),
        signIn(2),
        signIn(0, 0, "doNotAdd"),
        signIn(1),
        sync(1),
        sync(2),
      ],
      { signedIn: false },
    ),
    { accepts: ["joined"], check: holds("personalEvent", { exam: "no" }) },
  ),
  define(
    // Seed 9196082. The creation goes with its own time and with the last answer,
    // also after two edits. The clock of that phone was changed since (D02, 2).
    "random: an item is edited twice before it is sent, and the clock was changed",
    script([MARK], 0, [
      add(1),
      clock(1, -DAY),
      { a: "clear", d: 1, kind: 0, n: 0, field: 0 },
      type(1, "no", 0),
      add(0),
      sync(0),
      sync(1),
    ]),
    { accepts: ["clock"], check: ends("classMark", "no", "exam") },
  ),
  define(
    // Seed 9196082 again. The account had the creation, but not the device its
    // answer: after the restore it goes once more, with the last answer (D02, 2).
    "random: a creation whose answer was lost takes the next edit along, and the clock was changed",
    script([MARK], 1, [
      add(1, 0, 1),
      clock(1, -DAY),
      step(1, "loseAnswer"),
      sync(0),
      { a: "clear", d: 1, kind: 0, n: 1, field: 0 },
      { ...type(0, "no", 0), n: 1 },
      { a: "restoreServer", back: 1 },
      sync(0),
      sync(1),
    ]),
    { accepts: ["clock"] },
  ),
  define(
    // Until then the server knows the creation, and the edit has its own time. Once
    // the id is forgotten, the creation takes that edit along (D02, 2).
    "random: a creation whose answer was lost goes again after 180 days, and the clock was changed",
    script([EVENT], 0, [
      add(1),
      clock(1, -DAY),
      step(1, "loseAnswer"),
      sync(0),
      type(1, "earlier"),
      type(0, "later"),
      forget,
      sync(1),
      sync(0),
    ]),
    { accepts: ["clock"], check: ends("personalEvent", "earlier") },
  ),
  define(
    // Seed 12007088. The account knew "A" only because "B" had replaced it, and the
    // copy, whose clock was changed, sends "A" once that is forgotten (D02, 2).
    "random: a copy sends a value replaced before it was sent, after 180 days",
    script(
      [EVENT],
      1,
      [type(0, "A"), clone(0), type(0, "B"), sync(0), clock(1, -60), forget],
      {
        devices: 1,
      },
    ),
    { accepts: ["forgotten"], check: ends("personalEvent", "A") },
  ),
  define(
    "random: the same, with a request of 5 minutes in place of the clock",
    script(
      [EVENT],
      1,
      [
        type(0, "A"),
        clone(0),
        type(0, "B"),
        sync(0),
        forget,
        slow(1, 0, 5, note),
      ],
      { devices: 1 },
    ),
    { accepts: ["forgotten"], check: ends("personalEvent", "A") },
  ),
  define(
    // Seed 10020857. Device 0 has the "yes" of the first backup, not the one that
    // device 1 typed after "no". The newer backup has "no" (D02, 3).
    "random: yes, no and yes again, and two restores, the second from a newer backup",
    script([MARK], 1, [
      type(1, "no", 0),
      sync(1),
      { a: "backUpServer" },
      type(1, "yes", 0),
      { a: "restoreServer", back: 1 },
      sync(1),
      { a: "restoreServer", back: 0 },
    ]),
    { accepts: ["wrongOrder"], check: ends("classMark", "no", "exam") },
  ),
  define(
    // Seed 10193686. Cleared is a value (D02): the first of two devices that join
    // one after the other gives it, and the "yes" of the second only fills.
    "joining: two devices join, the first to send cleared the exam",
    script(
      [MARK],
      0,
      [
        add(1),
        { a: "clear", d: 1, kind: 0, n: 0, field: 0 },
        add(0),
        signIn(0),
        signIn(1),
        sync(1),
        sync(0),
      ],
      { signedIn: false },
    ),
    { accepts: ["overtaken"], check: holds("classMark", { exam: null }) },
  ),
  define(
    // Seed 22538. The value given back has no time, so the edit wins over it.
    "random: an old backup with an edit to send arrives once a device has given the later one back",
    script([SUBJECT], 1, [
      type(0, "from the backup"),
      backUp,
      type(0, "typed later"),
      sync(0),
      restoreServer,
      sync(0),
      copy,
      sync(2),
      sync(0),
      sync(1),
    ]),
    { accepts: ["restore"], check: ends("subject", "from the backup") },
  ),
  define(
    // The same with two phones and no copy. The backup has none of the two (D02, 3).
    "random: an edit that still waits wins over a later one that is given back",
    script([SUBJECT], 1, [
      type(1, "waits"),
      type(0, "typed later"),
      sync(0),
      restoreServer,
      sync(0),
      sync(1),
    ]),
    { accepts: ["restore"], check: ends("subject", "waits") },
  ),
  define(
    "random: a text had already lost to a wrong clock when its item was deleted",
    script(
      [EVENT],
      1,
      [
        type(0, "wins by its clock"),
        clock(0, -2 * DAY),
        type(1, "loses"),
        sync(0),
        sync(2),
        remove(2),
        sync(1),
        sync(2),
        sync(1),
      ],
      { devices: 3 },
    ),
    { accepts: ["clock"], check: offersNothing(0, 1, 2) },
  ),
  define(
    "random: a device with a refused event loses its data, and is repaired",
    script([EVENT], 1, [
      add(1, 0, 4),
      { a: "tooLong", d: 1, n: 3 },
      {
        a: "sync",
        d: 1,
        fates: [],
        busy: { before: 3, kind: 1, n: 0, field: 4 },
      },
      {
        a: "step",
        d: 1,
        fate: "ok",
        busy: { before: 1, kind: 0, n: 5, field: 1 },
      },
      { a: "wipe", d: 1 },
    ]),
  ),
  define(
    "random: a device signed out by itself returns after a restore, with an old color",
    script([SUBJECT], 1, [
      edit(0, 2),
      {
        a: "tabs",
        d: 0,
        fates: [],
        busy: { before: 1, kind: 5, n: 3, field: 5 },
      },
      { a: "tabs", d: 1, fates: [] },
      edit(1, 5, 0, 1),
      sync(1),
      { a: "signOut", d: 0, mode: "ended" },
      restoreServer,
      signIn(0, 0, "doNotAdd"),
    ]),
    { accepts: ["restore"] },
  ),
  define(
    "random: the app is killed while a device joins another account",
    script(
      [MARK],
      1,
      [
        signOut(0),
        { a: "kill", d: 0, after: 6 },
        signIn(0, 1, "doNotAdd"),
        add(0, 0, 3),
        signIn(0, 0, "doNotAdd"),
      ],
      { accounts: 2 },
    ),
  ),
  define(
    "random: a cleared note, then a new one from a device that never saw it",
    script(
      [SUBJECT],
      2,
      [
        edit(0, 11, 1),
        { a: "clear", d: 0, kind: 1, n: 2, field: 11 },
        clock(0, -837),
        {
          a: "sync",
          d: 2,
          fates: [],
          busy: { before: 0, kind: 1, n: 4, field: 3 },
        },
      ],
      { devices: 3 },
    ),
    { accepts: ["clock"] },
  ),
  define(
    "random: a new name is typed over a creation that a restore took",
    script([SUBJECT], 0, [
      { a: "kill", d: 0, after: 4 },
      add(0, 0, 5),
      clock(0, -755),
      {
        a: "sync",
        d: 0,
        fates: [],
        busy: { before: 3, kind: 0, n: 2, field: 11 },
      },
      restoreServer,
      add(1, 0, 5),
      edit(0, 0, 4, 2),
      edit(1, 0, 5, 2),
    ]),
    { accepts: ["clock"] },
  ),
  define(
    "random: a deleted calendar comes back by a restore, and another has its address",
    script(
      [CALENDAR],
      1,
      [
        remove(0),
        add(0),
        {
          a: "sync",
          d: 0,
          fates: ["loseRequest", "ok", "loseAnswer"],
          busy: { before: 1, kind: 0, n: 0, field: 3 },
        },
        restoreServer,
      ],
      { devices: 3 },
    ),
    { accepts: ["restoredCalendar"] },
  ),
  define(
    "random: a refused title is corrected after another device changed the color",
    script(
      [EVENT],
      1,
      [
        clone(0),
        tooLong(0),
        signIn(0),
        signIn(2),
        type(0, "#aaaaaa", color),
        sync(0),
        type(2, "#bbbbbb", color),
        sync(2),
        type(0, "short"),
      ],
      { signedIn: false },
    ),
    { check: holds("personalEvent", { title: "short", color: "#bbbbbb" }) },
  ),
  define(
    "random: a refused title is corrected, and the color typed before it is sent",
    script(
      [EVENT],
      1,
      [
        clone(0),
        tooLong(0),
        signIn(0),
        signIn(2),
        type(2, "#bbbbbb", color),
        type(0, "#aaaaaa", color),
        sync(0),
        sync(2),
        type(0, "short"),
      ],
      { signedIn: false },
    ),
    { check: holds("personalEvent", { title: "short", color: "#aaaaaa" }) },
  ),
  define(
    "random: a refused title is corrected during the request that refuses it",
    script(
      [EVENT],
      1,
      [
        clone(0),
        tooLong(0),
        signIn(0),
        signIn(2),
        type(2, "#bbbbbb", color),
        type(0, "#aaaaaa", color),
        sync(0),
        tooLong(0),
        typeDuringAnswer(0, "short"),
        sync(2),
      ],
      { signedIn: false },
    ),
    { check: holds("personalEvent", { title: "short", color: "#aaaaaa" }) },
  ),
  define(
    "random: a restore forgets who deleted a task, then its event is deleted",
    script(
      [EVENT, TASK],
      2,
      [
        { a: "edit", d: 0, kind: 1, n: 0, field: 0, value: "a long text" },
        sync(0),
        remove(2, 1),
        backUpServer,
        sync(2),
        sync(0),
        remove(0),
        restoreServer,
      ],
      { devices: 3 },
    ),
    { check: offers(0, "personalEvent", 1) },
  ),
  define(
    "random: a damaged device adds a calendar again, and the page is cut before it",
    script(
      [CALENDAR, HIDDEN],
      1,
      [
        type(1, "#aaaaaa", calendarColor),
        sync(1),
        sync(0),
        wipe,
        add(0, 1, 1),
        add(0),
        { a: "sync", d: 0, fates: ["loseAnswer"] },
      ],
      { page: 2, isSpread: true },
    ),
    { check: holds("calendar", { color: "#aaaaaa" }) },
  ),
  define(
    "between pages: a damaged device reads that its new calendar was merged, before the one that stays",
    script(
      [CALENDAR, HIDDEN],
      1,
      [
        type(1, "#aaaaaa", calendarColor),
        sync(1),
        sync(0),
        wipe,
        add(0, 1, 1),
        add(0),
        step(0, "loseAnswer"),
        // The page of the next answer is full, and brings no result.
        add(1, 1, 2),
        add(1, 1, 3),
        sync(1),
        sync(0),
      ],
      { page: 3 },
    ),
    { check: holds("calendar", { color: "#aaaaaa" }) },
  ),
  define(
    "random: a copy sends an edit that a restore took and that came back since",
    script([EVENT], 1, [
      type(0, "typed once"),
      clone(0),
      sync(0),
      restoreServer,
      sync(0),
      clock(2, -596),
      type(0, "typed later"),
      sync(0),
      sync(2),
    ]),
    { accepts: ["clock"] },
  ),
  // The findings of the ticket. A judge without these exceptions refuses them.
  define(
    "random: a value sent back after a restore meets a deletion and a newer text",
    script(
      [EVENT],
      1,
      [
        type(1, "older"),
        sync(1),
        sync(2),
        remove(1),
        restoreServer,
        step(2),
        step(2),
        type(0, "newer"),
        sync(0),
        sync(1),
        sync(2),
      ],
      { devices: 3 },
    ),
    // Nothing says which was typed last, so the older one has a line too.
    { check: lines(2, "newer", "older") },
  ),
  define(
    "random: a restore takes a text, and its item is deleted before it comes back",
    script([EVENT], 1, [
      type(1, "taken"),
      sync(1),
      restoreServer,
      remove(0),
      sync(0),
      sync(1),
    ]),
    { check: offers(1, "personalEvent", 0, "taken") },
  ),
  define(
    "random: a text taken by a restore is offered on one device only, which leaves",
    script([EVENT], 1, [
      type(1, "taken"),
      sync(1),
      restoreServer,
      remove(0),
      sync(0),
      sync(1),
      { a: "signOut", d: 1, mode: "remove" },
    ]),
    { accepts: ["removed"] },
  ),
  define(
    "random: a title is cleared, its only device is damaged, then a restore",
    script([SUBJECT], 1, [
      clear(0, 4),
      sync(0),
      { a: "signOut", d: 1, mode: "remove" },
      wipe,
      restoreServer,
    ]),
    { accepts: ["restore"] },
  ),
  define(
    "random: a creation read a later edit, which goes after a change of the clock",
    script(
      [EVENT],
      0,
      [
        add(1),
        sync(1),
        add(0),
        type(0, "older"),
        step(0),
        step(1),
        { ...type(1, "newer"), n: 1 },
        clock(0, -300),
        sync(0),
        sync(1),
      ],
      { page: 2 },
    ),
  ),
  define(
    "random: a page ends between a deleted event and its task, which was edited here",
    script(
      [EVENT, TASK],
      2,
      [
        remove(2),
        type(0, "older", title, 1),
        sync(0),
        sync(2),
        type(1, "typed here", title, 1),
        sync(1),
      ],
      { page: 1, devices: 3 },
    ),
    { check: offers(1, "personalEvent", 2, "older", "typed here") },
  ),
  define(
    "random: a restore takes a second yes, and its only device removes its data",
    script([MARK], 1, [
      edit(1, 9),
      sync(1),
      backUpServer,
      edit(1, 9),
      sync(1),
      restoreServer,
      { a: "signOut", d: 1, mode: "remove" },
    ]),
    { accepts: ["unheard"] },
  ),
  define(
    "random: a calendar was deleted and added again, and a restore brings the first one back",
    script([CALENDAR], 1, [
      remove(0),
      add(0, 0, 4),
      type(1, "named later"),
      sync(1),
      backUpServer,
      sync(0),
      sync(1),
      restoreServer,
    ]),
    { accepts: ["restoredCalendar"] },
  ),
  define(
    "random: a subject is added again on a damaged phone, and the copy of that phone had another edit",
    script([SUBJECT], 1, [
      edit(0, color),
      { a: "backUp", d: 0 },
      wipe,
      add(0),
      sync(0),
      { a: "fromBackup", d: 0, lost: true },
    ]),
  ),
  define(
    "random: a creation went with a later text, and a copy sends it again after its id was forgotten",
    script(
      [EVENT],
      1,
      [
        edit(0, color),
        sync(0),
        add(1),
        { a: "backUp", d: 1 },
        { ...type(1, "later text"), n: 1 },
        step(1),
        { a: "fromBackup", d: 1, lost: true },
        forget,
      ],
      { page: 2 },
    ),
  ),
  define(
    // The real server leaves the change that has no room, so this is for the model only.
    "random: an event is restored on two devices before the page of its task, done on one of them",
    script(
      [EVENT, TASK],
      2,
      [
        type(1, "unseen"),
        sync(1),
        remove(0),
        step(0),
        { a: "restoreOffer", d: 0, n: 0 },
        edit(2, color, 1),
        step(2),
        { a: "restoreOffer", d: 2, n: 0 },
      ],
      { page: 1, isSpread: true, devices: 3 },
    ),
  ),
  define(
    "random: a merged calendar is edited, a restore takes the merge, and a copy still sends its creation",
    script([CALENDAR], 0, [
      add(1),
      { a: "backUp", d: 1 },
      add(0, 0, 2),
      // The backup has the calendars, and nothing of the account yet.
      backUpServer,
      sync(0),
      edit(1, calendarColor),
      { a: "kill", d: 1, after: 12 },
      sync(1),
      restoreServer,
      sync(0),
      sync(1),
      { a: "fromBackup", d: 1 },
    ]),
  ),
  define(
    "random: a restored task goes with its event, and the student restores that event too",
    script([EVENT, TASK], 2, [
      type(1, "unseen", title, 1),
      sync(1),
      remove(0, 1),
      remove(1),
      sync(0),
      bringBack(0),
      sync(0),
      sync(1),
      bringBack(1),
    ]),
  ),
  define(
    "random: a calendar added again is merged, and a color taken by a restore is sent again",
    script([CALENDAR], 1, [
      restoreServer,
      edit(1, calendarColor),
      wipe,
      add(0, 0, 4),
      backUpServer,
      sync(1),
      step(0),
      step(0),
      restoreServer,
      edit(0, calendarColor, 0, 4),
      sync(0),
    ]),
  ),
  define(
    "random: a color taken by a restore is replaced while signed out, then the calendar is deleted",
    script([CALENDAR], 1, [
      backUpServer,
      edit(0, calendarColor),
      sync(0),
      restoreServer,
      signOut(0),
      edit(0, calendarColor),
      remove(0),
    ]),
    { accepts: ["signedOut"] },
  ),
  define(
    "random: an edit loses while the student makes the next one, and the device signs out",
    // As the random run found it: the two must meet between the same two steps.
    script(
      [CALENDAR, TASK, MARK, SUBJECT],
      2,
      [
        sync(3),
        remove(0, 4, 5),
        step(1, "loseAnswer"),
        { a: "wipe", d: 2 },
        sync(0),
        edit(0, 6, 5, 1),
        { a: "step", d: 2, tab: 1, fate: "ok" },
        step(2),
        { a: "kill", d: 2, after: 6 },
        restoreServer,
        {
          a: "slow",
          d: 1,
          kind: 3,
          n: 1,
          field: 7,
          e: 2,
          minutes: 1,
          fate: "ok",
        },
        edit(2, 4, 5, 4),
        { a: "tabs", d: 2, fates: ["ok", "twice", "ok"] },
        clone(3),
        remove(0, 5, 3),
        {
          a: "tabs",
          d: 3,
          fates: [],
          busy: { before: 3, kind: 1, n: 3, field: 1 },
        },
        { a: "tabs", d: 0, fates: [] },
        signOut(3),
      ],
      { devices: 3 },
    ),
    { accepts: ["notSentYet", "restoredItem"] },
  ),
  define(
    "random: a text is typed again, a restore takes that one, and a deletion saw the first",
    script([TASK], 1, [
      backUpServer,
      type(1, "of this device"),
      remove(1),
      type(0, "other"),
      sync(0),
      type(0, "task text 1"),
      sync(0),
      restoreServer,
      sync(0),
    ]),
    { accepts: ["restore"] },
  ),
  define(
    "random: two old copies of a phone have an earlier text, and one restores the task with it",
    script([TASK], 1, [
      type(0, "first"),
      { a: "backUp", d: 0 },
      type(0, "second"),
      sync(0),
      copy,
      copy,
      forget,
      remove(1),
      sync(1),
      sync(2),
      bringBack(2),
      sync(2),
    ]),
  ),
  define(
    "random: a clock is changed, then a creation reads a later edit that also goes",
    script(
      [EVENT],
      0,
      [
        add(1),
        sync(1),
        add(0),
        type(0, "older"),
        clock(0, -300),
        step(0),
        step(1),
        { ...type(1, "newer"), n: 1 },
        sync(1),
        sync(0),
      ],
      { page: 2 },
    ),
  ),
  define(
    "random: a title is cleared, a restore takes it, and every device is damaged",
    script([SUBJECT], 1, [
      clear(0, 4),
      sync(0),
      restoreServer,
      { a: "wipe", d: 1 },
      wipe,
    ]),
    { accepts: ["lostDevice"] },
  ),
  define(
    "random: a deletion waits in a download that was read whole, and a restore takes it",
    script([CALENDAR], 1, [
      remove(1),
      restoreServer,
      sync(1),
      { a: "kill", d: 0, after: 9 },
      sync(0),
      restoreServer,
      edit(0, calendarColor),
      sync(0),
    ]),
    { accepts: ["restoredItem"] },
  ),
  // What waited of the lost subject is older than what the other device typed.
  define(
    "random: a damaged device adds again a subject whose creation waits",
    script([SUBJECT], 1, [
      add(0, 0, 1),
      wipe,
      add(1, 0, 1),
      sync(1),
      { ...type(1, "earlier"), n: 1 },
      sync(1),
      add(0, 0, 1),
      sync(0),
      sync(1),
    ]),
  ),
  define(
    "random: a mark is added again by a damaged device, then a restore takes it",
    script(
      [MARK, EVENT],
      0,
      [
        add(0),
        sync(0),
        wipe,
        add(1, 1),
        add(1, 1, 1),
        sync(1),
        { a: "signOut", d: 1, mode: "remove" },
        add(0),
        step(0),
        step(0),
        restoreServer,
        sync(0),
      ],
      { page: 2 },
    ),
    { check: holds("classMark", { exam: "yes" }) },
  ),
  define(
    "random: a device shows what a restore took, deletes it, and leaves",
    script([EVENT], 1, [
      type(0, "taken"),
      sync(0),
      restoreServer,
      remove(0),
      { a: "signOut", d: 0, mode: "remove" },
    ]),
    { accepts: ["removed"] },
  ),
  define(
    "random: a device shows what a restore took, deletes it, and is signed out",
    script([EVENT], 1, [
      type(0, "taken"),
      sync(0),
      restoreServer,
      { a: "signOut", d: 0, mode: "ended" },
      remove(0),
    ]),
    { accepts: ["notSentYet"] },
  ),
  define(
    "random: a deletion waits on a damaged device, is sent, and a restore takes it",
    script([CALENDAR], 1, [
      remove(0),
      wipe,
      add(0),
      sync(0),
      edit(0),
      sync(0),
      restoreServer,
    ]),
    { accepts: ["restoredCalendar"] },
  ),
  define(
    "random: a restore takes a yes, and an earlier yes is all the others show",
    script([MARK], 0, [
      add(0),
      sync(0),
      sync(1),
      edit(0),
      sync(0),
      backUpServer,
      edit(0),
      sync(0),
      { a: "signOut", d: 0, mode: "remove" },
      restoreServer,
    ]),
    { accepts: ["restore"] },
  ),
  define(
    "between pages: a restore makes an older title replace one that was not read yet",
    script(
      [EVENT],
      2,
      [
        type(1, "not read yet"),
        sync(1),
        backUpServer,
        edit(1, title, 0, 1),
        sync(1),
        edit(1, color),
        sync(1),
        step(0),
        restoreServer,
        sync(0),
      ],
      { page: 1, shared: 2 },
    ),
    { accepts: [] },
  ),
  define(
    "between pages: an item changed twice elsewhere is deleted before its page",
    script(
      [EVENT],
      2,
      [
        type(1, "never seen", title),
        sync(1),
        edit(1, title, 0, 1),
        edit(1, color, 0, 1),
        edit(1, color),
        sync(1),
        step(0),
        remove(0),
        sync(0),
      ],
      { page: 1 },
    ),
    { accepts: [] },
  ),
  define(
    "damaged: an event is deleted on a device that lost its tasks, before the repair",
    script([EVENT, TASK], 2, [
      sync(1),
      wipe,
      type(1, "a new title"),
      sync(1),
      step(0),
      remove(0),
      sync(0),
      sync(1),
    ]),
    { accepts: [], check: holds("task") },
  ),
  define(
    "damaged: a device that lost its tasks is copied, and the copy deletes their event before its repair",
    script([EVENT, TASK], 2, [
      sync(1),
      wipe,
      type(1, "a new title"),
      sync(1),
      step(0),
      clone(0),
      remove(2),
      sync(0),
      sync(2),
      sync(1),
    ]),
    { accepts: [], check: holds("task") },
  ),
  define(
    "restored: an item is deleted on two devices, and the second finishes a download of before the restore",
    script([EVENT], 2, [
      backUpServer,
      restoreServer,
      sync(0),
      remove(0),
      sync(0),
      { a: "kill", d: 1, after: 13 },
      sync(1),
      restoreServer,
      remove(1),
      sync(1),
      sync(0),
    ]),
    { accepts: ["restoredItem"] },
  ),
  define(
    "forgotten: two changes of one device, 180 days before the answer to the first",
    script([SUBJECT], 0, [
      add(0),
      slow(0, 0, 5, title, "loseAnswer"),
      forget,
      sync(0),
      sync(1),
    ]),
    { accepts: ["forgotten"] },
  ),
  define(
    "forgotten: a copy sends an old edit again after 180 days, with its clock changed",
    script([SUBJECT], 0, [
      add(1),
      clock(1, -DAY),
      clone(1),
      sync(1),
      type(1, "later"),
      sync(1),
      forget,
      sync(2),
      sync(1),
    ]),
    { accepts: ["forgotten"] },
  ),
]

export const calendarName = 0
/** Another edit of the calendar, so that a page brings it without a calendar. */
const RENAMED_ELSEWHERE = [type(1, "elsewhere", calendarName), sync(1)]
/** The student adds the calendar again while a page is on its way. */
export const addAgainDuring = (d: number): Action => ({
  a: "slow",
  d,
  e: d,
  does: "addAgain",
  minutes: 0,
  kind: 0,
  n: 0,
  field: 0,
  fate: "ok",
})

const ADDED_AGAIN: readonly Case[] = [
  define(
    "again: a missing calendar is added again on one device",
    script([CALENDAR], 1, [loseCalendar, addAgain(0), sync(0), sync(1)]),
    { check: isLinked() },
  ),
  define(
    "again: a name typed offline, then the calendar added again: the account has both",
    script([CALENDAR], 1, [
      type(0, "mine", calendarName),
      wait(1),
      loseCalendar,
      addAgain(0),
      sync(0),
      sync(1),
    ]),
    { check: all(isLinked(), ends("calendar", "mine", "name")) },
  ),
  define(
    "again: the name typed before keeps its own time, and a later one wins",
    script([CALENDAR], 1, [
      type(0, "mine", calendarName),
      wait(1),
      type(1, "later", calendarName),
      wait(1),
      loseCalendar,
      addAgain(0),
      sync(1),
      sync(0),
    ]),
    { check: all(isLinked(), ends("calendar", "later", "name")) },
  ),
  define(
    "again: a creation refused because the calendar was lost goes with the new link",
    script([CALENDAR], 0, [
      add(0),
      type(0, "mine", calendarName),
      loseCalendar,
      sync(0),
      addAgain(0),
      sync(0),
      sync(1),
    ]),
    { check: all(isLinked(), ends("calendar", "mine", "name")) },
  ),
  define(
    "again: on two devices with two links, the first to arrive stays",
    script([CALENDAR], 1, [
      loseCalendar,
      addAgain(0),
      addAgain(1),
      sync(0),
      sync(1),
    ]),
    { accepts: ["secondLink"], check: keepsFirstLink },
  ),
  // Seed 218002101. The account got the first link back, and the device had not heard.
  define(
    "again: on one device, a restore brings the calendar back before the second link",
    script(
      [CALENDAR],
      1,
      [
        loseCalendar,
        addAgain(0),
        sync(0),
        backUpServer,
        { a: "restoreServer", back: 1 },
        sync(0),
        restoreServer,
        addAgain(0),
        sync(0),
      ],
      { devices: 1 },
    ),
    { accepts: ["secondLink"], check: keepsFirstLink },
  ),
  define(
    // Seed 17154187. The restore took the calendar "K" of device 1, which adds it
    // twice: once again with a new link, and once as another one. Both go into the
    // one of device 0, that the account has by then (D05).
    "again: two calendars of one address in one request, and the account has a third",
    script([CALENDAR], 1, [
      add(1, 0, 1),
      sync(1),
      restoreServer,
      add(0, 0, 1),
      add(1, 0, 1),
      addAgain(1, 1),
      sync(0),
      sync(1),
    ]),
    { check: isLinked(2) },
  ),
  define(
    // Seed 17325817. The server refuses the calendar whose link went with the restore.
    // Added again, it goes into the new one of the same school.
    "again: a refused calendar went into no other one, and goes into the new one later",
    script(
      [CALENDAR],
      1,
      [remove(0), add(0), restoreServer, sync(0), add(0), addAgain(0, 1)],
      {},
    ),
    { check: isLinked(1) },
  ),
  define(
    // Seed 17300792. Device 0 has two calendars of one school, and the restore took
    // the link of the first. It stays there with its name, and the account has the second.
    "again: a device joins with two calendars of one school, and one is refused",
    script(
      [CALENDAR],
      0,
      [
        add(0),
        restoreServer,
        add(0),
        edit(0, calendarName),
        signIn(0),
        edit(0, calendarName),
      ],
      { devices: 1, signedIn: false },
    ),
    { accepts: ["refused"] },
  ),
  define(
    // Seed 17206258. The new link is typed in the first account. The restore brings
    // the calendar back while device 0 takes it to the second one.
    "again: a calendar that a restore brought back goes to another account with its first link",
    script(
      [CALENDAR],
      1,
      [
        { a: "signOut", d: 0, mode: "keep" },
        loseCalendar,
        addAgain(1),
        { a: "signIn", d: 0, account: 1, choice: "add", under: restoreServer },
      ],
      { accounts: 2 },
    ),
    { accepts: ["restore"], check: isLinked(1) },
  ),
  define(
    // Seed 17024515. The restore erased the account and brought the calendar back.
    // Device 0 starts the account again with the first link.
    "again: the account starts again with a calendar that is back, and the second link comes later",
    script(
      [CALENDAR],
      1,
      [
        signIn(0),
        sync(0),
        loseCalendar,
        signIn(1),
        restoreServer,
        addAgain(1),
        signIn(0),
        signIn(1),
        sync(0),
        sync(1),
      ],
      { signedIn: false },
    ),
    { accepts: ["secondLink"], check: isLinked() },
  ),
  define(
    "again: a calendar lost a second time takes the second link",
    script([CALENDAR], 1, [
      loseCalendar,
      addAgain(0),
      sync(0),
      sync(1),
      loseCalendar,
      type(0, "mine", calendarName),
      sync(0),
      addAgain(0),
      sync(0),
      sync(1),
    ]),
    { check: all(isLinked(), keepsLastLink) },
  ),
  define(
    // Seed 8752486. The new link travels with what the screen shows and with the
    // time of the addition, and the clock of that phone was changed since (D02, 2).
    "again: on two devices, and the first one hides it once its clock was changed",
    script([CALENDAR], 1, [
      loseCalendar,
      addAgain(0),
      clock(0, -720),
      edit(0, 1),
      addAgain(1),
      sync(0),
      sync(1),
    ]),
    {
      accepts: ["clock", "secondLink"],
      check: holds("calendar", { visible: false }),
    },
  ),
  define(
    // The same with a name, which the apps let the student give with the link.
    "again: with a name, and another one is typed once the clock was changed",
    script([CALENDAR], 1, [
      loseCalendar,
      { ...addAgain(0), name: "with the link" } as Action,
      clock(0, -720),
      type(0, "earlier", calendarName),
      addAgain(1),
      type(1, "later", calendarName),
      sync(0),
      sync(1),
    ]),
    {
      accepts: ["clock", "secondLink"],
      check: holds("calendar", { name: "earlier" }),
    },
  ),
  define(
    "again: with a name, and another one is typed later on the other device",
    script([CALENDAR], 1, [
      loseCalendar,
      { ...addAgain(0), name: "with the link" } as Action,
      type(0, "earlier", calendarName),
      addAgain(1),
      type(1, "later", calendarName),
      sync(0),
      sync(1),
    ]),
    {
      accepts: ["secondLink"],
      check: holds("calendar", { name: "later" }),
    },
  ),
  define(
    "again: a page without the calendar leaves the one whose link waits",
    script([CALENDAR], 1, [
      loseCalendar,
      ...RENAMED_ELSEWHERE,
      addAgainDuring(0),
      step(0, "loseRequest"),
      sync(0),
      sync(1),
    ]),
    { check: all(isLinked(), ends("calendar", "elsewhere", "name")) },
  ),
  define(
    "again: in several pages, while the link waits",
    script(
      [CALENDAR, EVENT],
      3,
      [
        loseCalendar,
        add(1, 1),
        ...RENAMED_ELSEWHERE,
        add(1, 1),
        sync(1),
        addAgainDuring(0),
        step(0),
        step(0),
        sync(0),
        sync(1),
      ],
      { page: 1 },
    ),
    { check: isLinked() },
  ),
  define(
    "again: signed out, and the comparison leaves the calendar whose link waits",
    script([CALENDAR], 1, [
      signOut(0),
      loseCalendar,
      ...RENAMED_ELSEWHERE,
      addAgain(0),
      signIn(0),
      sync(0),
      sync(1),
    ]),
    { check: isLinked() },
  ),
  define(
    "again: a restore takes the link, and no device sends it by itself",
    script([CALENDAR], 1, [
      loseCalendar,
      backUpServer,
      addAgain(0),
      sync(0),
      sync(1),
      restoreServer,
      sync(0),
      sync(1),
    ]),
    { check: holds("calendar", {}) },
  ),
  define(
    "again: a restore takes the link, and the student adds the calendar once more",
    script([CALENDAR], 1, [
      loseCalendar,
      backUpServer,
      addAgain(0),
      sync(0),
      sync(1),
      restoreServer,
      sync(0),
      sync(1),
      loseCalendar,
      addAgain(1),
      sync(1),
      sync(0),
    ]),
    { check: isLinked() },
  ),
  define(
    "again: the account lost the subscription too, so the device sends it whole",
    script([CALENDAR], 0, [
      add(0),
      type(0, "mine", calendarName),
      sync(0),
      sync(1),
      restoreServer,
      loseCalendar,
      addAgain(0),
      sync(0),
      sync(1),
    ]),
    { check: all(isLinked(), ends("calendar", "mine", "name")) },
  ),
  define(
    "again: a copied phone sends the same link once more",
    script([CALENDAR], 1, [
      loseCalendar,
      addAgain(0),
      clone(0),
      sync(0),
      sync(2),
      sync(1),
    ]),
    { check: isLinked() },
  ),
  define(
    "again: a phone and its copy each add the calendar again",
    script([CALENDAR], 1, [
      clone(0),
      loseCalendar,
      addAgain(0),
      addAgain(2),
      sync(2),
      sync(0),
      sync(1),
    ]),
    { check: isLinked() },
  ),
  define(
    "again: the calendar is there under another subscription, and the two merge",
    script([CALENDAR], 1, [
      loseSeveral,
      add(1),
      sync(1),
      addAgain(0),
      sync(0),
      sync(1),
    ]),
    { check: isLinked() },
  ),
  define(
    "again: a chain of merges, with a name typed on the first subscription",
    script([CALENDAR], 1, [
      type(0, "mine", calendarName),
      loseSeveral,
      add(1),
      sync(1),
      addAgain(0),
      loseSeveral,
      add(1, 0, 0),
      sync(1),
      addAgain(0),
      addAgain(1),
      sync(0),
      sync(1),
      addAgain(1),
      sync(1),
      sync(0),
    ]),
    { check: isLinked() },
  ),
]

/** What the review of the finished engine found. */
const REVIEWED: readonly Case[] = [
  define(
    "review: an account is deleted, and the answer comes after another tab joined the next one",
    script(
      [EVENT],
      0,
      [signIn(0), { a: "deleteAccount", d: 0, account: 1 }, sync(0)],
      {
        signedIn: false,
        accounts: 2,
      },
    ),
    {
      check: ({ accounts: [, next = []] }) =>
        demand(next.length === 1, "the item in the next account", next),
    },
  ),
  define(
    "review: an answer is lost, then 501 edits offline, and the clock is changed before they leave",
    script([EVENT], 1, [
      type(0, "old"),
      step(0, "loseAnswer"),
      ...Array.from({ length: 501 }, () => edit(0)),
      type(0, "last"),
      clock(0, DAY),
      sync(0),
      sync(1),
    ]),
    { check: ends("personalEvent", "last") },
  ),
  define(
    "review: the exam of an event goes back to automatic, on both devices",
    script([EVENT], 1, [
      edit(0, exam),
      sync(0),
      sync(1),
      { a: "clear", d: 1, kind: 0, n: 0, field: exam },
      sync(1),
      sync(0),
    ]),
    { check: holds("personalEvent", { exam: null }) },
  ),
  define(
    "restored: a text had lost to a slow request, a restore brings it back, and its item is deleted",
    script([EVENT], 1, [
      type(1, "wins, five minutes on the way"),
      type(0, "loses"),
      sync(0),
      backUpServer,
      slow(1, 1, 5, color),
      sync(0),
      remove(0),
      restoreServer,
    ]),
    { accepts: ["delay"], check: offersNothing(0) },
  ),
  define(
    "restored: a text had won over an earlier one, a restore takes it, and its item is deleted",
    script(
      [EVENT],
      1,
      [
        type(1, "loses"),
        type(0, "wins"),
        backUpServer,
        sync(0),
        sync(1),
        remove(2),
        restoreServer,
        sync(2),
      ],
      { devices: 3 },
    ),
    { check: offers(0, "personalEvent", 0, "wins") },
  ),
]

/**
 * A new event waits on a phone and on its copy, and the copy types a text. The
 * account has the text by the creation, and the page of that answer is cut.
 * `others` are the new events between the creation and the edit in the queue: as
 * many as the page holds, and the edit itself no longer comes with its creation.
 */
const cutOnTheCopy = (
  more: readonly Action[],
  {
    page = 2,
    others = page - 1,
    first = [],
  }: { page?: number; others?: number; first?: readonly Action[] } = {},
): Script =>
  script(
    [EVENT],
    0,
    [
      ...Array.from({ length: 1 + others }, () => add(0)),
      clone(0),
      ...first,
      type(2, "typed on the copy"),
      step(2),
      sync(1),
      ...more,
    ],
    { page },
  )
const removeData = (d: number): Action => ({ a: "signOut", d, mode: "remove" })
/** Each device that had the event, but the one that typed the text, tells it. */
const isOffered =
  (...devices: readonly number[]) =>
  (end: End) => {
    for (const d of devices)
      offers(d, "personalEvent", 0, "typed on the copy")(end)
  }

const hasTheTextOfTheCopy = ({ accounts: [account = []] }: End) =>
  demand(
    account.some(({ fields }) => fields.title === "typed on the copy"),
    "the text of the copy in the account",
    account,
  )

const COPIED_PHONE: readonly Case[] = [
  define(
    "copied phone: the page is full after the creation, and the first phone deletes the event",
    cutOnTheCopy([remove(0), sync(0), sync(1), sync(2)]),
    { check: isOffered(0, 1, 2) },
  ),
  define(
    "copied phone: the page has room, and the first phone deletes the event",
    script([EVENT], 0, [
      add(0),
      add(0),
      clone(0),
      type(2, "typed on the copy"),
      step(2),
      sync(1),
      remove(0),
      sync(0),
      sync(1),
      sync(2),
    ]),
    { check: isOffered(0, 1, 2) },
  ),
  define(
    "copied phone: the first phone deletes the event, and the copy is removed before it hears",
    cutOnTheCopy([remove(0), sync(0), removeData(2)]),
    { check: isOffered(0, 1) },
  ),
  define(
    "copied phone: the copy is removed, then the first phone deletes the event",
    cutOnTheCopy([removeData(2), remove(0), sync(0), sync(1)]),
    { check: isOffered(0, 1) },
  ),
  define(
    "copied phone: the first phone typed an older text, and the copy is removed",
    cutOnTheCopy([removeData(2), sync(0), sync(1)], {
      first: [type(0, "older, on the first phone")],
    }),
    {
      check: hasTheTextOfTheCopy,
    },
  ),
  define(
    "copied phone: the creation fills the page alone, and the first phone deletes the event",
    cutOnTheCopy([remove(0), sync(0), sync(1), sync(2)], { page: 1 }),
    { check: isOffered(0, 1, 2) },
  ),
  define(
    "copied phone, far edit: the first phone deletes the event",
    cutOnTheCopy([remove(0), sync(0), sync(1), sync(2)], { others: 2 }),
    { check: isOffered(0, 1, 2) },
  ),
  define(
    "copied phone, far edit: the first phone deletes the event, and the copy is removed before it hears",
    cutOnTheCopy([remove(0), sync(0), removeData(2)], { others: 2 }),
    { check: isOffered(0, 1) },
  ),
  define(
    "copied phone, far edit: the first phone typed an older text, and the copy is removed",
    cutOnTheCopy([removeData(2), sync(0), sync(1)], {
      others: 2,
      first: [type(0, "older, on the first phone")],
    }),
    { check: hasTheTextOfTheCopy },
  ),
  define(
    "copied phone: without a copy, a phone that deletes its own event is offered nothing",
    script(
      [EVENT],
      0,
      [
        add(0),
        add(0),
        type(0, "own"),
        step(0, "loseAnswer"),
        sync(1),
        remove(0),
        sync(0),
        sync(1),
      ],
      { page: 2 },
    ),
    { check: offersNothing(0, 1) },
  ),
  define(
    "copied phone: a time is typed on the copy, whose answer is lost, and the first phone deletes the event",
    // Seed 20132590, as it was found.
    script(
      [EVENT],
      1,
      [
        add(1),
        add(2),
        add(3),
        edit(0, color),
        clone(3),
        {
          ...slow(3, 2, 1, 2),
          n: 1,
          fate: "loseRequest",
        },
        step(3),
        {
          ...removeDuring(2, 0, 1),
          e: 1,
          minutes: 5,
          fate: "loseAnswer",
        },
      ],
      { page: 4 },
    ),
  ),
]

/**
 * A phone holds a calendar and the copy that a restore brought back. Its own copy
 * phone tells the account that they are one. Then the phone renames both, and
 * downloads everything again.
 */
const comparedCopies = (...edits: readonly Action[]): Script =>
  script([CALENDAR], 0, [
    add(0),
    sync(0),
    sync(1),
    remove(0),
    add(0),
    backUpServer,
    sync(0),
    sync(1),
    restoreServer,
    step(1),
    step(1),
    clone(1),
    sync(2),
    ...edits,
    downgrade(1),
    sync(1),
  ])

/**
 * A phone was damaged and its student added the calendar again, so it shows two
 * copies. The account has merged them, and the answer that says so is lost.
 */
const twoCopies = (...edits: readonly Action[]): Script =>
  script([CALENDAR], 1, [
    { a: "wipe", d: 1 },
    step(1),
    add(1),
    {
      a: "sync",
      d: 1,
      fates: ["ok", "loseAnswer", "loseAnswer", "loseAnswer"],
    },
    ...edits,
  ])
/** The first copy is the one that was added again, the other one stays. */
const rename = (copy: "again" | "stays", value: string, d = 1): Action => ({
  ...type(d, value),
  n: copy === "again" ? 0 : 1,
})
const COPIED_CALENDAR: readonly Case[] = [
  define(
    "two copies, compared with the account: both are renamed, the one that stays first",
    comparedCopies(rename("stays", "first name"), rename("again", "last name")),
    {
      accepts: ["restoredCalendar"],
      check: holds("calendar", { name: "last name" }),
    },
  ),
  define(
    "two copies, compared with the account: both are renamed, the one that stays last",
    comparedCopies(rename("again", "first name"), rename("stays", "last name")),
    {
      accepts: ["restoredCalendar"],
      check: holds("calendar", { name: "last name" }),
    },
  ),
  define(
    "two copies: both are renamed, the one that stays first",
    twoCopies(rename("stays", "first name"), rename("again", "last name")),
    { check: holds("calendar", { name: "last name" }) },
  ),
  define(
    "two copies: both are renamed, the one that stays last",
    twoCopies(rename("again", "first name"), rename("stays", "last name")),
    { check: holds("calendar", { name: "last name" }) },
  ),
  define(
    "two copies: both are renamed, and another phone renames the calendar in between",
    twoCopies(
      rename("stays", "first name"),
      type(0, "name in between"),
      sync(0),
      rename("again", "last name"),
    ),
    { check: holds("calendar", { name: "last name" }) },
  ),
  define(
    "two copies: a copied phone renames one and removes it, after the first phone merged the two",
    // Seed 40090653 on the draws of #827.
    script([CALENDAR], 0, [
      add(0),
      add(1),
      type(1, "the one that stays"),
      clone(0),
      sync(1),
      type(2, "the one that goes"),
      remove(2),
      sync(0),
      sync(2),
      sync(1),
    ]),
    {
      accepts: ["duplicate"],
      check: holds("calendar", { name: "the one that stays" }),
    },
  ),
  define(
    "two copies: a copied phone renames the one that stays, and removes the other",
    twoCopies(
      clone(1),
      rename("stays", "the one that stays", 2),
      remove(2),
      sync(1),
      sync(2),
      sync(0),
    ),
    {
      accepts: ["duplicate"],
      check: holds("calendar", { name: "the one that stays" }),
    },
  ),
]

/** A student removes the data of a device right after its last sync. */
const LAST_SYNC: readonly Case[] = [
  define(
    "sign out: the last sync says that the event of a new task was deleted",
    script([EVENT, TASK], 1, [
      add(1, 1),
      remove(0),
      sync(0),
      { a: "signOut", d: 1, mode: "remove", online: true },
    ]),
    { accepts: ["removed"], check: holds("task") },
  ),
  define(
    "sign out: a text whose offer the student closed is still said",
    script([EVENT], 1, [
      type(1, "typed"),
      remove(0),
      sync(0),
      sync(1),
      { a: "closeOffer", d: 1, n: 0 },
      { a: "signOut", d: 1, mode: "remove", online: true },
    ]),
    { accepts: ["removed"] },
  ),
  define(
    "sign out: another device brings the event back without the text still offered",
    // The engine closes the offer itself: the event is there, with another text.
    script(
      [EVENT],
      1,
      [
        type(2, "typed elsewhere"),
        type(1, "typed"),
        remove(0),
        sync(0),
        sync(1),
        sync(2),
        bringBack(2),
        sync(2),
        { a: "signOut", d: 1, mode: "remove", online: true },
      ],
      { devices: 3 },
    ),
    {
      accepts: ["removed"],
      check: ends("personalEvent", "typed elsewhere"),
    },
  ),
  define(
    "sign out: a new task waits, its event is there, and the last sync fails",
    script([EVENT, TASK], 1, [add(1, 1), removeData(1)]),
    { check: holds("task") },
  ),
]

const endSession = (d: number): Action => ({ a: "signOut", d, mode: "ended" })
/** The student types the last one while the second is on its way. */
const THREE_VALUES: readonly Action[] = [
  type(0, "first"),
  type(0, "second"),
  typeDuringAnswer(0, "third"),
  sync(0),
]
/** What a restore takes with the value that the account had. */
const AFTER_RESTORE: readonly Case[] = [
  define(
    "again: a restore takes the first of two links, and the second had lost",
    // Seed 263944.
    script([CALENDAR], 1, [
      loseCalendar,
      backUpServer,
      addAgain(0),
      addAgain(1),
      sync(0),
      sync(1),
      restoreServer,
    ]),
    { check: all(holds("calendar", {}), isLost) },
  ),
  define(
    "again: a restore takes the first of two links, and the second still waits",
    script([CALENDAR], 1, [
      loseCalendar,
      addAgain(0),
      addAgain(1),
      backUpServer,
      sync(0),
      restoreServer,
    ]),
    { check: isLinked() },
  ),
  define(
    "again: a name typed elsewhere before the calendar was added again stays",
    // Seed 556204. After the restore the link makes the subscription again, and
    // the name that goes with it is only the one that this device showed.
    script([CALENDAR], 0, [
      backUpServer,
      add(0),
      sync(0),
      sync(1),
      type(0, "typed", calendarName),
      restoreServer,
      addAgain(1),
      sync(1),
      sync(0),
    ]),
    { check: all(isLinked(), ends("calendar", "typed", "name")) },
  ),
  define(
    "joining: two calendars that the server lost are not one, whatever they showed",
    // Seed 333517.
    script(
      [CALENDAR],
      0,
      [add(0), signIn(0), sync(0), add(1), loseSeveral, signIn(1)],
      {
        signedIn: false,
      },
    ),
    { check: all(isLost, holds("calendar", {})) },
  ),
  define(
    "joining: after a restore, a device joins first with the value from before an edit",
    // Seed 335186.
    script(
      [SUBJECT],
      1,
      [
        clone(0),
        signIn(0),
        backUpServer,
        sync(0),
        type(0, "typed later"),
        sync(0),
        restoreServer,
        signIn(2),
        sync(2),
      ],
      { signedIn: false },
    ),
    { accepts: ["restore"], check: ends("subject", "subject title 1") },
  ),
  define(
    "joining: without a restore, a device joins with the value from before an edit",
    script(
      [SUBJECT],
      1,
      [
        clone(0),
        signIn(0),
        sync(0),
        type(0, "typed later"),
        sync(0),
        signIn(2),
        sync(2),
      ],
      { signedIn: false },
    ),
    { check: ends("subject", "typed later") },
  ),
  define(
    "restore: a value that had lost for a slow network, and the restore takes the other",
    // Seed 736106.
    script([SUBJECT], 1, [
      backUpServer,
      type(1, "#111111", color),
      slow(1, 0, 5, color),
      sync(0),
      { a: "signOut", d: 1, mode: "remove", online: true },
      wipe,
      restoreServer,
    ]),
    { accepts: ["delay"] },
  ),
  define(
    "restore: a phone of an erased account holds the value too, and only joins",
    // Seed 781746.
    script(
      [SUBJECT],
      1,
      [
        clone(0),
        signIn(0),
        sync(0),
        signIn(2),
        restoreServer,
        signIn(2),
        sync(2),
        backUpServer,
        type(2, "typed twice"),
        type(0, "typed twice"),
        sync(2),
        { a: "signOut", d: 2, mode: "remove", online: true },
        restoreServer,
      ],
      { signedIn: false },
    ),
    {
      accepts: ["joined", "restore"],
      check: ends("subject", "subject title 1"),
    },
  ),
  define(
    "sign out: two values lost to a later one, that a restore took and nobody holds",
    // Seed 391950, once the script below was settled.
    script([SUBJECT], 1, [
      clone(1),
      backUpServer,
      type(0, "first"),
      type(0, "second"),
      type(1, "later"),
      sync(1),
      sync(0),
      restoreServer,
      signOut(0),
      signOut(1),
    ]),
    { accepts: ["notSentYet", "restore"] },
  ),
  define(
    "sign out: a restore took three values, and only a device signed out holds them",
    // Seed 391950.
    script([SUBJECT], 1, [...THREE_VALUES, restoreServer, endSession(0)]),
    { accepts: ["notSentYet", "restore"] },
  ),
  define(
    "sign out: a restore took three values, and only this device held the last",
    script([SUBJECT], 1, [...THREE_VALUES, restoreServer, removeData(0)]),
    { accepts: ["restore", "unheard"] },
  ),
  define(
    "sign out: a restore took three values, and another device holds the last",
    script([SUBJECT], 1, [
      ...THREE_VALUES,
      sync(1),
      restoreServer,
      endSession(0),
    ]),
    { check: ends("subject", "third") },
  ),
]

/**
 * A restore takes the later of two values, and the older one was never sent: the
 * first device to sync decides (D02, 3). Without that, the later one stays.
 */
const NEVER_SENT: readonly Case[] = [
  define(
    "never sent: a calendar waits, a restore takes the name that another device gave it later",
    // Seed 60539175 on the draws of #827.
    script(
      [CALENDAR],
      0,
      [
        add(0),
        signIn(0),
        signIn(1),
        add(1),
        backUpServer,
        type(1, "typed later"),
        sync(1),
        restoreServer,
      ],
      { signedIn: false },
    ),
    { accepts: ["restore"], check: holds("calendar", { visible: true }) },
  ),
  define(
    "never sent: a device joins after a restore took the later value, and its older one stays",
    // Seed 70123862 on the draws of #827.
    script(
      [SUBJECT],
      1,
      [
        signIn(1),
        backUpServer,
        type(0, "older"),
        add(1),
        type(1, "typed later"),
        sync(1),
        restoreServer,
        signIn(0),
      ],
      { signedIn: false },
    ),
    { accepts: ["restore"], check: ends("subject", "older") },
  ),
  define(
    "never sent: without a restore, the later name of a calendar that waits elsewhere stays",
    script(
      [CALENDAR],
      0,
      [add(0), signIn(0), signIn(1), add(1), type(1, "typed later"), sync(1)],
      {
        signedIn: false,
      },
    ),
    { check: holds("calendar", { name: "typed later" }) },
  ),
  define(
    "never sent: the backup already had the later name of a calendar that waits elsewhere",
    script(
      [CALENDAR],
      0,
      [
        add(0),
        signIn(0),
        signIn(1),
        add(1),
        type(1, "typed later"),
        sync(1),
        backUpServer,
        restoreServer,
      ],
      { signedIn: false },
    ),
    { check: holds("calendar", { name: "typed later" }) },
  ),
  define(
    "never sent: without a restore, the later value of the account stays when a device joins",
    script(
      [SUBJECT],
      1,
      [
        signIn(1),
        type(0, "older"),
        add(1),
        type(1, "typed later"),
        sync(1),
        signIn(0),
      ],
      { signedIn: false },
    ),
    { check: ends("subject", "typed later") },
  ),
  define(
    "never sent: the backup already had the later value, which stays when a device joins",
    script(
      [SUBJECT],
      1,
      [
        signIn(1),
        type(0, "older"),
        add(1),
        type(1, "typed later"),
        sync(1),
        backUpServer,
        restoreServer,
        signIn(0),
      ],
      { signedIn: false },
    ),
    { check: ends("subject", "typed later") },
  ),
]

/** The scripts of this file, in the order of their groups. */
export const CASES: readonly Case[] = [
  ...DISPUTED,
  ...DELETIONS,
  ...RARE_PATHS,
  ...RULES,
  ...GUARDS,
  ...FROM_RANDOM,
  ...ADDED_AGAIN,
  ...REVIEWED,
  ...COPIED_PHONE,
  ...COPIED_CALENDAR,
  ...LAST_SYNC,
  ...AFTER_RESTORE,
  ...NEVER_SENT,
]
