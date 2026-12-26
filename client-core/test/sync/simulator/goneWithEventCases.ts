import {
  add,
  all,
  backUpServer,
  type Case,
  clone,
  define,
  demand,
  EVENT,
  offers,
  offersNothing,
  remove,
  removeDuring,
  restoreServer,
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

// Device 0 moves the task from Here to There, then deletes There before the account has
// taken the move. So the task goes only because its event does, and its deletion says so
// (`withEvent`). Device 1 moves the task to Third: that later move wins (D02).

const [event, task] = [0, 1]
/** The events, in the order of their creation. */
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
const setClock = (d: number, days: number): Action => ({
  a: "clock",
  d,
  minutes: days * 24 * 60,
})

const EVENTS = [
  add(0, event),
  add(0, event),
  add(0, event),
  named(HERE, "Here"),
  named(THERE, "There"),
  named(THIRD, "Third"),
]
const NEW_TASK = [add(0, task, HERE), write(0, "old")]
const KNOWN = [...EVENTS, ...NEW_TASK, sync(0), sync(1)]
/** What device 0 does without a network. */
const GONE = [move(0, THERE), removeEvent(0, THERE)]
const END = [sync(1), sync(0), sync(1)]

const devices = (
  name: string,
  actions: readonly Action[],
  check: Case["check"],
  {
    before = KNOWN,
    count = 2,
    accepts = [],
  }: {
    before?: readonly Action[]
    count?: number
    accepts?: Case["accepts"]
  } = {},
) =>
  define(
    `gone with its event: ${name}`,
    script([EVENT, TASK], 0, [...before, ...actions], { devices: count }),
    { check, accepts },
  )

const read = (value: unknown) => (typeof value === "string" ? value : "?")
/** The tasks of the account, as "text on event", and the same ones on every screen. */
const areOn =
  (...expected: readonly string[]) =>
  ({ accounts: [account = []], devices }: End): void => {
    for (const records of [account, ...devices.map((one) => one.records)]) {
      const found = records
        .filter(({ kind }) => kind === "task")
        .map(({ fields }) => {
          const owner = fields.owner as { personalEvent: string }
          const event = records.find(
            (one) => one.record === owner.personalEvent,
          )
          return `${read(fields.text)} on ${read(event?.fields.title)}`
        })
        .toSorted()
      demand(
        JSON.stringify(found) === JSON.stringify(expected),
        `${expected.join(", ") || "no task"} everywhere`,
        found,
      )
    }
  }
const nobodyOffers = (end: End) =>
  offersNothing(...end.devices.map((_, d) => d))(end)
const staysOn = (name: string, text = "old") =>
  all(areOn(`${text} on ${name}`), nobodyOffers)
const isGone = all(areOn(), nobodyOffers)
const isGoneAndOffered = all(
  areOn(),
  offers(0, "task", 0, "important"),
  offers(1, "task", 0, "important"),
)

/** Another device moved the task later, and the account knows it: the task stays. */
const STAYS: readonly Case[] = [
  devices(
    "it stays where another device moved it later",
    [...GONE, move(1, THIRD), ...END],
    staysOn("Third"),
  ),
  devices(
    "the other device moves it before the deletion, and after the move",
    [move(0, THERE), move(1, THIRD), sync(1), removeEvent(0, THERE), sync(0)],
    staysOn("Third"),
  ),
  devices(
    "the answer of the move is lost",
    [
      move(0, THERE),
      loseAnswer(0),
      sync(1),
      removeEvent(0, THERE),
      move(1, THIRD),
      ...END,
    ],
    staysOn("Third"),
  ),
  devices(
    "the event is deleted while the move is on its way, and the answer is lost",
    [
      move(0, THERE),
      { ...removeDuring(0, event, THERE), fate: "loseAnswer" },
      sync(1),
      move(1, THIRD),
      ...END,
    ],
    staysOn("Third"),
  ),
  devices(
    "a new task, and the answer of its creation is lost",
    [...NEW_TASK, loseAnswer(0), sync(1), ...GONE, move(1, THIRD), ...END],
    staysOn("Third"),
    { before: [...EVENTS, sync(0), sync(1)] },
  ),
  devices(
    "a copy of the phone sends the same deletion",
    [...GONE, clone(0), move(1, THIRD), ...END, sync(2)],
    staysOn("Third"),
  ),
  devices(
    "the other device moved it back to its first event",
    [
      move(0, THERE),
      loseAnswer(0),
      sync(1),
      removeEvent(0, THERE),
      move(1, HERE),
      ...END,
    ],
    staysOn("Here"),
  ),
]

/** A deletion like any other. */
const GOES: readonly Case[] = [
  devices(
    "the other device moved it earlier",
    [move(1, THIRD), ...GONE, ...END],
    isGone,
  ),
  devices(
    "the student deletes the task itself",
    [move(0, THERE), remove(0, task), move(1, THIRD), ...END],
    isGone,
  ),
  devices(
    "the student deletes the task itself, then its event",
    [
      move(0, THERE),
      remove(0, task),
      removeEvent(0, THERE),
      move(1, THIRD),
      ...END,
    ],
    isGone,
  ),
  devices(
    "the other device moved it earlier, and typed a text",
    [move(1, THIRD), write(1, "important"), ...GONE, ...END],
    isGoneAndOffered,
  ),
  devices(
    "the other device typed a text, and did not move it",
    [...GONE, write(1, "important"), ...END],
    isGoneAndOffered,
  ),
  devices("one phone alone", [...GONE, sync(0), sync(1)], isGone),
  // Accepted (edge case 122): the text was on the screen of the device that deleted it.
  devices(
    "the account hears of the deletion before the later move",
    [...GONE, move(1, THIRD), sync(0), sync(1), sync(0)],
    isGone,
  ),
  devices(
    "the same, and the later move puts it back on its first event",
    [...GONE, move(1, THIRD), move(1, HERE), sync(0), sync(1), sync(0)],
    isGone,
  ),
  devices(
    "the account had taken the move, and hears of the deletion before the later one",
    [
      move(0, THERE),
      sync(0),
      sync(1),
      removeEvent(0, THERE),
      move(1, THIRD),
      sync(0),
      sync(1),
      sync(0),
    ],
    isGone,
  ),
]

/** A task whose class is gone, that the student puts on an event on two devices. */
const WITHOUT_CLASS = {
  before: [add(0, task), write(0, "old"), ...EVENTS, sync(0), sync(1)],
}
const ATTACHED: readonly Case[] = [
  devices(
    "a task of a class, that the other device attached to another event later",
    [...GONE, move(1, THIRD), ...END],
    staysOn("Third"),
    WITHOUT_CLASS,
  ),
  devices(
    "the same, and the answer of the first one is lost",
    [
      move(0, THERE),
      loseAnswer(0),
      sync(1),
      removeEvent(0, THERE),
      move(1, THIRD),
      ...END,
    ],
    staysOn("Third"),
    WITHOUT_CLASS,
  ),
  devices(
    "a task of a class, that the other device attached to another event earlier",
    [move(1, THIRD), ...GONE, ...END],
    isGone,
    WITHOUT_CLASS,
  ),
  // Accepted (edge case 122).
  devices(
    "a task of a class, and the account hears of the deletion first",
    [...GONE, move(1, THIRD), sync(0), sync(1), sync(0)],
    isGone,
    WITHOUT_CLASS,
  ),
  devices(
    "a task of a class, that the student deletes itself",
    [move(0, THERE), remove(0, task), move(1, THIRD), ...END],
    isGone,
    WITHOUT_CLASS,
  ),
]

const COPIED = [
  write(0, "typed"),
  move(0, THERE),
  clone(0),
  removeEvent(0, THERE),
  move(1, THIRD),
]

/** What else can happen between the two. */
const BETWEEN: readonly Case[] = [
  devices(
    "the answer of the deletion is lost, and it is sent again",
    [...GONE, move(1, THIRD), sync(1), loseAnswer(0), sync(0), sync(1)],
    staysOn("Third"),
  ),
  devices(
    "the same, and the task moves once more in between",
    [
      ...GONE,
      move(1, THIRD),
      sync(1),
      loseAnswer(0),
      sync(1),
      move(1, HERE),
      ...END,
    ],
    staysOn("Here"),
  ),
  // This device reads the later move while its deletion waits, and leaves it out. The
  // answer to the deletion brings the task again.
  devices(
    "the later move comes while the deletion waits",
    [
      move(0, THERE),
      move(1, THIRD),
      sync(1),
      removeDuring(0, event, THERE),
      ...END,
    ],
    staysOn("Third"),
  ),
  // The deletion of the event throws this text away, and the copy offers it. A text that
  // the account has before the deletion stays.
  devices(
    "a copy of the phone from before the deletion still holds a text",
    [...COPIED, sync(1), sync(0), sync(2), sync(1), sync(0)],
    all(
      areOn("old on Third"),
      offersNothing(0, 1),
      offers(2, "personalEvent", 1, "There", "typed"),
    ),
  ),
  devices(
    "the same, and the copy sends its text first",
    [...COPIED, sync(1), sync(2), sync(0), sync(1), sync(2)],
    staysOn("Third", "typed"),
  ),
  // Accepted: the student saw this text in the event that they deleted.
  devices(
    "a text typed here before the move goes with the event",
    [write(0, "typed"), ...GONE, move(1, THIRD), ...END],
    staysOn("Third"),
  ),
  devices(
    "the deletion is undone, and the task is on both events",
    [...GONE, undo(0), move(1, THIRD), ...END],
    all(areOn("old on There", "old on Third"), nobodyOffers),
  ),
  devices(
    "the clock goes forward between the move and the deletion",
    [
      move(0, THERE),
      setClock(0, 2),
      removeEvent(0, THERE),
      move(1, THIRD),
      ...END,
    ],
    staysOn("Third"),
  ),
  devices(
    "the clock goes back between the move and the deletion",
    [
      move(0, THERE),
      setClock(0, -2),
      removeEvent(0, THERE),
      move(1, THIRD),
      ...END,
    ],
    isGone,
  ),
  // A move that is given back has no time: it wins over none that the device had not seen.
  devices(
    "a restore of the server takes the move, and the event is deleted then",
    [
      backUpServer,
      move(0, THERE),
      sync(0),
      restoreServer,
      removeEvent(0, THERE),
      move(1, THIRD),
      ...END,
    ],
    staysOn("Third"),
  ),
  // Accepted (D02): what a restore took is given back without a time, and beats nothing.
  devices(
    "a restore of the server takes the later move, which is given back first",
    [
      backUpServer,
      ...GONE,
      move(1, THIRD),
      sync(1),
      restoreServer,
      sync(1),
      sync(0),
      sync(1),
    ],
    isGone,
  ),
]

/** The rules of the judge find what is wrong: these have no check of their own. */
const FOR_THE_JUDGE: readonly Case[] = [
  devices(
    "another device moved it later, for the judge",
    [...GONE, move(1, THIRD), ...END],
    null,
  ),
  // At the end it is on the event that it was created on: that one is not the later move.
  devices(
    "another device moved it twice, and back to its first event, for the judge",
    [...GONE, move(1, THIRD), move(1, HERE), ...END],
    null,
  ),
]

const [, between] = STAYS
const [earlier, itself, , earlierWithText] = GOES
const [attachedLater, , attachedEarlier, , attachedItself] = ATTACHED
/** What each bug of `goneWithEventBugs.ts` breaks. */
export const GONE_WITH_EVENT_SPOTS = Object.entries({
  goneFlagNotSent: [...STAYS, attachedLater],
  goneFlagIgnored: [...STAYS, attachedLater, ...FOR_THE_JUDGE],
  goneFlagNow: [between],
  goneFlagWins: [earlier, earlierWithText, attachedEarlier],
  goneFlagForItself: [itself, attachedItself],
}).flatMap(([bug, cases]) =>
  cases.flatMap((one) => (one ? [{ bug, one }] : [])),
)

export const GONE_WITH_EVENT: readonly Case[] = [
  ...STAYS,
  ...GOES,
  ...ATTACHED,
  ...BETWEEN,
  ...FOR_THE_JUDGE,
]
