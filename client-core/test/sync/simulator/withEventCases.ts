import {
  add,
  all,
  backUpServer,
  bringBack,
  bringBackText,
  type Case,
  clone,
  define,
  demand,
  EVENT,
  lines,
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
const DAY = 24 * 60
const setClock = (d: number, minutes: number): Action => ({
  a: "clock",
  d,
  minutes,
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
    page,
    accepts = [],
  }: {
    before?: readonly Action[]
    page?: number
    accepts?: Case["accepts"]
  } = {},
) =>
  define(
    `gone with its event: ${name}`,
    script([EVENT, TASK], 0, [...before, ...actions], {
      ...(page && { page }),
    }),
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

/** The clock of device 0 changes by these minutes between its move and its deletion. */
const withClock = (minutes: number) => [
  move(0, THERE),
  setClock(0, minutes),
  removeEvent(0, THERE),
  move(1, THIRD),
  ...END,
]
/** The account forgets the first move, and gets it back without a time. */
const RESTORED = [
  backUpServer,
  move(0, THERE),
  sync(0),
  restoreServer,
  removeEvent(0, THERE),
  move(1, THIRD),
  ...END,
]
/** Here the move that is given back still waits when its event is deleted. */
const givenBack = (first: readonly Action[], last: readonly Action[]) => [
  backUpServer,
  ...first,
  move(0, THERE),
  sync(0),
  restoreServer,
  // It hears of the restore, then of the records.
  step(0),
  step(0),
  removeEvent(0, THERE),
  ...last,
  ...END,
]
const GIVEN_BACK = givenBack([], [move(1, THIRD)])
const GIVEN_BACK_LATER = givenBack([move(1, THIRD)], [])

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
    withClock(2 * DAY),
    staysOn("Third"),
  ),
  devices(
    "the clock goes back between the move and the deletion",
    withClock(-2 * DAY),
    isGone,
  ),
  // The two moves are five minutes apart: the server sees one minute, then none.
  devices(
    "the clock goes back, and the later move stays later by one minute",
    withClock(-4),
    staysOn("Third"),
  ),
  devices(
    "the clock goes back, and the two moves have the same time",
    withClock(-5),
    isGone,
  ),
  // A move that is given back has no time: it wins over none that the device had not seen.
  devices(
    "a restore of the server takes the move, and the event is deleted then",
    RESTORED,
    staysOn("Third"),
  ),
  devices(
    "the same, and the move waits to be given back",
    GIVEN_BACK,
    staysOn("Third"),
  ),
  devices(
    "the same, and the other device moved it earlier without the network",
    GIVEN_BACK_LATER,
    staysOn("Third"),
  ),
  devices(
    "the same, and this device had received the other move",
    [move(1, THIRD), sync(1), sync(0), ...givenBack([], [])],
    isGone,
  ),
  // The first event of the task looks like a later place, and this device had put it there.
  devices(
    "one phone alone, and its clock goes forward",
    [...GONE, setClock(0, 2 * DAY), sync(0), sync(1)],
    isGone,
  ),
  devices(
    "both events are deleted, one of them during the request, and a restore",
    [
      move(0, THERE),
      removeEvent(0, HERE),
      // There is the first one now.
      removeDuring(0, event, 0),
      restoreServer,
      ...END,
    ],
    // The other device gave them back before it heard, so their text is offered.
    areOn(),
    { accepts: ["restoredItem"] },
  ),
  devices(
    "a restore takes the move before its answer came, and it keeps its time",
    [
      move(1, THIRD),
      backUpServer,
      move(0, THERE),
      loseAnswer(0),
      restoreServer,
      removeEvent(0, THERE),
      ...END,
    ],
    isGone,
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

const tick = (d: number): Action => ({
  a: "edit",
  d,
  kind: task,
  n: 0,
  field: 1,
})
const rename = (d: number, n: number, value: string): Action => ({
  ...type(d, value),
  n,
})
const typeDuring = (d: number): Action => ({
  a: "slow",
  d,
  e: d,
  minutes: 0,
  kind: task,
  n: 0,
  field: title,
  fate: "ok",
})
const LAST = [sync(1), sync(0), sync(2), sync(0), sync(1), sync(2)]
/** Device 2 is a copy of device 0, and holds the move that the deletion replaced there. */
const COPY_MOVES = [
  move(0, THERE),
  clone(0),
  removeEvent(0, THERE),
  move(1, THIRD),
  sync(1),
  sync(0),
]
/** Device 2 is a copy of device 1, and holds what the deletion replaced there. */
const copyHolds = (change: Action) => [
  change,
  clone(1),
  move(0, THERE),
  sync(0),
  removeEvent(1, HERE),
  sync(1),
]
const isDone = ({ accounts: [account = []] }: End): void => {
  const tasks = account.filter(({ kind }) => kind === "task")
  demand(tasks.length === 1 && tasks[0]?.fields.done === true, "done", tasks)
}
const offersTyped = offers(2, "personalEvent", 1, "Here", "typed")

/**
 * The account answers `gone` to a change of the copy, and still has the task: only that
 * change is over. What the student does there since is kept.
 */
const OVER: readonly Case[] = [
  devices(
    "a copy sends the old move, and the student deletes the task meanwhile",
    [...COPY_MOVES, removeDuring(2, task, 0), ...LAST],
    isGone,
  ),
  devices(
    "a copy sends the old move, and a tick waits for the next request",
    [...COPY_MOVES, rename(2, HERE, "Here again"), tick(2), ...LAST],
    all(staysOn("Third"), isDone),
    { page: 1 },
  ),
  devices(
    "a copy sends the old move, and a text waits for the next request",
    [...COPY_MOVES, rename(2, HERE, "Here again"), write(2, "typed"), ...LAST],
    staysOn("Third", "typed"),
    { page: 1 },
  ),
  // The later text replaced the old one on that screen, so nobody misses it.
  devices(
    "a copy sends an old text, and the student types another one meanwhile",
    [write(0, "typed"), ...COPY_MOVES, typeDuring(2), ...LAST],
    nobodyOffers,
  ),
  devices(
    "a copy sends an old text, and the student deletes the task meanwhile",
    [...copyHolds(write(1, "typed")), removeDuring(2, task, 0), ...LAST],
    isGone,
  ),
  devices(
    "a copy sends an old text, and a tick waits for the next request",
    [
      ...copyHolds(write(1, "typed")),
      rename(2, THERE, "There again"),
      tick(2),
      ...LAST,
    ],
    all(areOn("old on There again"), isDone, offersNothing(0, 1), offersTyped),
    { page: 1 },
  ),
  devices(
    "a copy sends an old tick, and the student deletes the task meanwhile",
    [...copyHolds(tick(1)), removeDuring(2, task, 0), ...LAST],
    isGone,
  ),
]

/** A text of the change that is over is still on the screen: it needs no line. */
const SHOWN: readonly Case[] = [
  devices(
    "a copy sends an old text, and the account has the same one",
    [write(0, "typed"), ...COPY_MOVES, write(1, "typed"), ...LAST],
    staysOn("Third", "typed"),
  ),
  devices(
    "a copy sends a text that was typed back as it was",
    [write(0, "X"), write(0, "old"), ...COPY_MOVES, ...LAST],
    staysOn("Third"),
  ),
  devices(
    "a copy sends an old creation, and the text typed since is taken",
    [
      write(0, "first"),
      sync(0),
      remove(1, task, 0),
      sync(1),
      sync(0),
      bringBack(0),
      move(0, THERE),
      clone(0),
      removeEvent(0, THERE),
      bringBack(1),
      move(1, THIRD),
      sync(1),
      sync(0),
      write(2, "second"),
      ...LAST,
    ],
    all(areOn("second on Third"), offers(2, "personalEvent", 0, "There")),
  ),
]
/** The deleted event has a line for its own text. The task is alive, and is not in it. */
const eventTyped = devices(
  "a copy sends the old move, and the deleted event has a text that nobody saw",
  [...COPY_MOVES, rename(2, THERE, "There typed"), ...LAST],
  all(areOn("old on Third"), offers(2, "personalEvent", 0, "There typed")),
)
/**
 * The account took "first" for the task that both phones brought back. The copy hears it
 * while it deletes the event of that task, so "asked" is on no screen any more. Two rules
 * keep it, each in a line: the change that is over, and the line that it came from.
 */
const meetsDeletion = devices(
  "a copy sends an old text of a task brought back, and deletes its event meanwhile",
  [
    write(0, "first"),
    sync(0),
    remove(1, task, 0),
    sync(1),
    write(0, "asked"),
    sync(0),
    bringBackText(0, "asked"),
    move(0, THERE),
    clone(0),
    removeEvent(0, THERE),
    bringBack(1),
    move(1, THIRD),
    sync(1),
    sync(0),
    removeDuring(2, event, THIRD),
    sync(2),
  ],
  lines(2, "There", "asked", "Third"),
)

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
  devices("the clock goes forward, for the judge", withClock(2 * DAY), null),
  devices("the clock goes back a little, for the judge", withClock(-4), null),
  devices("a restore takes the move, for the judge", GIVEN_BACK, null),
  devices(
    "a restore takes the move, which was the later one, for the judge",
    GIVEN_BACK_LATER,
    null,
  ),
  // The copy never heard of what the first phone did after the copy was made.
  devices(
    "the first phone moved it after the copy, whose clock goes forward, for the judge",
    [
      clone(0),
      move(0, THIRD),
      sync(0),
      move(2, THERE),
      setClock(2, 2 * DAY),
      removeEvent(2, THERE),
      ...LAST,
    ],
    null,
  ),
  devices(
    "the first phone moved it after the copy, whose move a restore takes, for the judge",
    [
      clone(0),
      move(0, THIRD),
      backUpServer,
      move(2, THERE),
      sync(2),
      restoreServer,
      step(2),
      step(2),
      removeEvent(2, THERE),
      sync(0),
      ...LAST,
    ],
    null,
  ),
]
/** The copy knows what the first phone did before the copy was made. */
const knownToCopy = devices(
  "a copy of a phone whose answer was lost, and its clock goes forward",
  [
    move(0, THIRD),
    step(0, "loseAnswer"),
    clone(0),
    move(2, THERE),
    setClock(2, 2 * DAY),
    removeEvent(2, THERE),
    ...LAST,
  ],
  isGone,
)

const [, between] = STAYS
const [earlier, itself, , earlierWithText] = GOES
const copyStillHolds = BETWEEN[3]
const copyTicks = OVER[5]
const sameTime = BETWEEN.find(({ name }) => name.endsWith("the same time"))
const [attachedLater, , attachedEarlier, , attachedItself] = ATTACHED
/** What each bug of `withEventBugs.ts` breaks. */
export const WITH_EVENT_SPOTS = Object.entries({
  goneFlagNotSent: [...STAYS, attachedLater],
  goneFlagIgnored: [...STAYS, attachedLater, ...FOR_THE_JUDGE],
  goneFlagNow: [between],
  goneFlagStaysEqual: [sameTime],
  goneFlagWins: [earlier, earlierWithText, attachedEarlier],
  goneFlagForItself: [itself, attachedItself],
  goneTakesItem: OVER,
  goneTakesOthers: OVER,
  goneSaysNothing: [copyStillHolds, copyTicks],
  goneOffersShown: SHOWN,
  goneOffersLiving: [eventTyped],
}).flatMap(([bug, cases]) =>
  cases.flatMap((one) => (one ? [{ bug, one }] : [])),
)

export const WITH_EVENT: readonly Case[] = [
  ...STAYS,
  ...GOES,
  ...ATTACHED,
  ...BETWEEN,
  ...OVER,
  ...SHOWN,
  eventTyped,
  meetsDeletion,
  knownToCopy,
  ...FOR_THE_JUDGE,
]
