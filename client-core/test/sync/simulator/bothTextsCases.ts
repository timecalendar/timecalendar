import type { Fields } from "../../../src/sync/contract"
import {
  add,
  all,
  backUpServer,
  bringBack,
  bringBackText,
  canRead,
  type Case,
  clear,
  clock,
  clone,
  define,
  demand,
  downgrade,
  edit,
  EVENT,
  holds,
  note,
  remove,
  removeDuring,
  restoreServer,
  script,
  signIn,
  step,
  sync,
  TASK,
  tooLong,
  type,
  typeDuringAnswer,
  upgrade,
} from "./cases"
import { makeRefused } from "./judge"
import { typeTask } from "./lineCases"
import type { Action } from "./script"
import type { End } from "./world"

// A deletion brings a text while another one of the same field, typed here, still waits
// (D02). Both are offered when this device had not received the one of the account.

const DONE = 1
const [HERE, THERE, OTHER] = [0, 1, 2]

/** The open lines of a device: the first text of each, then those of its tasks. */
const show =
  (d: number, ...expected: readonly (readonly string[])[]) =>
  ({ devices }: End): void => {
    const found = (devices[d]?.offers ?? [])
      .filter(({ closed }) => !closed)
      .map((one) =>
        [one, ...one.tasks].map(({ fields }) => {
          const text = fields["title"] ?? fields["text"]
          return typeof text === "string" ? text : ""
        }),
      )
    const toOrdered = (some: readonly (readonly string[])[]) =>
      JSON.stringify(
        some
          .map(([first, ...tasks]) => [first, ...tasks.toSorted()])
          .toSorted((a, b) => (String(a) < String(b) ? -1 : 1)),
      )
    demand(
      toOrdered(found) === toOrdered(expected),
      `device ${d} to have the lines ${toOrdered(expected)}`,
      found,
    )
  }

/** An open line of this device has these fields. */
const offersFields =
  (d: number, fields: Fields) =>
  ({ devices }: End): void => {
    const open = (devices[d]?.offers ?? []).filter(({ closed }) => !closed)
    demand(
      open.some((one) =>
        Object.entries(fields).every(
          ([name, value]) => (one.fields[name] ?? null) === value,
        ),
      ),
      `device ${d} to offer ${JSON.stringify(fields)}`,
      open,
    )
  }

const onThree = (actions: readonly Action[]) =>
  script(
    [EVENT, TASK],
    0,
    [
      add(0),
      type(0, "Dentist"),
      add(0, 1),
      typeTask(0, "old"),
      sync(0),
      sync(1),
      sync(2),
      ...actions,
    ],
    { devices: 3 },
  )
const three = (
  name: string,
  actions: readonly Action[],
  check: Case["check"],
) => define(`both texts: ${name}`, onThree(actions), { check })

/** Device 0 changes something, and device 2 deletes the item without having seen it. */
const deletedUnseen = (kind: number, ...changes: readonly Action[]) => [
  ...changes,
  sync(0),
  remove(2, kind),
  sync(2),
]

/** Device 1 downloads everything again: it had an older version of the app. */
const beforeDownload = [
  downgrade(1),
  sync(1),
  ...deletedUnseen(0, type(0, "Dentist at 5")),
  type(1, "typed here"),
  typeTask(1, "typed in the task"),
  upgrade(1),
]
const clearedBeforeDownload = [
  type(0, "a note", note),
  sync(0),
  downgrade(1),
  sync(1),
  ...deletedUnseen(0, type(0, "a later note", note)),
  upgrade(1),
  clear(1, note),
]

const TASKS: readonly Case[] = [
  three(
    "a task, and its event stays",
    [...deletedUnseen(1, typeTask(0, "newer")), typeTask(1, "typed here")],
    all(show(1, ["newer"], ["typed here"]), show(0, ["newer"])),
  ),
  three(
    "a task that goes with its event",
    [...deletedUnseen(0, typeTask(0, "newer")), typeTask(1, "typed here")],
    all(
      show(1, ["Dentist", "newer", "typed here"]),
      show(0, ["Dentist", "newer"]),
    ),
  ),
  three(
    "one that was received before the typing is replaced",
    [
      typeTask(0, "newer"),
      sync(0),
      sync(1),
      remove(2, 1),
      sync(2),
      typeTask(1, "typed here"),
    ],
    all(show(1, ["typed here"]), show(0, ["newer"])),
  ),
  three(
    "[Restaurer] of both gives two tasks",
    [
      ...deletedUnseen(1, typeTask(0, "newer")),
      typeTask(1, "typed here"),
      sync(1),
      bringBack(1),
      bringBack(1),
      sync(1),
      sync(0),
    ],
    all(
      holds("task", { text: "newer" }, { text: "typed here" }),
      show(1),
      show(0),
    ),
  ),
  three(
    "a tick typed here stays with the text of the account",
    [
      ...deletedUnseen(1, typeTask(0, "newer")),
      typeTask(1, "typed here"),
      edit(1, DONE, 1),
      sync(1),
      bringBackText(1, "newer"),
    ],
    all(holds("task", { text: "newer", done: true }), show(1, ["typed here"])),
  ),
]

const EVENTS: readonly Case[] = [
  three(
    "an event, and its tasks stay with the text of the account",
    [...deletedUnseen(0, type(0, "Dentist at 5")), type(1, "typed here")],
    all(
      show(1, ["Dentist at 5", "old"], ["typed here"]),
      show(0, ["Dentist at 5", "old"]),
    ),
  ),
  three(
    "an event whose title was received, and not its note",
    [
      type(0, "Dentist at 5"),
      sync(0),
      sync(1),
      ...deletedUnseen(0, type(0, "a note", note)),
      type(1, "typed here"),
      type(1, "another note", note),
    ],
    show(1, ["typed here", "old"], ["typed here"]),
  ),
  three(
    "a full download follows the same rule",
    beforeDownload,
    all(
      show(1, ["Dentist at 5", "typed in the task"], ["typed here"]),
      show(0, ["Dentist at 5", "old"]),
    ),
  ),
  three(
    "a note cleared here does not hide the one of the account, after a full download",
    clearedBeforeDownload,
    all(show(1, ["Dentist", "old"]), canRead(1, "a later note")),
  ),
]

/** What device 1 cleared, and the one line that it offers. */
const cleared = (
  name: string,
  {
    before,
    typed,
    line,
  }: {
    /** Device 1 receives it, and not what comes after. */
    before: readonly Action[]
    typed: Action
    line: { readonly title: string; readonly description: string | null }
  },
  ...unseen: readonly Action[]
) =>
  [false, true].map((isDownload) =>
    three(
      `${name}, ${isDownload ? "in a full download" : "in a page"}`,
      [
        ...before,
        sync(0),
        sync(1),
        ...(isDownload ? [downgrade(1), sync(1)] : []),
        ...deletedUnseen(0, ...unseen),
        ...(isDownload ? [upgrade(1)] : []),
        typed,
      ],
      all(show(1, [line.title, "old"]), offersFields(1, line)),
    ),
  )

/** Everybody had every text, so a clear is all that the deletion throws away. */
const clearedOnly = [clear(1, note), type(1, "", note)].flatMap((typed) =>
  [false, true].map((isDownload) =>
    three(
      `a note ${typed.a === "clear" ? "cleared" : "emptied"} here is no text to offer, ${isDownload ? "in a full download" : "in a page"}`,
      [
        type(0, "a note", note),
        sync(0),
        sync(1),
        ...(isDownload ? [downgrade(1), sync(1)] : []),
        sync(2),
        ...deletedUnseen(0),
        ...(isDownload ? [upgrade(1)] : []),
        typed,
      ],
      show(1),
    ),
  ),
)

const newer = [type(0, "New title"), type(0, "new note", note)]
const NEWER = { title: "New title", description: "new note" }
const isBackWithoutNote = holds("personalEvent", {
  title: "Dentist",
  description: null,
})
const CLEARED: readonly Case[] = [
  ...clearedOnly,
  ...cleared("a note that was received and cleared here stays cleared", {
    before: [type(0, "a note", note)],
    typed: clear(1, note),
    line: { title: "Dentist", description: null },
  }),
  ...cleared(
    "a note cleared here brings no old title back",
    { before: [type(0, "a note", note)], typed: clear(1, note), line: NEWER },
    ...newer,
  ),
  ...cleared(
    "a note emptied here brings no old title back",
    {
      before: [type(0, "a note", note)],
      typed: type(1, "", note),
      line: NEWER,
    },
    ...newer,
  ),
  ...cleared(
    "a title emptied here brings no old note back",
    { before: [type(0, "a note", note)], typed: type(1, ""), line: NEWER },
    ...newer,
  ),
  three(
    "a note cleared here stays cleared when both devices bring the event back",
    [
      type(0, "a note", note),
      sync(0),
      sync(1),
      ...deletedUnseen(0),
      clear(1, note),
      sync(1),
      sync(0),
      bringBack(1),
      bringBack(0),
      sync(1),
    ],
    isBackWithoutNote,
  ),
]

/**
 * The browser types the newer text, syncs, deletes another event and signs out cleanly.
 * The phone comes back with an older text, and a move to that event.
 */
const browserLeft = (name: string, first: readonly Action[]) =>
  define(
    `both texts: the browser signed out, and the phone comes back with a move, ${name}`,
    script([EVENT, TASK], 0, [
      add(0),
      type(0, "Here"),
      add(0),
      { ...type(0, "There"), n: THERE },
      add(0),
      { ...type(0, "Other"), n: OTHER },
      add(0, 1, HERE),
      typeTask(0, "old"),
      sync(0),
      sync(1),
      ...first,
      typeTask(1, "newer"),
      sync(1),
      remove(1, 0, THERE),
      sync(1),
      { a: "signOut", d: 1, mode: "remove" },
      sync(0),
    ]),
    { check: show(0, ["There", "newer", "older"]) },
  )
const toThere: Action = { a: "changeOwner", d: 0, n: 0, to: THERE }

/**
 * The task of one event, and another event that device 2 deletes. Device 0 moves the task
 * there: that message takes its text first, and deletes the task.
 */
const inOneMessage = (actions: readonly Action[]) =>
  script(
    [EVENT, TASK],
    0,
    [
      add(0),
      type(0, "Here"),
      add(0),
      { ...type(0, "There"), n: THERE },
      add(0, 1, HERE),
      typeTask(0, "old"),
      sync(0),
      sync(1),
      sync(2),
      ...actions,
    ],
    { devices: 3 },
  )
const deleteThere = [remove(2, 0, THERE), sync(2)]
/** Device 1 sends this text, that device 0 has not received when it types its own. */
const unseenNewer = [typeTask(1, "newer"), sync(1)]
const MOVED: readonly Case[] = [
  define(
    "both texts: one message brings a text and deletes its task: nobody misses the older one",
    inOneMessage([
      typeTask(0, "sent with the move"),
      ...deleteThere,
      toThere,
      typeTask(1, "typed here"),
    ]),
    {
      check: all(
        show(0, ["There", "sent with the move"]),
        show(1, ["There", "sent with the move", "typed here"]),
        show(2, ["sent with the move"]),
      ),
    },
  ),
  define(
    "both texts: one message brings a text that loses and deletes its task",
    inOneMessage([
      typeTask(0, "loses"),
      ...unseenNewer,
      ...deleteThere,
      toThere,
    ]),
    {
      check: all(
        show(0, ["There", "newer"]),
        show(1, ["There", "newer"]),
        show(2, ["newer"]),
      ),
    },
  ),
]
const MOVED_SPOTS = [
  define(
    "both texts: the judge misses one that came in the message that deleted its task",
    inOneMessage([
      typeTask(1, "typed here"),
      typeTask(0, "sent with the move"),
      ...deleteThere,
      toThere,
      sync(0),
    ]),
  ),
  // The text in that message counts for nothing: the account has the one of device 2.
  ...[
    { how: "loses", text: "loses" },
    { how: "is refused", text: makeRefused(1).padEnd(10_001, "x") },
  ].map(({ how, text }) =>
    define(
      `both texts: the judge misses the one of the account when the text sent with the deletion ${how}`,
      inOneMessage([
        typeTask(0, text),
        typeTask(2, "newer"),
        sync(2),
        typeTask(1, "typed here"),
        ...deleteThere,
        toThere,
        sync(0),
      ]),
    ),
  ),
  define(
    "both texts: the judge misses one that came with the deletion and had not seen the other",
    inOneMessage([
      ...unseenNewer,
      typeTask(1, "typed here"),
      ...deleteThere,
      typeTask(0, "sent with the move"),
      toThere,
      sync(0),
    ]),
  ),
].map((one) => ({ bug: "typedHidesOther", one }))

/** A text that one device types hides the one of the account, that it never received. */
const HIDDEN = [
  define(
    "both texts: the judge misses the one of a phone behind that of its copy",
    script(
      [EVENT],
      0,
      [
        add(0),
        type(0, "start"),
        sync(0),
        sync(1),
        sync(2),
        clone(0),
        type(3, "from the copy"),
        type(0, "from the first phone"),
        sync(0),
        remove(2),
        sync(2),
        sync(3),
      ],
      { devices: 3 },
    ),
  ),
  define(
    "both texts: the judge misses a text that a joining brought",
    script(
      [EVENT],
      0,
      [
        add(0),
        type(0, "the same event"),
        clone(0),
        signIn(0),
        sync(0),
        signIn(1),
        sync(1),
        signIn(2),
        sync(2),
        type(3, "joined note", note),
        signIn(3),
        sync(3),
        remove(2),
        sync(2),
        type(1, "typed later", note),
        sync(1),
      ],
      { devices: 3, signedIn: false },
    ),
  ),
  define(
    "both texts: the judge misses one that was typed before the last and won",
    script(
      [EVENT],
      0,
      [
        add(0),
        type(0, "start"),
        sync(0),
        sync(1),
        sync(2),
        sync(3),
        type(0, "typed first, and wins"),
        type(1, "typed later, and loses"),
        sync(1),
        clock(0, -60),
        sync(0),
        remove(2),
        sync(2),
        type(3, "waits"),
        sync(3),
      ],
      { devices: 4 },
    ),
  ),
  define(
    "both texts: the judge misses one that was refused first",
    script(
      [EVENT],
      0,
      [
        add(0),
        type(0, "start"),
        sync(0),
        sync(1),
        sync(2),
        type(0, "unseen"),
        sync(0),
        remove(2),
        sync(2),
        sync(0),
        sync(1),
        { a: "fillAccounts", isFull: true },
        bringBack(0),
        type(0, "refused first"),
        sync(0),
        { a: "fillAccounts", isFull: false },
        bringBack(1),
        sync(1),
        sync(2),
        type(0, "a note", note),
        sync(0),
        type(1, "waits"),
        remove(2),
        sync(2),
        sync(1),
      ],
      { devices: 3 },
    ),
  ),
].map((one) => ({ bug: "typedHidesOther", one }))

/**
 * Device 1 has not heard that the event was deleted, by a student who had seen all of it.
 * What it typed there meanwhile is all that anybody may miss.
 */
const emptied = (
  name: string,
  typed: readonly Action[],
  ...lines: readonly (readonly string[])[]
) =>
  [false, true].map((isDownload) =>
    define(
      `both texts: ${name}, ${isDownload ? "in a full download" : "in a page"}`,
      script([EVENT, TASK], 0, [
        add(0),
        type(0, "Dentist"),
        sync(0),
        sync(1),
        ...(isDownload ? [downgrade(1), sync(1)] : []),
        remove(0),
        sync(0),
        ...(isDownload ? [upgrade(1)] : []),
        ...typed,
        sync(1),
      ]),
      { check: show(1, ...lines) },
    ),
  )
/** Device 0 saw the new task and deleted it, and device 1 never heard that it arrived. */
const emptyAlone = [false, true].map((isDownload) =>
  define(
    `both texts: nobody misses a new task without a text whose answer was lost, ${isDownload ? "in a full download" : "in a page"}`,
    script([EVENT, TASK], 0, [
      ...(isDownload ? [downgrade(1), sync(1)] : []),
      add(1, 1),
      typeTask(1, ""),
      step(1, "loseAnswer"),
      sync(0),
      remove(0, 1),
      sync(0),
      ...(isDownload ? [upgrade(1)] : []),
      sync(1),
    ]),
    { check: show(1) },
  ),
)
const EMPTIED: readonly Case[] = [
  ...emptied("nobody misses a new task without a text, whose event is gone", [
    add(1, 1),
    typeTask(1, ""),
  ]),
  ...emptied(
    "an event with an emptied title is offered with its new task",
    [type(1, ""), add(1, 1), typeTask(1, "kept")],
    ["", "kept"],
  ),
  ...emptyAlone,
]

const left = (d: number): Action => ({ a: "signOut", d, mode: "remove" })
/** Every device has the event, and the server is restored from a backup in between. */
const restoredBetween = (
  name: string,
  before: readonly Action[],
  after: readonly Action[],
  accepts: Case["accepts"] = [],
) => ({
  bug: "typedHidesOther",
  one: define(
    `both texts: the judge misses ${name}`,
    script(
      [EVENT],
      0,
      [
        add(0),
        type(0, "start"),
        sync(0),
        sync(1),
        sync(2),
        sync(3),
        ...before,
        restoreServer,
        ...after,
        type(3, "typed on the last device"),
        sync(3),
      ],
      { devices: 4 },
    ),
    { accepts },
  ),
})
/** Device 0 gives it back to the account, and device 2 deletes the event unseen. */
const givenBack = [
  sync(2),
  sync(3),
  sync(0),
  remove(2),
  sync(2),
  type(1, "typed over it"),
]
const afterBackUp = [backUpServer, type(0, "typed after"), sync(0), sync(1)]
const RESTORED = [
  restoredBetween(
    "one that a restore took and that was given back",
    afterBackUp,
    givenBack,
  ),
  restoredBetween(
    "one that was given back, and the device that typed over it left",
    afterBackUp,
    [...givenBack, left(1)],
    ["removed"],
  ),
  restoredBetween(
    "one of the backup, whose later one was taken by the restore",
    [
      type(0, "in the backup"),
      sync(0),
      sync(1),
      backUpServer,
      type(1, "typed after"),
      sync(1),
    ],
    [left(1), remove(2), sync(2), sync(0), left(0), left(2)],
  ),
]

/** Devices 0 and 1 each bring back the event that device 2 deleted. */
const bothBringBack = [bringBack(1), bringBack(0), sync(1)]
const noted = [
  add(0),
  type(0, "Dentist"),
  type(0, "old note", note),
  sync(0),
  sync(1),
  sync(2),
]
const newNote = [type(0, "new note", note), sync(0)]
const BACK_WITHOUT_NOTE = [
  {
    bug: "clearedHidesText",
    one: define(
      "both texts: the judge misses a note that comes back empty, cleared by who had not seen it",
      script(
        [EVENT],
        0,
        [
          ...noted,
          ...newNote,
          remove(2),
          sync(2),
          clear(1, note),
          sync(1),
          sync(0),
          ...bothBringBack,
        ],
        { devices: 3 },
      ),
    ),
  },
  {
    bug: "downloadLosesNote",
    one: define(
      "both texts: the judge misses a note that comes back empty, after an earlier one was cleared",
      script(
        [EVENT],
        0,
        [
          ...noted,
          clear(0, note),
          sync(0),
          sync(1),
          sync(2),
          ...newNote,
          downgrade(1),
          sync(1),
          remove(2),
          sync(2),
          upgrade(1),
          sync(1),
          sync(0),
          ...bothBringBack,
        ],
        { devices: 3 },
      ),
    ),
  },
]

/** What device 1 gives back after a restore hides the text of device 2 on its screen. */
const TYPED_OVER_REPAIR = define(
  "both texts: one that was hidden by what the device gives back is not replaced by an edit",
  script(
    [EVENT],
    0,
    [
      add(0),
      type(0, "first"),
      sync(0),
      sync(1),
      sync(2),
      backUpServer,
      type(0, "taken"),
      sync(0),
      sync(1),
      restoreServer,
      sync(2),
      type(2, "account"),
      sync(2),
      step(1),
      step(1),
      type(1, "local"),
      remove(1),
      sync(1),
      sync(0),
      sync(2),
    ],
    { devices: 3 },
  ),
  {
    check: all(
      show(0, ["account"], ["taken"]),
      show(1, ["account"]),
      show(2, ["account"]),
    ),
  },
)

/**
 * Seed 82002381 of the lines. Device 1 types over the text that it sent, and brings the
 * newer one back from a line of its own. Device 0 still offers the one it replaced.
 */
const TYPED_OVER_THEN_BACK = define(
  "both texts: the newer one is brought back from a line of its own, and stays",
  script([EVENT, TASK], 0, [
    add(0),
    add(0, 1),
    typeTask(0, "old"),
    add(0, 1),
    { ...typeTask(0, "other"), n: 1 },
    sync(0),
    sync(1),
    remove(1, 1, 1),
    sync(1),
    { ...typeTask(0, "other again"), n: 1 },
    sync(0),
    remove(0),
    typeTask(1, "sent"),
    sync(1),
    bringBack(0),
    typeTask(1, "typed over it"),
    sync(0),
    sync(1),
    bringBack(1),
  ]),
  {
    check: holds(
      "task",
      { text: "old" },
      { text: "other again" },
      { text: "typed over it" },
    ),
  },
)

/**
 * Seed 85000590 of the lines. Device 0 types over a text that it has seen, and the newer
 * one gets a line of its own beside the task that is back. That one is deleted again.
 */
const besideThenDeleted = (name: string, ...last: readonly Action[]) =>
  define(
    `both texts: the newer one has a line of its own, and ${name}`,
    script(
      [EVENT, TASK],
      0,
      [
        add(0),
        add(0, 1),
        sync(0),
        sync(1),
        sync(2),
        typeTask(1, "seen"),
        sync(1),
        sync(0),
        remove(2),
        step(2),
        typeTask(1, "brought back"),
        sync(1),
        bringBack(1),
        sync(1),
        typeTask(0, "typed over it"),
        ...last,
      ],
      { devices: 3 },
    ),
  )
const BESIDE_THEN_DELETED = [
  besideThenDeleted("the task that is back is deleted", remove(1, 1)),
  besideThenDeleted("the event that is back is deleted", sync(0), remove(0)),
]

/** Without a check of their own: the rules of the judge find the bug. */
export const BOTH_TEXTS_SPOTS = [
  { bug: "typedSawHidden", one: TYPED_OVER_REPAIR },
  {
    bug: "typedHidesOther",
    one: define(
      "both texts: the judge misses the one that was never received",
      onThree([
        ...deletedUnseen(1, typeTask(0, "newer")),
        typeTask(1, "typed here"),
      ]),
    ),
  },
  {
    bug: "otherHidesTyped",
    one: define(
      "both texts: the judge misses the one typed here, before the other one",
      onThree([
        typeTask(1, "typed here"),
        ...deletedUnseen(1, typeTask(0, "newer")),
      ]),
    ),
  },
  {
    bug: "typedHidesDownload",
    one: define(
      "both texts: the judge misses it after a full download",
      onThree(beforeDownload),
    ),
  },
  {
    bug: "clearedHidesText",
    one: define(
      "both texts: the judge misses a note behind a cleared one",
      onThree(clearedBeforeDownload),
    ),
  },
  ...HIDDEN,
  ...MOVED_SPOTS,
  ...RESTORED,
  ...BACK_WITHOUT_NOTE,
]

/** The text of the account comes while one typed here waits, and it is typed again. */
const accountText = [type(0, "account"), sync(0)]
const TYPED_TWICE: readonly Case[] = [
  three(
    "one that a first edit hid is not replaced by a second one",
    [
      ...accountText,
      typeDuringAnswer(1, "local 1"),
      type(1, "local 2"),
      remove(2),
      sync(2),
    ],
    all(show(1, ["account", "old"], ["local 2"]), show(0, ["account", "old"])),
  ),
  three(
    "one that a refused edit hid is not replaced by its correction",
    [
      tooLong(1),
      sync(1),
      ...accountText,
      sync(1),
      type(1, "local 2"),
      remove(2),
      sync(2),
    ],
    all(show(1, ["account", "old"], ["local 2"]), show(0, ["account", "old"])),
  ),
  three(
    "one that a first edit hid in a full download is not replaced by a second one",
    [
      downgrade(1),
      sync(1),
      ...accountText,
      type(1, "local 1"),
      upgrade(1),
      typeDuringAnswer(1, "local 2"),
      type(1, "local 3"),
      remove(2),
      sync(2),
    ],
    all(show(1, ["account", "old"], ["local 3"]), show(0, ["account", "old"])),
  ),
  three(
    "one that two edits hid is offered everywhere when the same device deletes the item",
    [
      ...accountText,
      typeDuringAnswer(1, "local 1"),
      type(1, "local 2"),
      remove(1),
    ],
    all(
      show(0, ["account", "old"]),
      show(1, ["account", "old"]),
      show(2, ["account", "old"]),
    ),
  ),
  three(
    "one that was received before two edits is replaced by them",
    [
      ...accountText,
      sync(1),
      type(1, "local 1"),
      type(1, "local 2"),
      remove(2),
      sync(2),
    ],
    all(show(1, ["local 2", "old"]), show(0, ["account", "old"])),
  ),
]

/** A restore brings a text back, and the device that deletes the item saw it replaced. */
const SEEN_REPLACED: readonly Case[] = [
  { about: "typed itself", by: 0 },
  { about: "received", by: 1 },
].map(({ about, by }) =>
  three(
    `a device deletes a text that it had ${about}, and that a restore brings back`,
    [
      type(by, "first"),
      sync(by),
      sync(0),
      sync(1),
      sync(2),
      backUpServer,
      type(1, "second"),
      sync(1),
      sync(0),
      type(1, "third"),
      restoreServer,
      remove(0),
      sync(0),
      sync(1),
    ],
    all(show(0), show(1, ["third", "old"])),
  ),
)

/** The joining sends the text again without a time, and the student saw it there. */
const JOINED_THEN_DELETED = define(
  "both texts: a device joins again after a restore, types twice over a text that it brought, and deletes the item",
  script(
    [EVENT],
    1,
    [
      signIn(0),
      sync(0),
      signIn(1),
      restoreServer,
      signIn(1),
      sync(1),
      type(1, "one"),
      type(1, "two"),
      remove(1),
    ],
    { signedIn: false },
  ),
  { check: all(show(0), show(1)) },
)

/** The account took the text of device 1, which never heard it, in place of the first. */
const ANSWER_LOST = three(
  "a device deletes the item while its text is on its way, and the answer is lost",
  [
    type(0, "first"),
    type(1, "second"),
    sync(0),
    { ...removeDuring(1), fate: "loseAnswer" },
    type(0, "third"),
    sync(1),
    sync(0),
  ],
  all(show(0, ["third", "old"]), show(1)),
)

export const BOTH_TEXTS: readonly Case[] = [
  ...TYPED_TWICE,
  ...SEEN_REPLACED,
  ANSWER_LOST,
  JOINED_THEN_DELETED,
  TYPED_OVER_THEN_BACK,
  ...BESIDE_THEN_DELETED,
  ...BOTH_TEXTS_SPOTS.map(({ one }) => one),
  ...TASKS,
  ...EVENTS,
  ...CLEARED,
  ...MOVED,
  ...EMPTIED,
  browserLeft("then a text", [toThere, typeTask(0, "older")]),
  browserLeft("after a deletion and a text", [
    remove(0, 0, OTHER),
    typeTask(0, "older"),
    toThere,
  ]),
]
