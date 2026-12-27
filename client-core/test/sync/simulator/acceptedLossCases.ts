import {
  add,
  bringBack,
  bringBackText,
  type Case,
  define,
  demand,
  EVENT,
  remove,
  script,
  step,
  sync,
  TASK,
  type,
  wait,
} from "./cases"
import { typeTask } from "./lineCases"
import type { Action, Script } from "./script"
import type { End } from "./world"

// The losses 15 and 16 of D02, and the stories beside them that must lose nothing.

type Spot = { readonly bug: string; readonly one: Case }
const [event, task] = [0, 1]

/** The student presses [Restaurer] while a request of the same device is on its way. */
const pressDuring = (d: number, n = 0): Action => ({
  a: "slow",
  d,
  e: d,
  does: "press",
  minutes: 0,
  kind: event,
  n,
  field: 0,
  fate: "ok",
})
/** The account is full when the text of the first press arrives. */
const pressWhenFull: readonly Action[] = [
  { a: "fillAccounts", isFull: true },
  bringBack(0),
  sync(0),
  { a: "fillAccounts", isFull: false },
]

/** Whether device 0 has this text on the screen or in a line, open or closed. */
const has =
  (text: string, isThere = true) =>
  ({ devices: [device] }: End): void => {
    const { records = [], offers = [] } = device ?? {}
    const found = [
      ...records,
      ...offers.flatMap((line) => [line, ...line.tasks]),
    ].map(({ fields }) => fields["title"] ?? fields["text"])
    demand(
      found.includes(text) === isThere,
      `${isThere ? "" : "no "}"${text}" on device 0`,
      found,
    )
  }

/** In a line that the student finds in the list. */
const isListed =
  (text: string) =>
  ({ devices: [device] }: End): void => {
    const open = (device?.offers ?? []).filter(({ closed }) => !closed)
    const found = open.map(({ fields }) => fields["title"])
    demand(found.includes(text), `"${text}" in an open line`, found)
  }

/**
 * Device 0 deletes an event whose title it typed, and whose task has a line already.
 * Device 1 types another title there, so that deletion comes back with it later.
 */
const offered = (
  actions: readonly Action[],
  more: Partial<Script> = {},
): Script =>
  script(
    [EVENT, TASK],
    0,
    [
      add(0),
      add(0, task),
      sync(0),
      sync(1),
      typeTask(0, "typed"),
      remove(1, task),
      sync(1),
      sync(0),
      type(0, "asked"),
      remove(0),
      type(1, "other"),
      sync(1),
      ...actions,
    ],
    more,
  )
/** Device 1 brings the other text back first. Then device 0 gets its answer. */
const otherWins = [sync(1), bringBack(1), sync(1), sync(0)]

// --- D02, 15 (b): the line became an ordinary one again -----------------------

const afterDays = (days: number) =>
  offered([
    { ...type(1, "later"), n: 1 },
    pressDuring(0),
    wait(days * 24),
    ...otherWins,
  ])
const ENDED = define(
  "accepted: a deletion makes the line an ordinary one again, its 30 days end, and the text loses",
  afterDays(31),
  { accepts: ["lineEnded"], check: has("asked", false) },
)
const STILL_THERE = define(
  "accepted: a deletion makes the line an ordinary one again, and the text loses after 29 days",
  afterDays(29),
  { check: isListed("asked") },
)

// --- D02, 16: one text brought back twice -------------------------------------

const typeOver = (n: number, d = 0, value = "changed"): Action => ({
  ...type(d, value),
  n,
})
const [FIRST, SECOND] = [0, 1]
const twice = (press: readonly Action[], ...change: readonly Action[]) =>
  offered([...press, bringBackText(0, "asked"), ...change, ...otherWins])

const DURING = "accepted: brought back during a request"
const FULL = "accepted: brought back while the account is full"
const during = [pressDuring(0)]
const LOST: readonly Case[] = [
  define(
    `${DURING} and once more, then the second copy is changed`,
    twice(during, typeOver(SECOND)),
    { accepts: ["broughtBackTwice"], check: has("asked", false) },
  ),
  define(
    `${DURING} and once more, then the second copy is deleted`,
    twice(during, remove(0, event, SECOND)),
    { accepts: ["broughtBackTwice"], check: has("asked", false) },
  ),
  // The judge lets these two pass: the student typed over the text, or deleted it.
  define(
    `${FULL} and once more, then the second copy is changed`,
    twice(pressWhenFull, typeOver(SECOND)),
    { check: has("asked", false) },
  ),
  define(
    `${FULL} and once more, then the second copy is deleted`,
    twice(pressWhenFull, remove(0, event, SECOND)),
    { check: has("asked", false) },
  ),
]

/**
 * With a third device, and one item in each answer: every device changes the copy that it
 * brought back, and the first copy of device 0 takes their texts.
 */
const BY_THREE = define(
  "accepted: brought back twice, and the first copy takes the texts of two other devices",
  offered(
    [
      ...pressWhenFull,
      bringBackText(0, "asked"),
      typeOver(SECOND),
      sync(0),
      sync(1),
      sync(2),
      bringBackText(1, "other"),
      typeOver(SECOND, 1, "laptop"),
      sync(1),
      sync(2),
      { ...bringBackText(2, "other"), closed: true },
      typeOver(2, 2, "tablet"),
      sync(2),
      typeOver(SECOND, 1, "laptop again"),
      sync(1),
      step(0),
      step(0),
      bringBackText(0, "other"),
      sync(0),
    ],
    { devices: 3, page: 1 },
  ),
  { check: has("asked", false) },
)

const kept = (name: string, press: readonly Action[]): readonly Case[] => [
  define(`${name}, only once`, offered([...press, ...otherWins]), {
    check: isListed("asked"),
  }),
  define(`${name} and once more, and no copy is changed`, twice(press), {
    check: has("asked"),
  }),
  define(
    `${name} and once more, then the first copy is changed`,
    twice(press, typeOver(FIRST)),
    { check: has("asked") },
  ),
  define(
    `${name} and once more, then the first copy is deleted`,
    twice(press, remove(0, event, FIRST)),
    { check: has("asked") },
  ),
]
const KEPT = [...kept(DURING, during), ...kept(FULL, pressWhenFull)]

export const ACCEPTED_LOSS_CASES: readonly Case[] = [
  ENDED,
  STILL_THERE,
  ...LOST,
  BY_THREE,
  ...KEPT,
]

// What each excuse must not hide: a bug that loses the text one step before it.
export const ACCEPTED_LOSS_SPOTS: readonly Spot[] = [
  { bug: "lineEndsEarly", one: STILL_THERE },
  ...KEPT.map((one) => ({ bug: "restoredTextLost", one })),
]
