import type { Fields } from "../../../src/sync/contract"
import {
  add,
  all,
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
  script,
  signIn,
  sync,
  TASK,
  type,
  upgrade,
} from "./cases"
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

/** Without a check of their own: the rules of the judge find the bug. */
export const BOTH_TEXTS_SPOTS = [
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
]

export const BOTH_TEXTS: readonly Case[] = [
  ...BOTH_TEXTS_SPOTS.map(({ one }) => one),
  ...TASKS,
  ...EVENTS,
  ...CLEARED,
  browserLeft("then a text", [toThere, typeTask(0, "older")]),
  browserLeft("after a deletion and a text", [
    remove(0, 0, OTHER),
    typeTask(0, "older"),
    toThere,
  ]),
]
