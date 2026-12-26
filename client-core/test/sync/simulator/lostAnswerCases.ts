import {
  add,
  addAgain,
  backUpServer,
  CALENDAR,
  type Case,
  clock,
  clone,
  color,
  define,
  ends,
  EVENT,
  loseCalendar,
  MARK,
  restoreServer,
  script,
  slow,
  step,
  sync,
  title,
  type,
  typeDuringAnswer,
  wait,
} from "./cases"
import { cut } from "./cutCreationCases"
import type { Exception } from "./judge"
import type { Action } from "./script"

// The answer to an earlier change is lost, and the server then forgets its id: the
// earlier value may stay when one of the three reasons is there too (D02, 2 (a)).
// Beside it, a value that takes over a wrong time, and D02, 2 (b) once more.

/** 180 days go by. */
const forget: Action = { a: "forget" }
/** The last request arrives once more, late. */
const arriveAgain: Action = { a: "replay", n: 0 }
const upgrade: Action = { a: "upgrade", d: 1 }
const A = type(0, "A")
const B = type(0, "B")
const C = type(0, "C")
const isLost = step(0, "loseAnswer")

const plays =
  (kinds: readonly number[], count: number, options: object = {}) =>
  (...actions: readonly Action[]) =>
    script(kinds, count, actions, options)
/** One phone, and an event that the account has. Its copy is device 1. */
const alone = plays([EVENT], 1, { devices: 1 })
/** Nothing is there yet, or the page ends after the creation. */
const empty = plays([EVENT], 0)
const cutAfterCreation = plays([EVENT], 0, cut)
const both = plays([EVENT], 1)
const calendars = plays([CALENDAR], 0)
/**
 * An edit arrives without any answer to its device, and that one is on an older
 * version. After the update it reads the whole account before it sends anything.
 */
const oldApp = { ...cut, oldApp: true }
const beforeUpdate = [add(1), type(1, "A"), step(1)]
const updated = plays([EVENT], 0, oldApp)

const earlier = (
  name: string,
  value: string,
  accepts: readonly Exception[],
  played: ReturnType<typeof script>,
) =>
  define(`lost answer: ${name}`, played, {
    accepts,
    check: ends("personalEvent", value),
  })

const EARLIER_STAYS: readonly Case[] = [
  earlier(
    "the later text goes 180 days later, with its clock forward",
    "A",
    ["forgotten"],
    alone(A, isLost, B, clock(0, 60), forget),
  ),
  earlier(
    "the later text is typed after the 180 days, and its clock goes forward",
    "A",
    ["forgotten"],
    alone(A, isLost, forget, B, clock(0, 60)),
  ),
  earlier(
    "the first request was slow, and the later text goes 180 days later",
    "A",
    ["forgotten"],
    alone(A, slow(0, 0, 5, title, "loseAnswer"), forget),
  ),
  earlier(
    "two later texts, and the last one goes 180 days later",
    "A",
    ["forgotten"],
    alone(A, isLost, B, C, clock(0, 60), forget),
  ),
  earlier(
    "a copy sends the later text 180 days later, with its clock forward",
    "A",
    ["forgotten"],
    alone(A, isLost, B, clone(0), clock(1, 60), forget, sync(1)),
  ),
  earlier(
    "a copy sends the earlier text again 180 days later, with its clock put back",
    "A",
    ["forgotten"],
    alone(A, clone(0), sync(0), B, sync(0), forget, clock(1, -300), sync(1)),
  ),
  earlier(
    "a new event, two edits, and its clock goes forward after the 180 days",
    "personalEvent title 1",
    ["forgotten"],
    empty(add(0), isLost, B, C, forget, clock(0, 60), sync(0)),
  ),
  // A change tells "up to which the device had read everything at that moment"
  // (D02, `seen`), the moment of typing: a page that comes later is too late.
  earlier(
    "the device reads the earlier text after it typed the later one",
    "A",
    ["forgotten"],
    updated(
      ...beforeUpdate,
      type(1, "B"),
      wait(1),
      arriveAgain,
      upgrade,
      forget,
      sync(1),
    ),
  ),
  // Read back while the first one still waited: the device cannot say that it saw it.
  earlier(
    "the device reads the earlier text before it types the later one",
    "A",
    ["forgotten"],
    updated(
      ...beforeUpdate,
      arriveAgain,
      upgrade,
      step(1),
      type(1, "B"),
      clock(1, 60),
      forget,
      sync(1),
    ),
  ),
  // Without any id that is forgotten.
  earlier(
    "a text takes over the wrong time of the one that it replaces",
    "B",
    ["clock"],
    both(A, clone(0), B, type(1, "C"), clock(2, -300), sync(2), sync(0)),
  ),
  earlier(
    "a text takes over the time of one whose request was slow",
    "B",
    ["delay"],
    both(A, clone(0), B, type(1, "C"), slow(2, 2, 60, color), sync(0)),
  ),
  earlier(
    "a creation went before its edit, and the clocks of both devices go forward",
    "A",
    ["clock"],
    cutAfterCreation(
      add(0),
      A,
      step(0),
      step(1),
      type(1, "B"),
      clock(0, 300),
      clock(1, 300),
      sync(0),
      sync(1),
    ),
  ),
]
/** The same as the simulator drew it, from the seed 31039170. */
const DRAWN: Case = define(
  "lost answer: a mark is read after the later one was chosen (seed 31039170)",
  plays([CALENDAR, 2, MARK], 1, oldApp)(
    add(1, 5, 5),
    {
      a: "slow",
      d: 0,
      kind: 5,
      n: 1,
      field: 10,
      e: 1,
      minutes: 0,
      fate: "loseRequest",
    },
    { a: "step", d: 1, tab: 1, fate: "ok" },
    { a: "edit", d: 1, kind: 2, n: 4, field: 2 },
    { a: "edit", d: 2, kind: 4, n: 4, field: 11 },
    arriveAgain,
    forget,
  ),
  { accepts: ["forgotten"], check: ends("classMark", "no", "exam") },
)
const RESTORED: readonly Case[] = [
  earlier(
    "an event is given back after a restore, before its edit, and a clock goes forward",
    "A",
    ["clock"],
    cutAfterCreation(
      backUpServer,
      add(0),
      sync(0),
      sync(1),
      A,
      restoreServer,
      step(0),
      step(0),
      step(1),
      step(1),
      type(1, "B"),
      clock(1, 300),
      sync(1),
      sync(0),
    ),
  ),
  define(
    "lost answer: a calendar is added again, and its later name goes 180 days later",
    calendars(
      add(0),
      sync(0),
      loseCalendar,
      addAgain(0),
      A,
      isLost,
      B,
      clock(0, 60),
      forget,
    ),
    { accepts: ["forgotten"], check: ends("calendar", "A", "name") },
  ),
]

/** Close to them, and the text typed last stays. */
export const LAST_STAYS: Readonly<
  Record<string, readonly [bug: string, played: ReturnType<typeof script>]>
> = {
  "the later text goes 180 days later": [
    "firstArrivalStays",
    alone(A, isLost, B, forget),
  ],
  "the later text goes 180 days later, with its clock put back": [
    "firstArrivalStays",
    alone(A, isLost, B, clock(0, -60), forget),
  ],
  "the clock went forward before the later text": [
    "firstArrivalStays",
    alone(A, isLost, clock(0, 60), B, forget),
  ],
  "a clock goes forward, and nothing is forgotten": [
    "noProof",
    alone(A, isLost, B, clock(0, 60)),
  ],
  "the answer came while the later text waited, and its clock goes forward": [
    "noRaise",
    alone(A, typeDuringAnswer(0, "B"), clock(0, 60), forget),
  ],
  "a copy sends the earlier text again 180 days later": [
    "lastArrivalWins",
    alone(A, clone(0), sync(0), B, sync(0), forget, sync(1)),
  ],
  "a copy sends the earlier text again 180 days later, with its clock forward":
    [
      "lastArrivalWins",
      alone(A, clone(0), sync(0), B, sync(0), forget, clock(1, 300), sync(1)),
    ],
  "a text takes over a wrong time, and another device types after that time": [
    "lastArrivalWins",
    both(
      A,
      clone(0),
      B,
      clock(2, -300),
      sync(2),
      type(1, "C"),
      sync(1),
      sync(0),
    ),
  ],
  "a text replaces one that a copy also sends": [
    "lastArrivalWins",
    both(A, clone(0), B, type(1, "C"), sync(1), sync(2), sync(0)),
  ],
}

export const LOST_ANSWERS: readonly Case[] = [
  ...EARLIER_STAYS,
  DRAWN,
  ...RESTORED,
]
