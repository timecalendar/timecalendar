import {
  add,
  all,
  backUpServer,
  bringBack,
  canRead,
  type Case,
  clock,
  clone,
  color,
  define,
  demand,
  downgrade,
  edit,
  EVENT,
  holds,
  note,
  offers,
  offersNothing,
  remove,
  restoreServer,
  script,
  signIn,
  signOut,
  step,
  SUBJECT,
  sync,
  TASK,
  title,
  type,
  wait,
} from "./cases"
import type { Action } from "./script"
import type { End } from "./world"

// Scripts of the third review: an earlier text of a task stays when its line
// joins another one, and a line holds the values of one text only.

/** The first task of an event. */
export const typeTask = (d: number, value: string) => type(d, value, title, 1)
export const closeLine = (d: number): Action => ({ a: "closeOffer", d, n: 0 })
/**
 * Device 1 deletes an event with the task that it had brought back there. Its text
 * was never sent, and device 0 has brought the same task back alone.
 */
export const deletedUnsent = (...after: readonly Action[]) =>
  deletedAfter([typeTask(1, "10")], ...after)
const deletedAfter = (typed: readonly Action[], ...after: readonly Action[]) =>
  script([EVENT, TASK], 2, [
    typeTask(0, "9"),
    sync(0),
    { a: "delete", d: 1, kind: 1, n: 0 },
    sync(1),
    { a: "closeOffer", d: 1, n: 0 },
    { a: "restoreOffer", d: 1, n: 0, closed: true },
    remove(0),
    sync(0),
    bringBack(0),
    ...typed,
    remove(1),
    ...after,
  ])
/** The same, and the account was full when device 1 sent the task. */
export const fullForTask = (...then: readonly Action[]) =>
  script([EVENT, TASK], 2, [
    typeTask(0, "9"),
    sync(0),
    remove(1, 1),
    sync(1),
    sync(0),
    { a: "closeOffer", d: 1, n: 0 },
    { a: "restoreOffer", d: 1, n: 0, closed: true },
    remove(0),
    bringBack(0),
    typeTask(1, "10"),
    { a: "fillAccounts", isFull: true },
    sync(1),
    { a: "fillAccounts", isFull: false },
    ...then,
    sync(0),
    remove(1),
  ])
const everybody = [sync(0), sync(1), sync(2)]

/** The open lines of a device, each with exactly these texts. */
const shows =
  (d: number, ...expected: readonly Record<string, string>[]) =>
  ({ devices }: End): void => {
    const toText = (all: readonly Record<string, string>[]) =>
      JSON.stringify(all.map((one) => JSON.stringify(one)).toSorted())
    const found = (devices[d]?.offers ?? [])
      .filter(({ closed }) => !closed)
      .map(({ fields: { title, description } }) => ({
        ...(typeof title === "string" && { title }),
        ...(typeof description === "string" && { description }),
      }))
    demand(
      toText(found) === toText(expected),
      `device ${d} to offer ${JSON.stringify(expected)}`,
      found,
    )
  }

/** The same text has the same line on both devices. */
const hasOneIdFor =
  (title: string, ...devices: readonly number[]) =>
  (end: End): void => {
    const ids = devices.map(
      (d) =>
        end.devices[d]?.offers.find(({ fields }) => fields.title === title)
          ?.record,
    )
    demand(
      ids.every((id) => id !== undefined) && new Set(ids).size === 1,
      `one id for the line of ${title}`,
      ids,
    )
  }

const TASKS: readonly Case[] = [
  define(
    "line: the event is deleted here, and two texts of one task are offered",
    script([EVENT, TASK], 2, [
      typeTask(0, "v1"),
      sync(0),
      sync(1),
      backUpServer,
      typeTask(1, "t1"),
      remove(0),
      sync(0),
      sync(1),
      restoreServer,
      sync(0),
      sync(1),
      typeTask(1, "t2"),
      remove(0, 1),
      sync(0),
      sync(1),
      remove(1),
    ]),
    {
      accepts: ["restoredItem"],
      check: offers(1, "personalEvent", 2, "t1", "t2"),
    },
  ),
  define(
    "line: a closed line of a task is restored, and its event has another text of it",
    script([EVENT, TASK], 2, [
      typeTask(0, "v1"),
      sync(0),
      sync(1),
      backUpServer,
      typeTask(1, "mine"),
      remove(0, 1),
      sync(0),
      sync(1),
      closeLine(1),
      restoreServer,
      sync(0),
      sync(1),
      typeTask(1, "only here"),
      remove(0),
      sync(0),
      sync(1),
      { a: "restoreOffer", d: 1, n: 0, closed: true },
      sync(1),
      sync(0),
    ]),
    {
      check: all(
        holds("task", { text: "mine" }, { text: "only here" }),
        offersNothing(0, 1),
      ),
    },
  ),
  define(
    // Seed 3060305 of the offers. The two texts are on the screen of phone 0.
    "line: a closed line is restored on a signed-out phone, with the one of its event",
    script([EVENT, TASK], 4, [
      typeTask(0, "closed"),
      remove(1, 1),
      sync(1),
      sync(0),
      closeLine(0),
      typeTask(0, "open"),
      remove(1, 1),
      sync(1),
      sync(0),
      remove(0),
      signOut(0),
      { a: "restoreOffer", d: 0, n: 0, closed: true },
    ]),
    { accepts: ["notSentYet"], check: offersNothing(0) },
  ),
]

/** A restore takes a note that only phone 0 shows. */
const noteTaken = (hears: readonly Action[] = []): readonly Action[] => [
  type(0, "v1"),
  ...everybody,
  backUpServer,
  type(0, "secret", note),
  sync(0),
  restoreServer,
  ...hears,
  type(1, "other"),
  sync(1),
  remove(2),
  sync(2),
  sync(1),
  sync(0),
]
/** It compares, and has no network left to give its note back. */
const compares = [step(0), step(0)]

const VALUES: readonly Case[] = [
  define(
    "line: a note that a restore took is not in the line of another text",
    script([EVENT], 1, noteTaken(), { devices: 3 }),
    {
      check: all(
        shows(0, { title: "v1", description: "secret" }, { title: "other" }),
        shows(1, { title: "other" }),
        hasOneIdFor("other", 0, 1),
      ),
    },
  ),
  define(
    "line: a note that waits to be given back is not in the line of another text",
    script([EVENT], 1, noteTaken(compares), { devices: 3 }),
    {
      check: all(
        shows(0, { title: "v1", description: "secret" }, { title: "other" }),
        shows(1, { title: "other" }),
        hasOneIdFor("other", 0, 1),
      ),
    },
  ),
]

const MORE_VALUES: readonly Case[] = [
  define(
    "line: a note that waits to be given back stays, when a second restore deletes the item",
    script(
      [EVENT],
      1,
      [
        ...noteTaken(compares).slice(0, -1),
        backUpServer,
        restoreServer,
        sync(0),
      ],
      { devices: 3 },
    ),
    {
      accepts: ["restore"],
      check: shows(
        0,
        { title: "v1", description: "secret" },
        { title: "other" },
      ),
    },
  ),
  define(
    "line: the note of an earlier line is not in the one of a newer text",
    script(
      [EVENT],
      1,
      [
        type(0, "first"),
        type(0, "secret", note),
        sync(0),
        sync(1),
        remove(2),
        sync(2),
        sync(1),
        sync(0),
        restoreServer,
        ...everybody,
        type(1, "second"),
        sync(1),
        remove(2),
        sync(2),
        // Phone 0 hears of this deletion in a comparison, phone 1 in a page.
        sync(1),
        backUpServer,
        restoreServer,
        sync(0),
        sync(1),
      ],
      { devices: 3 },
    ),
    {
      accepts: ["restore"],
      check: all(
        ...[0, 1].map((d) =>
          shows(
            d,
            { title: "first", description: "secret" },
            { title: "second" },
          ),
        ),
      ),
    },
  ),
]

const SEEN: readonly Case[] = [
  define(
    "line: the same text with its accent stored in another way has one line",
    script(
      [EVENT],
      1,
      [
        // Never sent, so the server did not write its accent in one character.
        type(1, "cafe\u0301"),
        remove(0),
        sync(0),
        sync(1),
        restoreServer,
        ...everybody,
        type(0, "caf\u00e9"),
        sync(0),
        sync(1),
        remove(2),
        sync(2),
        sync(1),
      ],
      { devices: 3 },
    ),
    { check: shows(1, { title: "cafe\u0301" }) },
  ),
  define(
    "line: closed, and a deletion that saw everything leaves it closed",
    script([EVENT, TASK], 0, [
      add(0),
      type(0, "seen"),
      sync(0),
      sync(1),
      backUpServer,
      type(1, "mine"),
      remove(0),
      sync(0),
      sync(1),
      closeLine(1),
      wait(20 * 24),
      restoreServer,
      sync(0),
      sync(1),
      add(0, 1),
      typeTask(0, "seen task"),
      sync(0),
      sync(1),
      remove(0),
      sync(0),
      sync(1),
    ]),
    { accepts: ["restore"], check: offersNothing(0, 1) },
  ),
]

/** Where the refused values went: `joining.ts` checks it. */
const refusedLate = (under: readonly Action[], after: readonly Action[] = []) =>
  script(
    [EVENT, SUBJECT],
    0,
    [
      // A refusal sets a copy aside, and leaves this phone empty.
      add(1),
      type(1, "older"),
      signIn(1, 1, "doNotAdd"),
      signOut(1),
      add(0, 1),
      { ...type(0, "theirs"), kind: 1 },
      // Nobody is in this account yet, so there is a sheet. It names no copy.
      {
        a: "signIn",
        d: 1,
        account: 0,
        choice: "doNotAdd",
        under: { a: "all", actions: [signIn(0), sync(0), ...under] },
      },
      sync(1),
      ...after,
    ],
    { accounts: 2, signedIn: false },
  )
const afterwards = ({ accounts: [account], devices }: End): void => {
  const found = [account, devices[0]?.records, devices[1]?.records].map(
    (items = []) => items.map(({ fields }) => fields.title),
  )
  demand(
    found.every((titles) => JSON.stringify(titles) === '["theirs"]'),
    "nothing of the phone in the account, which it shows",
    found,
  )
}

const typeMine = [add(1, 1), { ...type(1, "mine"), kind: 1 }]

const REFUSED: readonly Case[] = [
  define(
    "joining: refused, a value was typed under the sheet, so it asks again and replaces the copy",
    refusedLate(typeMine),
    { check: afterwards },
  ),
  define(
    "joining: refused, an emptied subject came under the sheet, and an older copy stays",
    refusedLate([
      add(1, 1, 1),
      { a: "clear", d: 1, kind: 1, n: 0, field: title },
    ]),
    { check: afterwards },
  ),
  define(
    "joining: refused, and the value typed under the sheet can be put back",
    refusedLate(typeMine, [signOut(1), { a: "putBack", d: 1 }]),
    {
      check: ({ devices }) => {
        const found = devices[1]?.records.map(({ fields }) => fields.title)
        demand(JSON.stringify(found) === '["mine"]', "the refused data", found)
      },
    },
  ),
]

/**
 * The student deleted the event on device 1 and brought it back, with its task.
 * Then a restore of the server brings the first ones back.
 */
const broughtBack = (...last: readonly Action[]) =>
  script(
    [EVENT, TASK],
    0,
    [
      add(0),
      add(0, 1),
      sync(0),
      sync(1),
      backUpServer,
      typeTask(0, "v1"),
      sync(0),
      remove(1),
      sync(1),
      bringBack(1),
      sync(1),
      restoreServer,
      sync(0),
      ...last,
    ],
    { page: 1 },
  )
/** Then the task gets another text on device 0, and device 1 deletes the event. */
const typesOther = [typeTask(0, "v2"), sync(0)]
const deletesAgain = [remove(1, 0, 1), edit(1, color)]
const restoredTwice = (...last: readonly Action[]) =>
  broughtBack(sync(1), ...typesOther, ...deletesAgain, ...last)
/** The task that was brought back has a change of its own that waits. */
const tickTask = edit(1, 1, 1)
/** Both texts are in the account, each once and in the same event. */
const hasBoth = ({ accounts: [account = []] }: End): void => {
  const tasks = account.filter(({ kind }) => kind === "task")
  const events = account.filter(({ kind }) => kind === "personalEvent")
  const found = tasks.map(({ fields }) => fields.text)
  demand(
    found.length === 2 && found.includes("v1") && found.includes("v2"),
    "both texts in the account",
    found,
  )
  const owners = new Set(
    tasks.map(({ fields }) => JSON.stringify(fields.owner)),
  )
  const isThere = events.some(({ record }) =>
    owners.has(JSON.stringify({ personalEvent: record })),
  )
  demand(owners.size === 1 && isThere, "both tasks in one event", [...owners])
}
const AGAIN: readonly Case[] = [
  define(
    "line: nothing waits on the task that was brought back, and its other text comes",
    restoredTwice(sync(1)),
    { check: offers(1, "task", 0, "v2") },
  ),
  define(
    "line: a later page has another text of a task that was brought back already",
    restoredTwice(tickTask, sync(1)),
    { check: offers(1, "task", 0, "v2") },
  ),
  define(
    "line: the other text of a task that was brought back comes back beside it",
    restoredTwice(tickTask, sync(1), bringBack(1), sync(1)),
    {
      check: all(offersNothing(1), hasBoth),
    },
  ),
]

/** Device 1 gets an open line of its own from a page, device 2 a closed one. */
const onTwoDevices = (...last: readonly Action[]) =>
  broughtBack(
    sync(1),
    clone(1),
    ...typesOther,
    ...deletesAgain,
    tickTask,
    sync(1),
    downgrade(2),
    sync(2),
    bringBack(1),
    ...last,
    sync(1),
    sync(2),
  )
/** What waits on the task or on its event asks for a page more. */
const BESIDE: readonly Case[] = [
  define(
    "line: the task that was brought back comes with the deletion of the first one",
    broughtBack(
      step(1),
      step(1),
      step(1),
      step(1),
      sync(0),
      clone(0),
      typeTask(2, "temporary"),
      typeTask(2, "v1"),
      sync(2),
      remove(0),
      edit(0, color),
      step(0),
      sync(1),
      sync(0),
    ),
    { check: offersNothing(0) },
  ),
  define(
    "line: the event that was brought back is deleted here, and takes the line of its task",
    restoredTwice(tickTask, sync(1), remove(1), sync(1), bringBack(1), sync(1)),
    { check: all(offersNothing(1), hasBoth) },
  ),
  define(
    "line: the event that was brought back is deleted and has two lines, both restored",
    restoredTwice(
      tickTask,
      sync(1),
      sync(0),
      type(0, "Renamed"),
      sync(0),
      remove(1),
      sync(1),
      bringBack(1),
      bringBack(1),
      sync(1),
    ),
    { check: all(offersNothing(1), hasBoth) },
  ),
  define(
    "line: two devices restore the other text, one from a page and one from a download",
    onTwoDevices({ a: "restoreOffer", d: 2, n: 0, closed: true }),
    { check: hasBoth },
  ),
  define(
    "line: one device restores the other text, and the closed line of another one ends",
    onTwoDevices(),
    {
      check: all(hasBoth, ({ devices }) => {
        const lines = devices[2]?.offers ?? []
        demand(lines.length === 0, "no line on device 2, open or closed", lines)
      }),
    },
  ),
  define(
    "line: the other text was restored before, and a second restore deletes it again",
    restoredTwice(
      tickTask,
      sync(1),
      bringBack(1),
      sync(1),
      restoreServer,
      sync(1),
      sync(0),
      typeTask(0, "temporary"),
      typeTask(0, "v2"),
      sync(0),
      ...deletesAgain,
      tickTask,
      step(1),
      step(1),
      step(1),
      step(1),
      { a: "signOut", mode: "keep", d: 1 },
    ),
    { accepts: ["notSentYet"], check: offersNothing(1) },
  ),
]

/**
 * Devices 1 and 2 have read "v1" in a line. Device 0 brings the event back and
 * types another text, so both lines close by themselves.
 */
const CLOSED_TWICE = define(
  "line: two devices restore the text of a line that closed by itself",
  script(
    [EVENT, TASK],
    2,
    [
      typeTask(0, "v1"),
      sync(0),
      remove(1),
      sync(1),
      ...everybody,
      bringBack(0),
      typeTask(0, "v2"),
      ...everybody,
      { a: "restoreOffer", d: 1, n: 0, closed: true },
      { a: "restoreOffer", d: 2, n: 0, closed: true },
      ...everybody,
      ...everybody,
    ],
    { devices: 3 },
  ),
  { check: hasBoth },
)

/** The title of the event that was brought back has another text too. */
const renamedTwice = (...more: readonly Action[]) =>
  broughtBack(
    sync(1),
    ...more,
    type(0, "Renamed"),
    sync(0),
    ...deletesAgain,
    sync(1),
  )
const RENAMED: readonly Case[] = [
  define(
    "line: the event that was brought back has another title, which nobody read",
    renamedTwice(),
    { check: shows(1, { title: "Renamed" }) },
  ),
  define(
    "line: the event that was brought back has another title, and its task another text",
    renamedTwice(...typesOther),
    {
      check: (end) => {
        const texts = (end.devices[1]?.offers ?? [])
          .filter(({ closed }) => !closed)
          .flatMap((one) => [one, ...one.tasks])
          .map(({ fields }) => fields.title ?? fields.text)
        demand(
          texts.includes("Renamed") && texts.includes("v2"),
          "both texts in open lines on device 1",
          texts,
        )
      },
    },
  ),
]

export const erase = (d: number): Action => ({
  a: "signOut",
  d,
  mode: "remove",
})
/**
 * Device 1 brought the event back, and has not sent its task yet. Device 0 has
 * the event only. It deletes the first one, whose task got another text on
 * device 2, so this task joins the event that is back. The deletion of the event,
 * that of its task and the answer about `other` come on pages of their own.
 */
export const joinsEventWith = (
  {
    before = [],
    other,
    steps = [step(0), step(0), step(0), step(0)],
  }: {
    before?: readonly Action[]
    other: Action
    steps?: readonly Action[]
  },
  ...last: readonly Action[]
) =>
  script(
    [EVENT, TASK],
    0,
    [
      add(0),
      add(0, 1),
      sync(0),
      sync(1),
      backUpServer,
      typeTask(0, "v1"),
      sync(0),
      remove(1),
      sync(1),
      bringBack(1),
      step(1),
      erase(0),
      signIn(0),
      restoreServer,
      sync(0),
      clone(0),
      typeTask(2, "v2"),
      sync(2),
      ...before,
      erase(2),
      remove(0, 0, 1),
      other,
      ...steps,
      ...last,
    ],
    { page: 1 },
  )
export const joinsEventAfter = (
  before: readonly Action[],
  ...last: readonly Action[]
) => joinsEventWith({ before, other: edit(0, color) }, ...last)
export const joinsEvent = (...last: readonly Action[]) =>
  joinsEventAfter([], ...last)
const JOINS: readonly Case[] = [
  define(
    "line: the task that was brought back keeps its text, and the session ends before the answer",
    restoredTwice(step(1), step(1), step(1), step(1), signOut(1)),
    {
      check: all(offers(1, "task", 0, "v2"), ({ devices }) => {
        const tasks = (devices[1]?.records ?? [])
          .filter(({ kind }) => kind === "task")
          .map(({ fields }) => fields.text)
        demand(
          tasks.length === 1 && tasks[0] === "v1",
          "the task as it was brought back",
          tasks,
        )
      }),
    },
  ),
  define(
    "line: a task is deleted alone, and it was brought back before with another text",
    broughtBack(sync(1), ...typesOther, remove(1, 1, 1), step(1), signOut(1)),
    { accepts: ["restoredItem"], check: offers(1, "task", 0, "v2") },
  ),
  define(
    "line: a task joins the event that is back, and the account has another text there",
    joinsEvent(sync(1), erase(1), sync(0)),
    { check: offers(0, "task", 0, "v2") },
  ),
  define(
    "line: a task joins the event that is back, and a full download has another text there",
    joinsEvent(sync(1), erase(1), downgrade(0), sync(0)),
    { check: offers(0, "task", 0, "v2") },
  ),
  define(
    "line: a task joins the event that is back, and the account has another text there after 31 days",
    joinsEvent(
      sync(1),
      erase(1),
      wait(31 * 24),
      { a: "closeMessage", d: 0 },
      sync(0),
    ),
    {
      check: offers(0, "task", 0, "v2"),
    },
  ),
  define(
    "line: a task joins the event that is back, and the account takes it",
    joinsEvent(sync(0), sync(1), sync(0)),
    { check: offersNothing(0) },
  ),
  define(
    "line: a task joins the event that is back, and its text is changed there",
    joinsEvent(typeTask(0, "v3"), sync(0), sync(1), sync(0)),
    { check: offersNothing(0) },
  ),
]

/** The student does nothing on device 0 for 31 days, and opens the app then. */
const opensLate: readonly Action[] = [
  wait(31 * 24),
  { a: "closeMessage", d: 0 },
]
/** Review r10: a line that waits for an answer, and one that was read. */
const WAITING: readonly Case[] = [
  define(
    "line: the 30 days of a text that is sent begin when it leaves the screen",
    joinsEvent(sync(1), erase(1), ...opensLate, sync(0)),
    {
      check: offers(0, "task", 0, "v2"),
    },
  ),
  define(
    "line: the student closes the line of a text that is sent, and the text loses",
    joinsEvent(closeLine(0), sync(1), erase(1), sync(0)),
    { check: all(offersNothing(0), canRead(0, "v2")) },
  ),
  define(
    "line: two devices bring the event back, and the task has another text on one",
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
        type(0, "later"),
        typeTask(0, "v2"),
        step(0),
        sync(1),
        bringBack(1),
        sync(0),
        sync(1),
      ],
      { page: 1 },
    ),
    { check: all(offersNothing(1), canRead(1, "v1")) },
  ),
  define(
    "line: a closed line has the text of a task that joins the event, and the text loses",
    joinsEventAfter(
      [
        remove(0, 1),
        sync(0),
        closeLine(0),
        restoreServer,
        sync(0),
        sync(2),
        typeTask(2, "temporary"),
        typeTask(2, "v2"),
        sync(2),
      ],
      sync(1),
      erase(1),
      sync(0),
    ),
    { check: canRead(0, "v2") },
  ),
  define(
    "line: a task is deleted alone, and goes back to its own event",
    broughtBack(
      sync(1),
      ...typesOther,
      remove(1, 1, 1),
      sync(1),
      bringBack(1),
      sync(1),
    ),
    {
      accepts: ["restoredItem"],
      check: ({ accounts: [account = []] }) => {
        const events = account.filter(({ kind }) => kind === "personalEvent")
        const task = account.find(({ fields }) => fields.text === "v2")
        demand(
          events.length === 2 &&
            JSON.stringify(task?.fields.owner) ===
              JSON.stringify({ personalEvent: events[0]?.record }),
          "the other text in the first event",
          account,
        )
      },
    },
  ),
]

/** Typed on device 0 once the event is deleted, which device 0 learns after. */
const closedFor = (hours: number) =>
  script([EVENT], 1, [
    remove(1),
    sync(1),
    type(0, "typed"),
    sync(0),
    wait(hours),
  ])
const OVER: readonly Case[] = [
  define("line: the app stays closed for 29 days", closedFor(29 * 24), {
    check: shows(0, { title: "typed" }),
  }),
  define(
    // Seed 506758. D02: a line has its own 30 days.
    "line: the app stays closed for more than its 30 days",
    closedFor(31 * 24),
    { check: shows(0) },
  ),
  define(
    // Seed 7448741 of the offers. So has a line that the student closed.
    "line: a closed line ends after its 30 days",
    script([EVENT], 1, [
      remove(1),
      sync(1),
      type(0, "typed"),
      sync(0),
      closeLine(0),
      wait(16 * 24),
      wait(16 * 24),
    ]),
    { check: offersNothing(0) },
  ),
]

const beaten = (...changed: readonly Action[]) =>
  script([EVENT], 1, [
    type(1, "earlier"),
    type(0, "later"),
    sync(1),
    remove(1),
    ...changed,
    sync(0),
    sync(1),
    sync(0),
  ])
const CLOCK: readonly Case[] = [
  define(
    // Seed 659709. D02, loss 2: the account keeps the earlier title because of the
    // date, and the deletion that comes after it saw that one.
    "line: the date of device 0 was changed, and its title had lost before the deletion",
    beaten(clock(0, 2081)),
    { accepts: ["clock"], check: all(shows(0), shows(1)) },
  ),
  define(
    "line: the date of no device was changed, and both offer the later title",
    beaten(),
    {
      check: all(shows(0, { title: "later" }), shows(1, { title: "later" })),
    },
  ),
]

/** Found by the third review. The student sees a text twice, and loses nothing. */
const TWICE: readonly Case[] = [
  define(
    // `design.md` says it: such a task has a line of its own as well.
    "line: a task is offered with its event, and deleted alone with the same text",
    script(
      [EVENT, TASK],
      2,
      [
        typeTask(0, "v1"),
        ...everybody,
        backUpServer,
        typeTask(1, "mine"),
        remove(0),
        ...everybody,
        restoreServer,
        ...everybody,
        typeTask(0, "mine"),
        sync(0),
        remove(2, 1),
        sync(2),
        sync(1),
      ],
      { devices: 3 },
    ),
    { accepts: ["restoredItem"] },
  ),
  define(
    "line: restored on two devices, then edited and deleted, the earlier text has a line",
    script(
      [EVENT],
      0,
      [
        add(0),
        type(0, "v0"),
        ...everybody,
        type(0, "first"),
        sync(0),
        sync(1),
        remove(2),
        sync(2),
        sync(1),
        sync(0),
        bringBack(0),
        sync(0),
        sync(2),
        bringBack(1),
        type(0, "edited"),
        sync(0),
        remove(2),
        sync(2),
        sync(0),
        sync(1),
      ],
      { devices: 3 },
    ),
  ),
]

/** Of `--lines`, seed 970000953. */
const DELETED_UNSENT = define(
  "line: a task is deleted here with its event before its text is sent, and stays on another device",
  deletedUnsent(),
  { check: all(holds("task", { text: "9" }), offersNothing(0, 1)) },
)
/** Of `--lines`, seed 41000278. */
const TWICE_UNSENT = define(
  "line: a task is typed twice, then deleted here with its event before it is sent, and stays on another device",
  deletedAfter([typeTask(1, "10"), typeTask(1, "11")]),
  { check: all(holds("task", { text: "9" }), offersNothing(0, 1)) },
)
const REFUSED_UNSENT = define(
  "line: a full account refuses a task, which is deleted here with its event after",
  fullForTask(),
  { check: holds("task", { text: "9" }) },
)

/** The scripts of the third review, and lines that a date or 30 days end. */
export const LINE_CASES: readonly Case[] = [
  ...TASKS,
  ...VALUES,
  ...MORE_VALUES,
  ...SEEN,
  ...REFUSED,
  ...AGAIN,
  ...BESIDE,
  CLOSED_TWICE,
  ...RENAMED,
  ...JOINS,
  ...WAITING,
  ...OVER,
  ...CLOCK,
  ...TWICE,
  DELETED_UNSENT,
  TWICE_UNSENT,
  REFUSED_UNSENT,
]
