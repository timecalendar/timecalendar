import {
  add,
  all,
  backUpServer,
  bringBack,
  canRead,
  type Case,
  color,
  define,
  demand,
  edit,
  EVENT,
  hasTitle,
  holds,
  lines,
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
  type,
  wait,
} from "./cases"
import {
  closeLine,
  erase,
  joinsEvent,
  joinsEventWith,
  typeTask,
} from "./lineCases"
import type { Action } from "./script"
import type { End } from "./world"

// Scripts of the review r11: when a line ends, and when it must not.

/** The student opens the app again after this many days. */
export const opensAfter = (d: number, days: number): readonly Action[] => [
  wait(days * 24),
  { a: "closeMessage", d },
]
export const endsAccount = (d: number): readonly Action[] => [
  { a: "endAccount", d },
  { a: "closeMessage", d },
]

/** Not even a closed one, and nothing is left to send but these changes. */
export const hasNoLine =
  (d: number, waits = 0) =>
  ({ devices }: End): void => {
    const { offers: found = [], queue: rows = [] } = devices[d] ?? {}
    const queue = rows.filter(({ accepted }) => accepted === null)
    demand(found.length === 0, `no line on device ${d}, open or closed`, found)
    demand(queue.length === waits, `${waits} changes on device ${d}`, queue)
  }

/** In a line of its own, or in the one of its event. */
export const hasOpenLine =
  (d: number, text: string) =>
  ({ devices }: End): void => {
    const lines = (devices[d]?.offers ?? []).filter(({ closed }) => !closed)
    const found = lines
      .flatMap((one) => [one, ...one.tasks])
      .map(({ fields }) => fields.text)
    demand(
      found.includes(text),
      `${text} in an open line of device ${d}`,
      found,
    )
  }

/** Device 0 brings the event back. Device 1 has it then, without its task. */
const halfBack = (...last: readonly Action[]) =>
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
      step(0),
      step(1),
      ...last,
    ],
    { page: 1 },
  )

const THIRTY_DAYS: readonly Case[] = [
  define(
    "line end: a signed-out device keeps the line of a text that is still to send",
    joinsEvent(signOut(0), ...opensAfter(0, 365)),
    {
      accepts: ["lateDevice"],
      check: offers(0, "task", 0, "v2"),
    },
  ),
  define(
    "line end: the student signs in again after a year, and the text loses",
    joinsEvent(
      sync(1),
      erase(1),
      signOut(0),
      ...opensAfter(0, 365),
      signIn(0),
      sync(0),
    ),
    {
      check: offers(0, "task", 0, "v2"),
    },
  ),
  define(
    "line end: another text is typed over the one that is sent, and the line ends",
    joinsEvent(typeTask(0, "v3"), ...opensAfter(0, 31), signOut(0)),
    {
      accepts: ["notSentYet"],
      check: hasNoLine(0, 2),
    },
  ),
  define(
    "line end: a closed line ends, although a text of it is still to send",
    halfBack(bringBack(1), ...opensAfter(1, 31), signOut(1)),
    { check: hasNoLine(1, 1) },
  ),
  define(
    "line end: the student closes the line of a text that is sent, and it ends",
    joinsEvent(closeLine(0), ...opensAfter(0, 31), signOut(0)),
    {
      accepts: ["lateDevice"],
      check: hasNoLine(0, 1),
    },
  ),
]

/** The account is full when device 0 sends the task, and has room after. */
const isRefused: readonly Action[] = [
  { a: "fillAccounts", isFull: true },
  sync(0),
  { a: "fillAccounts", isFull: false },
]
const tickTask = edit(0, 1, 1)
const REFUSED: readonly Case[] = [
  define(
    "line end: the account refuses the text, and the student sees it twice",
    joinsEvent(...isRefused),
    // The last sync is a full download, which offers the task with its event.
    { check: hasOpenLine(0, "v2") },
  ),
  define(
    "line end: the text was refused, is sent again with a change, and loses",
    joinsEvent(...isRefused, sync(1), erase(1), tickTask, sync(0)),
    { check: offers(0, "task", 0, "v2") },
  ),
  define(
    "line end: the text was refused, is sent again with a change, and wins",
    joinsEvent(...isRefused, tickTask, sync(0), sync(1)),
    { check: hasNoLine(0) },
  ),
  define(
    "line end: the text was refused, and its line ends after 30 days",
    joinsEvent(...isRefused, ...opensAfter(0, 31), signOut(0)),
    { accepts: ["lateDevice"], check: hasNoLine(0, 1) },
  ),
  define(
    // D02, loss 15 (c): the line was open, so nothing is owed after its 30 days.
    "line end: the text was refused, its open line ends after 30 days, and then it loses",
    joinsEvent(
      ...isRefused,
      ...opensAfter(0, 31),
      sync(0),
      sync(1),
      erase(1),
      sync(0),
    ),
    {
      accepts: ["lateDevice", "lineEnded"],
      check: hasNoLine(0),
      // Its smallest page holds the event with its task, so the text wins there.
      acceptsOnServer: ["lateDevice"],
      checkOnServer: all(hasNoLine(0), holds("task", { text: "v2" })),
    },
  ),
]

/**
 * Each device has a line with another text of the same event, and brings it back while
 * the account is full. The one of device 0 is refused, and there is room later.
 */
const refusedBothWays = (...then: readonly Action[]) =>
  script([EVENT], 2, [
    type(0, "v1"),
    sync(0),
    remove(1),
    sync(1),
    type(0, "typed"),
    sync(0),
    { a: "fillAccounts", isFull: true },
    bringBack(1),
    bringBack(0),
    sync(0),
    ...then,
  ])
const hasRoom: Action = { a: "fillAccounts", isFull: false }
const everyDay = (d: number, days: number): readonly Action[] =>
  Array.from({ length: days }, () => [wait(24), sync(d)]).flat()
const REFUSED_BACK: readonly Case[] = [
  define(
    // `design.md`: the line stays as long as its text is refused.
    "line end: the text that was brought back is refused for 31 days, and then it loses",
    refusedBothWays(wait(31 * 24), hasRoom, sync(1), sync(0)),
    { check: all(lines(0, "typed"), hasTitle("personalEvent", "v1")) },
  ),
  define(
    "line end: the text that was brought back is refused every day for 31 days, and then it loses",
    refusedBothWays(...everyDay(0, 31), hasRoom, sync(1), sync(0)),
    { check: all(lines(0, "typed"), hasTitle("personalEvent", "v1")) },
  ),
  define(
    "line end: the text that was brought back is refused for 31 days, and then it wins",
    refusedBothWays(
      wait(31 * 24),
      hasRoom,
      edit(0, color, 0, 1),
      sync(0),
      sync(1),
      sync(0),
    ),
    { check: all(hasNoLine(0), hasTitle("personalEvent", "typed")) },
  ),
]

const ASKED: readonly Case[] = [
  define(
    "line end: the student asks for a text that is sent already, and it loses",
    joinsEvent(bringBack(0), sync(1), erase(1), sync(0)),
    { check: offers(0, "task", 0, "v2") },
  ),
  define(
    "line end: the student asks for a text that is sent already, and it wins",
    joinsEvent(bringBack(0), sync(0), sync(1), sync(0)),
    { check: hasNoLine(0) },
  ),
]

/**
 * Each device threw another text of the event away. Device 1 brings its one back
 * first, and device 0 has not heard of it.
 */
export const bothBringBack = (...last: readonly Action[]) =>
  script([EVENT], 2, [
    type(0, "v1"),
    sync(0),
    remove(1),
    sync(1),
    type(0, "typed"),
    sync(0),
    bringBack(1),
    sync(1),
    ...last,
  ])
const TWO_TEXTS: readonly Case[] = [
  define(
    "line end: two devices bring back two texts of one event, and the second is offered again",
    bothBringBack(bringBack(0), sync(0)),
    { check: all(lines(0, "typed"), hasTitle("personalEvent", "v1")) },
  ),
  define(
    "line end: the student asks for the text that lost again, and it stands beside the other",
    bothBringBack(bringBack(0), sync(0), bringBack(0), sync(0), sync(1)),
    {
      check: all(
        hasNoLine(0),
        hasTitle("personalEvent", "v1"),
        hasTitle("personalEvent", "typed"),
      ),
    },
  ),
]

const WITHOUT_ACCOUNT: readonly Case[] = [
  define(
    "line end: an event is brought back without an account, and nothing waits",
    halfBack(...endsAccount(1), bringBack(1), ...opensAfter(1, 31)),
    { check: hasNoLine(1) },
  ),
  define(
    "line end: a task is brought back without an account, and its event is offered",
    script([EVENT, TASK], 2, [
      sync(1),
      backUpServer,
      typeTask(0, "v2"),
      sync(0),
      remove(1),
      sync(1),
      sync(0),
      restoreServer,
      sync(0),
      sync(1),
      typeTask(0, "temporary"),
      typeTask(0, "v2"),
      sync(0),
      remove(1, 1),
      sync(1),
      sync(0),
      ...endsAccount(0),
      { a: "restoreOffer", d: 0, n: 1 },
      ...opensAfter(0, 31),
    ]),
    { check: hasNoLine(0) },
  ),
]

/** The task that was brought back has another text, and its event is live. */
const isInLiveEvent = ({ devices }: End): void => {
  const records = devices[0]?.records ?? []
  const task = records.find(({ fields }) => fields.text === "v2")
  const isThere = records.some(
    ({ kind, record }) =>
      kind === "personalEvent" &&
      JSON.stringify(task?.fields.owner) ===
        JSON.stringify({ personalEvent: record }),
  )
  demand(isThere, "the other text in an event of device 0", records)
}
const OWNER = define(
  "line end: the text loses, and its line goes with the event that was brought back",
  joinsEventWith(
    // Nothing waits on the event that is back, so no page reads it for that.
    { other: add(0, 0, 1) },
    sync(1),
    sync(0),
    remove(1),
    sync(1),
    sync(0),
    bringBack(0),
  ),
  { check: all(offersNothing(0), isInLiveEvent) },
)

/** Both devices closed the line of "v2". Then the event is deleted and is back. */
const MOVED = define(
  "line end: a closed line makes room for a newer text, and stays closed",
  script([EVENT, TASK], 0, [
    add(0),
    add(0, 1),
    typeTask(0, "v0"),
    sync(0),
    sync(1),
    backUpServer,
    typeTask(0, "v2"),
    sync(0),
    remove(1, 1),
    sync(1),
    sync(0),
    closeLine(0),
    closeLine(1),
    restoreServer,
    sync(0),
    sync(1),
    typeTask(0, "v1"),
    sync(0),
    remove(1),
    sync(1),
    sync(0),
    bringBack(1),
    sync(1),
    sync(0),
    { a: "restoreOffer", d: 1, n: 0, closed: true },
    { a: "edit", d: 1, kind: 1, n: 1, field: 0, value: "v3" },
    sync(1),
    sync(0),
    restoreServer,
    sync(0),
    sync(1),
    // The first task is the last one of each device now.
    { a: "edit", d: 1, kind: 1, n: 2, field: 0, value: "v4" },
    sync(1),
    remove(0, 1, 2),
    sync(0),
  ]),
  {
    accepts: ["restoredItem"],
    check: all(offers(0, "task", 0, "v4"), canRead(0, "v2")),
  },
)

/** The last hours of an open line, one of whose values also waits elsewhere. */
export const lastHours = (hours: number) =>
  script([EVENT, TASK], 1, [
    add(0),
    add(0, 1),
    sync(0),
    sync(1),
    type(0, "a"),
    sync(0),
    remove(1),
    sync(1),
    type(0, "b"),
    bringBack(1),
    sync(1),
    typeTask(0, "c"),
    sync(0),
    { a: "delete", d: 0, kind: 0, n: 2 },
    { a: "closeOffer", d: 0, n: 0 },
    { a: "restoreOffer", d: 0, n: 1, closed: true },
    wait(hours),
  ])
/** Of `--lines`, seed 642000143. */
const OTHER_VALUE_WAITS = define(
  "line end: a line had its 30 days, and another value of it waits elsewhere",
  lastHours(720),
)

export const LINE_END_CASES: readonly Case[] = [
  ...THIRTY_DAYS,
  ...REFUSED,
  ...REFUSED_BACK,
  ...ASKED,
  ...TWO_TEXTS,
  ...WITHOUT_ACCOUNT,
  OWNER,
  MOVED,
  OTHER_VALUE_WAITS,
]
