import {
  add,
  all,
  type Case,
  clone,
  define,
  demand,
  EVENT,
  offersNothing,
  remove,
  removeDuring,
  script,
  step,
  sync,
  TASK,
  title,
  type,
  undo,
} from "./cases"
import type { Action } from "./script"
import type { End } from "./world"

// The deletion of an event names the tasks that its screen showed. A task that waits
// here with another change hides what the account has of it: that it is on this event.
// The account counts it as not seen, and the event comes back with it (D02).

const [event, task] = [0, 1]
/**
 * The events, in the order of their creation. An action counts those that its device
 * shows: once Here is gone, There is the first one.
 */
const [HERE, THERE, THIRD] = [0, 1, 2]

const named = (n: number, value: string): Action => ({ ...type(0, value), n })
const write = (d: number, value: string) => type(d, value, title, task)
const move = (d: number, to: number): Action => ({
  a: "changeOwner",
  d,
  n: 0,
  to,
})
const removeEvent = (d: number, n: number) => remove(d, event, n)
const loseAnswer = (d: number) => step(d, "loseAnswer")
const bringBack = (d: number, more: object = {}): Action => ({
  a: "restoreOffer",
  d,
  n: 0,
  ...more,
})
/** The student acts on device 0 while a request of it is on its way. */
const during = (
  does: "press" | "changeOwner",
  field: number,
  meanwhile: readonly Action[] = [],
): Action => ({
  a: "slow",
  d: 0,
  e: 0,
  does,
  minutes: 0,
  kind: 0,
  n: 0,
  field,
  fate: "ok",
  meanwhile,
})

const EVENTS = [
  add(0, event),
  add(0, event),
  add(0, event),
  named(HERE, "Here"),
  named(THERE, "There"),
  named(THIRD, "Third"),
]
const KNOWN = [...EVENTS, add(0, task, HERE), write(0, "old"), sync(0), sync(1)]
const END = [sync(0), sync(1), sync(0)]

const devices = (
  name: string,
  actions: readonly Action[],
  check: Case["check"],
  {
    page,
    accepts = [],
    ...more
  }: {
    page?: number
    accepts?: Case["accepts"]
    checkOnServer?: Case["checkOnServer"]
  } = {},
) =>
  define(
    `tasks of an event: ${name}`,
    script([EVENT, TASK], 0, [...KNOWN, ...actions], {
      ...(page && { page }),
    }),
    { check, accepts, ...more },
  )

const read = (value: unknown) => (typeof value === "string" ? value : "?")
/** The lines of these devices, each as "title: its texts". */
const lines =
  (expected: readonly string[], ...on: readonly number[]) =>
  ({ devices }: End): void => {
    for (const d of on) {
      const found = (devices[d]?.offers ?? [])
        .filter(({ closed }) => !closed)
        .map(({ fields, tasks }) => {
          const texts = tasks.map((one) => read(one.fields.text)).toSorted()
          return `${read(fields.title ?? fields.text)}: ${texts.join(", ")}`
        })
        .toSorted()
      demand(
        JSON.stringify(found) === JSON.stringify(expected),
        `${JSON.stringify(expected)} on device ${d}`,
        found,
      )
    }
  }
/** The tasks of the account, as "text on event". */
const areOn =
  (...expected: readonly string[]) =>
  ({ accounts: [account = []] }: End): void => {
    const found = account
      .filter(({ kind }) => kind === "task")
      .map(({ fields }) => {
        const owner = fields.owner as { personalEvent: string }
        const on = account.find((one) => one.record === owner.personalEvent)
        return `${read(fields.text)} on ${read(on?.fields.title)}`
      })
      .toSorted()
    demand(
      JSON.stringify(found) === JSON.stringify(expected),
      expected.join(", ") || "no task",
      found,
    )
  }
const nobodyOffers = offersNothing(0, 1)

/** Device 1 moved the task to There since, and device 0 hides it behind its own move. */
const HIDDEN = [during("changeOwner", THIRD, [move(1, THERE), sync(1)])]

/**
 * Both have the line "asked". Device 1 brings the task back, types "other" and moves it
 * to There. Device 0 presses while it reads the account: its own copy waits, on Here.
 */
const PRESSED = [
  write(0, "asked"),
  step(0),
  remove(1, task),
  sync(1),
  sync(0),
  bringBack(1),
  write(1, "other"),
  move(1, THERE),
  sync(1),
  during("press", 0),
]

const HIDES: readonly Case[] = [
  devices(
    "the task moved there while this device moved it elsewhere",
    [...HIDDEN, removeEvent(0, THERE), ...END],
    all(areOn(), lines(["There: old"], 0, 1)),
  ),
  devices(
    "the same, in pages of one item",
    [...HIDDEN, removeEvent(0, THERE), ...END],
    all(areOn(), lines(["There: old"], 0, 1)),
    { page: 1 },
  ),
  devices(
    "the same, and the answer to the deletion is lost",
    [...HIDDEN, removeEvent(0, THERE), loseAnswer(0), sync(1), ...END],
    all(areOn(), lines(["There: old"], 0, 1)),
  ),
  devices(
    "the same, and the student undoes the deletion",
    [...HIDDEN, removeEvent(0, THERE), undo(0), ...END],
    // The event is a new one, and the task is only in the line.
    all(areOn(), lines(["There: old"], 0, 1)),
  ),
  devices(
    "the same, and a copy of the phone sends the same deletion",
    [...HIDDEN, removeEvent(0, THERE), clone(0), ...END, sync(2)],
    all(areOn(), lines(["There: old"], 0, 1, 2)),
  ),
  devices(
    "the same, and the student signs out with the data before it is sent",
    [
      ...HIDDEN,
      removeEvent(0, THERE),
      { a: "signOut", d: 0, mode: "keep" },
      { a: "signIn", d: 0, account: 0, choice: "add" },
      ...END,
    ],
    all(areOn(), lines(["There: old"], 0, 1)),
  ),
  devices(
    "the event is deleted during the request that carries the move",
    [
      move(0, THIRD),
      move(1, THERE),
      sync(1),
      removeDuring(0, event, THERE),
      ...END,
    ],
    all(areOn(), lines(["There: old"], 0, 1)),
  ),
  devices(
    "a line is pressed during a request, and the event of the other text goes",
    [...PRESSED, removeEvent(0, THERE), ...END],
    all(
      areOn(),
      lines(["There: other", "asked: "], 0),
      lines(["There: other"], 1),
    ),
  ),
  devices(
    "the same, and the event that shows this copy goes first",
    [...PRESSED, removeEvent(0, HERE), removeEvent(0, HERE), ...END],
    all(areOn(), lines(["Here: ", "There: other"], 0, 1)),
  ),
  devices(
    "the same, and the event that shows this copy goes last",
    [...PRESSED, removeEvent(0, THERE), removeEvent(0, HERE), ...END],
    all(areOn(), lines(["Here: ", "There: other"], 0, 1)),
  ),
]

/**
 * Accepted (edge case 131): the account still has the task on the event that it left, and
 * hears of that deletion first. One line too many, on each device.
 */
const ONE_LINE: readonly Case[] = [
  devices(
    "a task leaves an event, which goes, then the task",
    [move(0, THIRD), removeEvent(0, HERE), remove(0, task), ...END],
    all(areOn(), lines(["Here: old"], 0, 1)),
  ),
  devices(
    "a task leaves an event, which goes, then its new event",
    [move(0, THIRD), removeEvent(0, HERE), removeEvent(0, THIRD - 1), ...END],
    all(areOn(), lines(["Here: old"], 0, 1)),
  ),
]
const NO_LINE: readonly Case[] = [
  devices(
    "a task leaves an event, then goes before that event",
    [move(0, THIRD), remove(0, task), removeEvent(0, HERE), ...END],
    all(areOn(), nobodyOffers),
  ),
  devices(
    "a task leaves an event, and its new event goes before that one",
    [move(0, THIRD), removeEvent(0, THIRD), removeEvent(0, HERE), ...END],
    all(areOn(), nobodyOffers),
  ),
  devices(
    "a task leaves an event, which goes, then the task, with a network",
    [
      move(0, THIRD),
      sync(0),
      removeEvent(0, HERE),
      sync(0),
      remove(0, task),
      ...END,
    ],
    all(areOn(), nobodyOffers),
  ),
  devices(
    "a task leaves an event, which goes alone",
    [move(0, THIRD), removeEvent(0, HERE), ...END],
    all(areOn("old on Third"), nobodyOffers),
  ),
  devices(
    "an event goes with its task",
    [removeEvent(0, HERE), ...END],
    all(areOn(), nobodyOffers),
  ),
  devices(
    "an event goes with a task added there without a network",
    [add(0, task, THERE), removeEvent(0, THERE), ...END],
    all(areOn("old on Here"), nobodyOffers),
  ),
]

/**
 * The press on a closed line says that it saw nothing (`seen` 0). With the real position,
 * it would write "asked" over "other", which the emptied tables did not show.
 */
const CLOSED: readonly Case[] = [
  devices(
    "a closed line is pressed on emptied tables, and the other text stays",
    [
      write(0, "asked"),
      step(0),
      remove(1, task),
      sync(1),
      sync(0),
      { a: "closeOffer", d: 0, n: 0 },
      bringBack(1),
      write(1, "other"),
      sync(1),
      sync(0),
      { a: "wipe", d: 0 },
      bringBack(0, { closed: true }),
      ...END,
    ],
    all(areOn("other on Here"), lines(["asked: "], 0), lines([], 1)),
  ),
]

export const SHOWN_TASKS: readonly Case[] = [
  ...HIDES,
  ...ONE_LINE,
  ...NO_LINE,
  ...CLOSED,
]

const [first, , answerLost, undone, copied, signedOut, , pressed, ...bothGo] =
  HIDES
const LOSES = [first, answerLost, undone, copied, signedOut, pressed]
const plain = NO_LINE.filter(({ name }) => name.endsWith("goes with its task"))

/** Each of these cases finds the planted bug. */
export const SHOWN_TASK_SPOTS = Object.entries({
  shownTasksOnlySome: [...LOSES, ...bothGo, ...ONE_LINE],
  shownTasksIgnored: [...LOSES, ...bothGo, ...ONE_LINE],
  shownTasksWaiting: [...LOSES, ...ONE_LINE],
  shownTasksNone: plain,
  restoreSeesAll: CLOSED,
}).flatMap(([bug, cases]) =>
  cases.flatMap((one) => (one ? [{ bug, one }] : [])),
)
