import type { AnyChange } from "../../../src/sync/contract"
import {
  add,
  all,
  backUpServer,
  bringBack,
  canRead,
  type Case,
  color,
  clock,
  define,
  holds,
  demand,
  edit,
  ends,
  EVENT,
  hasTitle,
  lines,
  note,
  offers,
  offersNothing,
  remove,
  restoreServer,
  script,
  signIn,
  signOut,
  step,
  sync,
  TASK,
  title,
  type,
  wait,
} from "./cases"
import { closeLine, erase, typeTask } from "./lineCases"
import { bothBringBack, hasNoLine, opensAfter } from "./lineEndCases"
import type { Action, Script } from "./script"
import { SERIES } from "./series"
import { toText } from "./toText"
import type { End } from "./world"

// A line remembers that its text was brought back, and is in no list until the
// account answers. Device 1 gave the account "v1" first in most of these.

const closeOffer = (d: number): Action => ({ a: "closeOffer", d, n: 0 })
const bringClosedBack = (d: number): Action => ({
  a: "restoreOffer",
  d,
  n: 0,
  closed: true,
})
/** The text is on no screen of this device and in no line. The student did it. */
const hasNoTextOf =
  (d: number, text: string) =>
  ({ devices }: End): void => {
    const { offers: found = [], records = [] } = devices[d] ?? {}
    demand(
      !JSON.stringify([found, records]).includes(text),
      `device ${d} to have no ${text}`,
      {
        found,
        records,
      },
    )
  }
/** A text on the screen, and its line in no list. */
const waitsHidden =
  (d: number, text: string) =>
  ({ devices }: End): void => {
    const { offers: found = [], records = [] } = devices[d] ?? {}
    demand(
      found.length === 1 && found[0]?.closed === true && found[0].restored,
      `one line on device ${d}, marked as restored`,
      found,
    )
    demand(
      JSON.stringify(records).includes(text),
      `${text} on the screen of device ${d}`,
      records,
    )
  }

/** The task is in the account, and names an event that is there too. */
const hasTaskOfItsEvent = ({ accounts: [account = []] }: End): void => {
  const events = account.map(({ record }) => ({ personalEvent: record }))
  const tasks = account.filter(({ kind }) => kind === "task")
  demand(
    tasks.length === 1 &&
      events.some(
        (one) => JSON.stringify(one) === JSON.stringify(tasks[0]?.fields.owner),
      ),
    "one task, of an event of the account",
    account,
  )
}

const twoTasks = (page: number, ...last: readonly Action[]) =>
  script(
    [EVENT, TASK],
    0,
    [
      add(0),
      add(0, 1),
      add(0, 1),
      sync(0),
      sync(1),
      typeTask(0, "v1"),
      sync(0),
      remove(1),
      sync(1),
      typeTask(0, "typed"),
      sync(0),
      bringBack(1),
      sync(1),
      bringBack(0),
      ...last,
    ],
    { page },
  )
const PARTS: readonly Case[] = [
  define(
    "restored line: one text of three loses, and the account takes the others",
    twoTasks(1, sync(0)),
    { check: offers(0, "task", 0, "typed") },
  ),
  define(
    "restored line: one text of three loses, and the others wait for another page",
    twoTasks(1, ...Array.from({ length: 6 }, () => step(0)), signOut(0)),
    {
      check: all(offers(0, "task", 0, "typed"), ({ devices }) => {
        const found = devices[0]?.offers.filter((one) => one.restored) ?? []
        // Nothing waits any more in a longer page.
        demand(
          found.length <= 1 && !JSON.stringify(found).includes("typed"),
          "the rest of the line, without the text that lost",
          found,
        )
      }),
    },
  ),
]

/** Device 0 asks for "typed", and has not sent it yet. */
const asksFor = (...last: readonly Action[]) =>
  script([EVENT], 1, [
    type(0, "v1"),
    sync(0),
    remove(1),
    sync(1),
    type(0, "typed"),
    sync(0),
    bringBack(1),
    sync(1),
    bringBack(0),
    ...last,
  ])
const CHANGED: readonly Case[] = [
  define(
    "restored line: a task comes back from a closed line, in the event that it had",
    script(
      [EVENT, TASK],
      0,
      [
        add(0),
        add(0, 1),
        sync(0),
        sync(1),
        typeTask(0, "typed"),
        sync(0),
        remove(1, 1),
        sync(1),
        closeOffer(1),
        bringClosedBack(1),
        sync(1),
        sync(0),
      ],
      { page: 10 },
    ),
    {
      check: ({ accounts: [account = []] }) => {
        const event = account.find(({ kind }) => kind === "personalEvent")
        const task = account.find(({ fields }) => fields.text === "typed")
        demand(
          JSON.stringify(task?.fields.owner) ===
            JSON.stringify({ personalEvent: event?.record }),
          "the task in its event",
          account,
        )
      },
    },
  ),
  define(
    "restored line: the student deletes the item before the answer",
    asksFor(remove(0), sync(0)),
    // The deletion takes "v1" along, which device 0 never showed.
    { check: all(hasNoTextOf(0, "typed"), lines(0, "v1")) },
  ),
  define(
    "restored line: the student rewrites the text before the answer",
    asksFor(type(0, "written again"), sync(0)),
    {
      check: all(
        hasNoLine(0),
        hasNoTextOf(0, "typed"),
        hasTitle("personalEvent", "written again"),
      ),
    },
  ),
  define(
    "restored line: the student rewrites the note only, and the title loses",
    script([EVENT], 1, [
      type(0, "v1"),
      sync(0),
      remove(1),
      sync(1),
      type(0, "typed"),
      type(0, "note 1", note),
      sync(0),
      bringBack(1),
      sync(1),
      bringBack(0),
      type(0, "note 2", note),
      sync(0),
    ]),
    { check: all(lines(0, "typed"), hasTitle("personalEvent", "v1")) },
  ),
  define(
    "restored line: the student adds a note, and removes the data of this device",
    script(
      [EVENT],
      0,
      [
        add(0),
        sync(0),
        sync(1),
        type(0, "typed"),
        sync(0),
        remove(1),
        sync(1),
        sync(0),
        bringBack(0),
        type(0, "a note", note),
        erase(0),
      ],
      { page: 10 },
    ),
    { check: hasNoLine(0) },
  ),
  define(
    // The deletion was first. It wins, and the text is offered.
    // The real server leaves the change that has no room, so this is for the model only.
    "restored line: the student had just deleted the item that the text goes to",
    script(
      [TASK],
      0,
      [
        add(0),
        sync(0),
        sync(1),
        type(0, "v1"),
        sync(0),
        remove(1),
        sync(1),
        bringBack(1),
        sync(1),
        type(0, "typed"),
        sync(0),
        remove(0),
        bringClosedBack(0),
        sync(0),
      ],
      { page: 1, isSpread: true },
    ),
    { check: offers(0, "task", 0, "typed") },
  ),
]

/**
 * Both devices bring a task back. The account is full when device 0 sends it, and has
 * room when device 1 does.
 */
const whileFull = (here: readonly Action[], there: readonly Action[]): Script =>
  script([EVENT, TASK], 2, [
    typeTask(0, "wanted"),
    sync(0),
    remove(1, 1),
    sync(1),
    sync(0),
    { a: "fillAccounts", isFull: true },
    bringBack(0),
    ...here,
    sync(0),
    { a: "fillAccounts", isFull: false },
    bringBack(1),
    ...there,
    sync(1),
    sync(0),
  ])
const [rule, seriesTitle] = [0, 1]
/**
 * One event with this title and the rule that this device typed. After the request whose
 * creation was refused, the device sent every value once, not only some.
 */
const isWholeSeries =
  (text: string, device: number) =>
  (end: End): void => {
    const requests = end.requests
      .filter((one) => one.device === device)
      .map(({ request }): readonly AnyChange[] => request.changes)
    const isBack = ({ at, set }: AnyChange) => at === null && set?.repeat
    const place = requests.findIndex((changes) => changes.some(isBack))
    const [first = [], ...later] = requests.slice(Math.max(place, 0))
    const creation = Object.keys(first.find(isBack)?.set ?? {})
    const sent = later.flat().flatMap(({ set = {} }) => Object.keys(set))
    demand(
      creation.includes("repeat") &&
        toText(creation.toSorted()) === toText(sent.toSorted()),
      "every value of the refused creation to be sent once more",
      { creation, sent },
    )
    const typed = first.find(({ at, set }) => at !== null && set?.repeat)
    holds("personalEvent", {
      title: text,
      repeat: typed?.set?.repeat ?? null,
    })(end)
  }
const REFUSED: readonly Case[] = [
  define(
    "restored line: refused, sent again with a change, and it loses",
    script([EVENT], 1, [
      type(0, "v1"),
      sync(0),
      remove(1),
      sync(1),
      type(0, "typed"),
      sync(0),
      bringBack(0),
      { a: "fillAccounts", isFull: true },
      sync(0),
      { a: "fillAccounts", isFull: false },
      bringBack(1),
      sync(1),
      edit(0, color),
      sync(0),
    ]),
    { check: all(lines(0, "typed"), hasTitle("personalEvent", "v1")) },
  ),
  define(
    "restored line: a full account refuses the task with a later text, and has it from another device",
    whileFull([typeTask(0, "typed")], []),
    { check: all(ends("task", "typed", "text"), offersNothing(0, 1)) },
  ),
  define(
    "restored line: a full account refuses the task, and has it from another device with a later text",
    whileFull([], [typeTask(1, "later")]),
    { check: all(ends("task", "later", "text"), lines(0, "wanted")) },
  ),
  define(
    // Each value has its own time, and none is left behind: the rule of device 0, the
    // later title of device 1.
    "restored line: a full account refuses a series with another rule, and has it from another device with a later title",
    script([SERIES], 1, [
      type(0, "v1", seriesTitle),
      sync(0),
      remove(1),
      sync(1),
      sync(0),
      { a: "fillAccounts", isFull: true },
      bringBack(0),
      edit(0, rule),
      sync(0),
      { a: "fillAccounts", isFull: false },
      bringBack(1),
      type(1, "later", seriesTitle),
      sync(1),
      sync(0),
    ]),
    { check: all(isWholeSeries("later", 0), lines(0, "v1")) },
  ),
]

const LATER: readonly Case[] = [
  define(
    "restored line: brought back on day 29, and sent on day 31, when it loses",
    bothBringBack(wait(29 * 24), bringBack(0), ...opensAfter(0, 2), sync(0)),
    { check: lines(0, "typed") },
  ),
  define(
    "restored line: signed out with the data kept, it is in no list",
    asksFor(signOut(0)),
    {
      check: waitsHidden(0, "typed"),
    },
  ),
  define(
    "restored line: the student signs in again, and the text loses then",
    asksFor(signOut(0), signIn(0), sync(0)),
    { check: lines(0, "typed") },
  ),
]

/** The task joins the line of an event. */
const JOINED: readonly Case[] = [
  define("restored line: its event is deleted with another text of the task", {
    ...script(
      [EVENT, TASK],
      1,
      [
        add(0),
        add(0, 1),
        sync(0),
        sync(1),
        sync(2),
        edit(0, title, 1),
        sync(0),
        { a: "delete", d: 2, kind: 1, n: 0 },
        sync(2),
        edit(1, title, 1, 2),
        sync(1),
        bringBack(1),
        sync(1),
        { a: "delete", d: 0, kind: 0, n: 0 },
        sync(0),
        sync(2),
        bringBack(2),
      ],
      { page: 1000 },
    ),
    devices: 3,
  }),
]

/**
 * Device 1 gave the account "v1". Device 0 has the line of "typed" with a note,
 * and an edit of another item to send first.
 */
const losesLater = (...last: readonly Action[]) =>
  script(
    [EVENT],
    0,
    [
      add(0),
      add(0, 0, 1),
      sync(0),
      sync(1),
      type(0, "v1"),
      sync(0),
      remove(1),
      sync(1),
      type(0, "typed"),
      type(0, "a note", note),
      sync(0),
      bringBack(1),
      sync(1),
      ...last,
    ],
    { page: 1, isSpread: true },
  )
const editOther: Action = { ...type(0, "other"), n: 0 }
/** Answered, and the page with the text that stays has not come. */
const isOnItsWay = [editOther, bringBack(0), step(0), step(0)]
/** Device 1 brings a closed text back, and its data goes before the account answers. */
const leavesWithClosed: readonly Action[] = [
  bringClosedBack(1),
  { a: "signOut", d: 1, mode: "remove", online: false },
]
const LEAVING: readonly Case[] = [
  define(
    "restored line: the student leaves without the task of another line, which is closed",
    script([EVENT, TASK], 0, [
      add(0),
      { ...type(0, "asked"), n: 0 },
      add(0),
      { ...type(0, "another event"), n: 1 },
      add(0, 1, 1),
      typeTask(0, "of the other event"),
      sync(0),
      sync(1),
      type(0, "a note", note),
      sync(0),
      remove(1),
      sync(1),
      sync(0),
      bringBack(0),
      sync(0),
      { ...type(0, "other"), n: 1 },
      sync(0),
      sync(1),
      typeTask(0, "typed in the task"),
      sync(0),
      remove(1, 1),
      sync(1),
      closeOffer(1),
      ...leavesWithClosed,
    ]),
  ),
  define(
    "restored line: the student leaves with an event and its task on their way",
    script([EVENT, TASK], 0, [
      add(0),
      { ...type(0, "asked"), n: 0 },
      add(0, 1),
      typeTask(0, "task"),
      sync(0),
      sync(1),
      typeTask(0, "typed in the task"),
      sync(0),
      remove(1),
      sync(1),
      sync(0),
      bringBack(0),
      sync(0),
      { ...type(0, "other"), n: 0 },
      typeTask(0, "other task"),
      sync(0),
      sync(1),
      ...leavesWithClosed,
    ]),
  ),
]
/** Devices 0 and 2 type the same words over "v1", which device 1 had never seen. */
const sameWords = (...received: readonly Action[]) =>
  script(
    [EVENT],
    0,
    [
      add(0),
      sync(0),
      sync(1),
      sync(2),
      type(0, "v1"),
      sync(0),
      ...received,
      remove(1),
      sync(1),
      type(0, "typed"),
      sync(0),
      type(2, "typed"),
      sync(2),
      bringBack(1),
      sync(1),
      sync(0),
      sync(2),
      bringClosedBack(0),
      bringClosedBack(2),
      { ...type(2, "changed"), n: 1 },
      sync(2),
      ...opensAfter(0, 31),
      sync(0),
    ],
    { devices: 3 },
  )

const PAGES: readonly Case[] = [
  define(
    // The phone has the text in a line, and the older one on its screen for a page.
    "restored line: its event is gone, and the deletion of the task comes a page later",
    script(
      [EVENT, TASK],
      2,
      [
        type(0, "earlier"),
        typeTask(0, "v1"),
        sync(0),
        remove(1),
        sync(1),
        sync(0),
        bringBack(0),
        sync(0),
        type(0, "later"),
        sync(0),
        bringBack(1),
        step(1),
        remove(0),
        step(0),
        typeTask(1, "v2"),
        sync(1),
      ],
      { page: 1, isSpread: true },
    ),
    { check: offers(1, "personalEvent", 1, "v2") },
  ),
  define(
    "restored line: the account takes the note, and its own title comes a page later",
    losesLater(editOther, bringBack(0), sync(0)),
    { check: all(lines(0, "typed"), hasTitle("personalEvent", "v1")) },
  ),
  define(
    "restored line: the app starts again on day 30, before the last page",
    losesLater(wait(29 * 24), ...isOnItsWay, ...opensAfter(0, 2), sync(0)),
    { check: lines(0, "typed") },
  ),
  define(
    // Device 2 typed the same words, and its line gives them the same id.
    "restored line: a text beside another one waits for more than 30 days",
    sameWords(sync(2)),
    { check: canRead(0, "typed") },
  ),
  define(
    "restored line: device 2 never received the text beside its own, and nobody loses one",
    sameWords(),
    {
      check: all(
        holds("personalEvent", { title: "changed" }, { title: "typed" }),
        offersNothing(0, 1, 2),
      ),
    },
  ),
  define(
    "restored line: the task loses at once, and its event a page later",
    script(
      [EVENT, TASK],
      0,
      [
        add(0),
        add(0, 1),
        add(0, 0, 1),
        sync(0),
        sync(1),
        type(0, "v1"),
        typeTask(0, "v1 of the task"),
        sync(0),
        remove(1),
        sync(1),
        type(0, "typed"),
        type(0, "a note", note),
        typeTask(0, "typed in the task"),
        sync(0),
        bringBack(1),
        sync(1),
        editOther,
        bringBack(0),
        sync(0),
      ],
      { page: 1, isSpread: true },
    ),
    {
      check: lines(0, "typed", "typed in the task"),
    },
  ),
]

const DELETED_FIRST: readonly Case[] = [
  define(
    // The deletion was first, and goes first. It takes nothing typed later.
    "restored line: a text is typed over the one that comes back after a deletion",
    script(
      [TASK],
      0,
      [
        add(0),
        sync(0),
        sync(1),
        type(0, "v1"),
        sync(0),
        remove(1),
        sync(1),
        type(0, "typed"),
        sync(0),
        bringBack(1),
        sync(1),
        sync(0),
        remove(0),
        bringClosedBack(0),
        type(0, "brand new"),
        sync(0),
      ],
      { page: 10 },
    ),
    { check: offers(0, "task", 0, "brand new") },
  ),
]

/** Device 0 has the line of a text that the account had. A restore took it away. */
const ACCOUNT_GONE = [
  add(0),
  signIn(0),
  sync(0),
  signIn(1),
  type(0, "typed"),
  sync(0),
  remove(1),
  sync(1),
  sync(0),
  restoreServer,
]

/**
 * The account is gone, and device 1 starts it again with the same event, changed.
 * Device 0 brings its own event back, and the join puts the two together. When it
 * has an older copy, this join sets nothing aside: the sheet says so.
 */
export const joinsChanged = (
  changes: readonly Action[],
  { hasOlderCopy = false, kind = EVENT } = {},
) => {
  // An event that repeats has its rule before its title, and no note here.
  const isSeries = kind === SERIES
  const name = isSeries ? 1 : title
  return script(
    [kind],
    0,
    [
      ...(hasOlderCopy
        ? [
            signIn(1),
            sync(1),
            add(0),
            type(0, "set aside", name),
            signIn(0, 0, "doNotAdd"),
            add(0),
            sync(0),
            sync(1),
          ]
        : [add(0), signIn(0), sync(0), signIn(1)]),
      type(0, "Dentist", name),
      ...(isSeries ? [] : [type(0, "a note", note)]),
      sync(0),
      remove(1),
      sync(1),
      sync(0),
      restoreServer,
      { a: "undo", d: 1 },
      type(1, "Dentist", name),
      ...changes,
      signIn(1),
      sync(1),
      bringBack(0),
      signIn(0),
      sync(0),
    ],
    { signedIn: false },
  )
}
export const otherColor = [edit(1, color)]
export const emptyNote = [type(1, "a note", note), type(1, "", note)]
/** Of an event that repeats. */
const otherRule = [edit(1, 0)]
const noRule: readonly Action[] = [
  { a: "clear", d: 1, kind: 0, n: 0, field: 0 },
]
const otherSeriesColor = [edit(1, 2)]

/** Device 1 deletes a task unseen, and the text of that task is in a line on it. */
const withTwoTasks = [add(0, 1), add(0, 1), sync(0), sync(1)]
const lineOfOne = [
  typeTask(0, "a line on device 1"),
  sync(0),
  remove(1, 1),
  sync(1),
  sync(0),
  sync(2),
]
const lineOnDevice1: readonly Action[] = [...withTwoTasks, ...lineOfOne]

/**
 * Device 1 deletes an event and brings it back, while two devices type in its task.
 * Device 2 hears of the deletion and of the event that is back in one answer.
 */
export const typedWhileBroughtBack = (
  kept: string,
  last: string,
  ...before: readonly Action[]
): Script =>
  script(
    [EVENT, TASK],
    1,
    [
      ...before,
      ...lineOnDevice1,
      remove(1),
      typeTask(2, kept),
      typeTask(0, last),
      bringBack(1),
    ],
    { devices: 3 },
  )
/** The same, but device 2 has received the last text, and types over it. */
const typesOverLast = (last: string): readonly Action[] => [
  ...lineOfOne,
  typeTask(0, last),
  sync(0),
  sync(2),
  remove(1),
  typeTask(2, "typed over it"),
  bringBack(1),
]
export const typedOverLast: Script = script(
  [EVENT, TASK],
  1,
  [...withTwoTasks, ...typesOverLast("typed last")],
  { devices: 3 },
)
const allSync = [sync(0), sync(1), sync(2)]
/** All of it twice, after a restore. The student closed the line the first time only. */
export const typedOverLastTwice: Script = script(
  [EVENT, TASK],
  1,
  [
    ...withTwoTasks,
    sync(2),
    backUpServer,
    ...typesOverLast("typed last"),
    sync(1),
    sync(2),
    closeLine(2),
    wait(31 * 24),
    ...allSync,
    restoreServer,
    ...[0, 1, 2].map((d): Action => ({ a: "wipe", d })),
    ...allSync,
    ...typesOverLast("typed last again"),
    sync(1),
    sync(2),
    sync(2),
  ],
  { devices: 3 },
)

/**
 * A text beside the item that is back has a line of its own (design.md). Device 2 never
 * received the last one: it offers both, in the line of their event.
 */
const besideWhatIsBack = all(
  offers(2, "personalEvent", 3, "typed first", "typed last"),
  lines(0, "typed last"),
)
const BESIDE: readonly Case[] = [
  define(
    "restored line: the student closes the line beside the event that is back",
    script(
      [EVENT, TASK],
      1,
      [
        ...lineOnDevice1,
        remove(1),
        type(2, "sent"),
        sync(2),
        type(2, "typed over it"),
        bringBack(1),
        sync(1),
        sync(2),
        closeLine(2),
      ],
      { devices: 3 },
    ),
    { check: offersNothing(2) },
  ),
  define(
    "restored line: each device offers what it typed, beside the event that is back",
    typedWhileBroughtBack("typed first", "typed last"),
    { check: besideWhatIsBack },
  ),
  define(
    "restored line: the same, and the clock of device 2 is 60 minutes behind",
    typedWhileBroughtBack("typed first", "typed last", clock(2, -60)),
    { check: besideWhatIsBack },
  ),
]

/**
 * Device 0 offers a task that was deleted, and its event meets the one of the account.
 * Whatever the student answers, the task goes back to that one.
 */
const OFFERED_TASKS: readonly Case[] = (["add", "doNotAdd"] as const).map(
  (choice) =>
    define(
      `restored line: the event of an offered task meets another one, then ${choice}`,
      script(
        [EVENT, TASK],
        0,
        [
          add(0),
          signIn(0),
          sync(0),
          signIn(1),
          add(0, 1),
          sync(0),
          sync(1),
          typeTask(0, "typed"),
          sync(0),
          remove(1, 1),
          sync(1),
          sync(0),
          restoreServer,
          remove(1),
          { a: "undo", d: 1 },
          signIn(1),
          sync(1),
          // Without it nothing is asked, and nothing can be refused.
          add(0),
          signIn(0, 0, choice),
          sync(0),
          bringBack(0),
          sync(0),
        ],
        { signedIn: false },
      ),
      { check: hasTaskOfItsEvent },
    ),
)

/** Nothing is asked of the end: the rules alone must see what goes wrong. */
const JUDGED: readonly Case[] = [
  define(
    "restored line: the join finds the same event in another color",
    joinsChanged(otherColor),
  ),
  define(
    "restored line: the join finds the same event with an emptied note",
    joinsChanged(emptyNote),
  ),
  define(
    "restored line: another color, and an older copy is set aside",
    joinsChanged(otherColor, { hasOlderCopy: true }),
  ),
  define(
    "restored line: an emptied note, and an older copy is set aside",
    joinsChanged(emptyNote, { hasOlderCopy: true }),
  ),
  // The one that comes back begins its family again, so it is the same event as the other
  // one, unless their dates differ.
  ...[
    { name: "with another rule", changes: otherRule, events: [{}, {}] },
    { name: "that repeats no more", changes: noRule, events: [{}, {}] },
    { name: "in another color", changes: otherSeriesColor, events: [{}] },
  ].flatMap(({ name, changes, events }) => [
    define(
      `restored line: a series comes back beside one ${name}`,
      joinsChanged(changes, { kind: SERIES }),
      { check: holds("personalEvent", ...events) },
    ),
    define(
      `restored line: a series comes back beside one ${name}, and an older copy`,
      joinsChanged(changes, { kind: SERIES, hasOlderCopy: true }),
      { check: holds("personalEvent", ...events) },
    ),
  ]),
  define(
    // Seed 4454 of the offers. The text is in what was set aside.
    "restored line: the account is gone, and the student adds nothing to the new one",
    script(
      [EVENT],
      1,
      [
        add(0),
        signIn(0),
        signIn(1),
        step(0, "twice"),
        sync(1),
        type(0, "a note", note),
        remove(1),
        sync(1),
        sync(0),
        restoreServer,
        bringBack(0),
        signIn(0, 0, "doNotAdd"),
        { a: "restoreServer", back: 3 },
      ],
      { signedIn: false },
    ),
  ),
  define(
    // The item still waits on the screen after 30 days, and its line with it. Only
    // the rule of the join sees an engine that loses the item then.
    "restored line: the session ends after 30 days, and the account is gone",
    script(
      [TASK],
      0,
      [
        ...ACCOUNT_GONE,
        bringBack(0),
        wait(31 * 24),
        { a: "signOut", d: 0, mode: "ended" },
        signIn(0),
      ],
      { signedIn: false },
    ),
  ),
  define(
    // Seed 9615 of the offers. The damage took the text, and the join its line.
    "restored line: the items are damaged, and the account is gone",
    script(
      [TASK],
      0,
      [...ACCOUNT_GONE, bringBack(0), { a: "wipe", d: 0 }, signIn(0)],
      {
        signedIn: false,
      },
    ),
  ),
  define(
    "restored line: the item is deleted again before anything was sent",
    script(
      [EVENT],
      0,
      [
        add(0),
        sync(0),
        sync(1),
        type(0, "v1"),
        sync(0),
        remove(1),
        sync(1),
        sync(0),
        bringBack(1),
        bringBack(0),
        remove(0),
        sync(1),
        sync(0),
      ],
      { page: 10 },
    ),
  ),
  define(
    // Seed 23295 of the lines. The account had the text, under its second new id.
    "restored line: a text comes back twice, and another device rewrites it",
    script(
      [EVENT, TASK],
      1,
      [
        add(0),
        add(0, 1),
        sync(0),
        sync(1),
        type(0, "v1"),
        sync(0),
        remove(1),
        sync(1),
        type(0, "v2"),
        step(0),
        bringBack(0, 2),
        remove(0, 1),
        sync(0),
        sync(1),
        bringBack(1),
        sync(1),
        sync(2),
        bringBack(2),
        bringClosedBack(2),
        sync(2),
        bringBack(1),
        sync(1),
        type(0, "a note", note),
        sync(0),
        typeTask(0, "rewritten"),
        bringClosedBack(1),
      ],
      { devices: 3, page: 2 },
    ),
  ),
  define(
    // Seed 20492 of the lines. Device 2 has "typed later" in the line of the event.
    // The real server leaves the change that has no room, so this is for the model only.
    "restored line: typed over, and its event is gone while the task is elsewhere",
    script(
      [EVENT, TASK],
      1,
      [
        add(0),
        add(0, 1),
        sync(0),
        sync(1),
        typeTask(0, "v1"),
        sync(0),
        remove(1, 1),
        sync(1),
        remove(1),
        step(2),
        type(2, "a note", note),
        { ...type(0, "v1 of the event"), n: 2 },
        sync(0),
        sync(1),
        bringBack(2, 1),
        bringBack(1),
        bringBack(1, 2),
        typeTask(2, "typed later"),
      ],
      { devices: 3, page: 2, isSpread: true },
    ),
  ),
  define(
    "restored line: a closed line, that nobody brought back, and a sign-out",
    script(
      [EVENT],
      0,
      [
        add(0),
        sync(0),
        sync(1),
        type(0, "only in the closed line"),
        sync(0),
        remove(1),
        sync(1),
        sync(0),
        closeOffer(0),
        sync(0),
        { a: "signOut", d: 0, mode: "remove" },
      ],
      { page: 10 },
    ),
  ),
  define(
    "restored line: an event comes back with the line of its task, and loses",
    script(
      [EVENT, TASK],
      0,
      [
        add(0),
        add(0, 1),
        sync(0),
        sync(1),
        sync(2),
        typeTask(1, "v1 of the task"),
        sync(1),
        remove(2, 1),
        sync(2),
        sync(1),
        typeTask(0, "v2 of the task"),
        sync(0),
        closeOffer(0),
        type(1, "v1"),
        sync(1),
        remove(2),
        sync(2),
        sync(1),
        type(0, "v2"),
        sync(0),
        closeOffer(0),
        bringBack(1),
        sync(1),
        bringClosedBack(0),
        sync(0),
      ],
      { devices: 3, page: 10 },
    ),
  ),
  define(
    // Seed 99801726 of the lines. In pages of 2, device 1 brings the event back
    // before it has the last version of the task: the event then holds it twice.
    "restored line: two devices bring the event back, and its task may be there twice",
    script(
      [EVENT, TASK],
      0,
      [
        add(0),
        add(0, 1),
        add(0, 1),
        sync(0),
        sync(1),
        typeTask(0, "typed"),
        sync(0),
        remove(1, 1),
        sync(1),
        sync(0),
        remove(1, 1),
        bringBack(1),
        remove(0),
        step(0),
        step(1),
        bringBack(1),
      ],
      { devices: 3, page: 2 },
    ),
  ),
]

export const RESTORED_LINE_CASES: readonly Case[] = [
  ...PARTS,
  ...CHANGED,
  ...REFUSED,
  ...LATER,
  ...JOINED,
  ...LEAVING,
  ...PAGES,
  ...DELETED_FIRST,
  ...BESIDE,
  ...OFFERED_TASKS,
  ...JUDGED,
]
