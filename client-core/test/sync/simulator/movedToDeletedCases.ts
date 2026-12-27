import {
  add,
  all,
  backUpServer,
  bringBack,
  canRead,
  type Case,
  define,
  demand,
  ends,
  EVENT,
  holds,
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
} from "./cases"
import type { Action, Script } from "./script"
import type { End } from "./world"

// A task goes to an event that the account has already deleted (D02). It is deleted too,
// and offered back, whichever of the two comes first. `movedTaskCases.ts` has the other
// order.

const [event, task] = [0, 1]
/** The events, in the order of their creation. */
const [HERE, THERE, ELSEWHERE] = [0, 1, 2]

const named = (n: number, value: string): Action => ({ ...type(0, value), n })
const write = (d: number, value: string) => type(d, value, title, task)
const moveTo = (d: number, to: number): Action => ({
  a: "changeOwner",
  d,
  n: 0,
  to,
})
/** Device 0 moves the task while its request is on its way: the answer comes first. */
const moveDuring = (to: number): Action => ({
  a: "slow",
  d: 0,
  e: 0,
  does: "changeOwner",
  minutes: 0,
  kind: task,
  n: 0,
  field: to,
  fate: "ok",
})
const writeDuring = (value: string): Action => ({
  a: "step",
  d: 0,
  fate: "ok",
  busy: { before: 0, kind: task, n: 0, field: title, value },
})
const removeEvent = (d: number, n: number) => remove(d, event, n)
/** Device 1 deletes an event, and device 0 has not heard of it. */
const deletedThere = [removeEvent(1, THERE), sync(1)]

const devices = (
  name: string,
  actions: readonly Action[],
  { check, ...more }: Partial<Omit<Case, "name" | "script">>,
  settings: Partial<Script> = {},
) =>
  define(
    `move to a deleted event: ${name}`,
    script(
      [EVENT, TASK],
      0,
      [
        add(0, event),
        add(0, event),
        add(0, event),
        named(HERE, "Here"),
        named(THERE, "There"),
        named(ELSEWHERE, "Elsewhere"),
        add(0, task, HERE),
        write(0, "old"),
        sync(0),
        sync(1),
        ...actions,
      ],
      settings,
    ),
    { check: check ?? null, ...more },
  )

/** The task is live, with this text, on the event of this title. */
const isOn =
  (name: string, text: string) =>
  ({ accounts: [account = []] }: End): void => {
    const on = account.find(
      ({ kind, fields }) => kind === "personalEvent" && fields.title === name,
    )
    const tasks = account.filter(({ kind }) => kind === "task")
    const found = tasks.map(({ fields }) => [fields.owner, fields.text])
    demand(
      JSON.stringify(found) ===
        JSON.stringify([[{ personalEvent: on?.record }, text]]),
      `one task, ${text}, on ${name}`,
      found,
    )
  }

/** Device 0 offers the event with its task, and device 1, which deleted it, the task. */
const bothOffer = (here: string, there = here) =>
  all(
    offers(0, "personalEvent", 1, "There", here),
    offers(1, "task", 0, there),
    holds("task"),
  )

/** "There" is made after the backup, and device 1 deletes it. Device 0 has not heard it. */
const deletedSinceTheBackUp = (...others: readonly Action[]) => [
  add(0, event),
  named(HERE, "Here"),
  add(0, task, HERE),
  write(0, "old"),
  sync(0),
  sync(1),
  backUpServer,
  add(0, event),
  named(THERE, "There"),
  sync(0),
  sync(1),
  ...others,
  ...deletedThere,
]

/** The task is live in this account and on these devices, on an event that nobody has. */
export const isAlone =
  (account: number, ...on: readonly number[]) =>
  ({ accounts, devices: shown }: End): void => {
    for (const records of [
      accounts[account] ?? [],
      ...on.map((d) => shown[d]?.records ?? []),
    ]) {
      const tasks = records.filter(({ kind }) => kind === "task")
      demand(
        tasks.length === 1 &&
          tasks.every(
            ({ fields }) =>
              fields.text === "old" &&
              !records.some(
                ({ record }) =>
                  JSON.stringify(fields.owner) ===
                  JSON.stringify({ personalEvent: record }),
              ),
          ),
        "one task, old, without its event",
        tasks,
      )
    }
  }

const aloneAfter = (
  name: string,
  actions: readonly Action[],
  expected: Partial<Omit<Case, "name" | "script">>,
  settings: Partial<Script> = {},
) =>
  define(
    `move to a deleted event: ${name}`,
    script([EVENT, TASK], 0, actions, settings),
    expected,
  )

export const MOVED_TO_DELETED: readonly Case[] = [
  devices(
    "every device that held the task offers it",
    [...deletedThere, moveTo(0, THERE), sync(0), sync(1)],
    { check: bothOffer("old") },
  ),
  devices(
    "the same, with the text typed before the move",
    [
      ...deletedThere,
      write(0, "important"),
      moveTo(0, THERE),
      sync(0),
      sync(1),
    ],
    { check: bothOffer("important") },
  ),
  devices(
    "the text typed after the move is offered where it was typed",
    [
      ...deletedThere,
      moveTo(0, THERE),
      write(0, "important"),
      sync(0),
      sync(1),
    ],
    { check: bothOffer("important", "old") },
  ),
  devices(
    "the text that another device typed is offered on both",
    [
      write(1, "important"),
      ...deletedThere,
      moveTo(0, THERE),
      sync(0),
      sync(1),
    ],
    { check: bothOffer("important") },
  ),
  devices(
    "the event of the task is deleted afterwards",
    [
      ...deletedThere,
      moveTo(0, THERE),
      sync(0),
      removeEvent(0, HERE),
      sync(0),
      sync(1),
    ],
    { check: bothOffer("old") },
  ),
  devices(
    "the last of two moves leaves alone",
    [...deletedThere, moveTo(0, THERE), moveTo(0, ELSEWHERE), sync(0), sync(1)],
    { check: all(isOn("Elsewhere", "old"), offersNothing(0, 1)) },
  ),
  devices(
    "a first move left alone, and [Restaurer] puts the task where the last one did",
    [
      ...deletedThere,
      moveTo(0, THERE),
      step(0, "loseAnswer"),
      moveTo(0, ELSEWHERE),
      sync(0),
      bringBack(0),
      sync(0),
      sync(1),
    ],
    { check: all(isOn("Elsewhere", "old"), offersNothing(0, 1)) },
  ),
  devices(
    "an older move than the last one loses, and the task stays",
    [
      moveTo(0, THERE),
      moveTo(1, ELSEWHERE),
      sync(1),
      ...deletedThere,
      sync(0),
      sync(1),
    ],
    { check: all(isOn("Elsewhere", "old"), offersNothing(0, 1)) },
  ),
  // It says nothing about its end: the judge alone misses a task that is gone.
  devices(
    "an older move than the last one deletes nothing for the judge",
    [
      moveTo(0, THERE),
      moveTo(1, ELSEWHERE),
      sync(1),
      ...deletedThere,
      sync(0),
      sync(1),
    ],
    {},
  ),
  devices(
    "a later move than the last one wins, and the task is offered",
    [
      moveTo(1, ELSEWHERE),
      sync(1),
      ...deletedThere,
      moveTo(0, THERE),
      sync(0),
      sync(1),
    ],
    { check: bothOffer("old") },
  ),
  // The deletion of the event arrives while something still waits for the task: the
  // account has the task, and only its own deletion takes it away.
  devices(
    "the deletion of the event arrives before the move leaves",
    [...deletedThere, moveDuring(THERE), sync(0), sync(1)],
    { check: all(offers(0, "task", 0, "old"), offers(1, "task", 0, "old")) },
  ),
  devices(
    "the same, with a text typed before the move",
    [
      ...deletedThere,
      write(0, "important"),
      moveDuring(THERE),
      sync(0),
      sync(1),
    ],
    {
      // In pages of 1, the line of device 0 is the one of the event.
      check: all(canRead(0, "important"), canRead(1, "important")),
    },
  ),
  devices(
    "a text typed while an older move loses stays with the task",
    [
      moveTo(0, THERE),
      moveTo(1, ELSEWHERE),
      sync(1),
      ...deletedThere,
      writeDuring("important"),
      sync(0),
      sync(1),
    ],
    { check: all(isOn("Elsewhere", "important"), offersNothing(0, 1)) },
  ),
  // The server forgets the move, and device 0 sends it again without a time.
  devices(
    "a move sent again after a restore of the server",
    [
      backUpServer,
      moveTo(0, THERE),
      sync(0),
      restoreServer,
      ...deletedThere,
      sync(0),
      sync(1),
    ],
    { check: bothOffer("old") },
  ),
  devices(
    "a move sent again after a restore by a phone that only received it",
    [
      backUpServer,
      moveTo(0, THERE),
      sync(0),
      sync(2),
      restoreServer,
      ...deletedThere,
      sync(2),
      sync(0),
      sync(1),
    ],
    { check: bothOffer("old") },
    { devices: 3 },
  ),
  devices(
    "a move sent again after a restore loses to one of another device",
    [
      backUpServer,
      moveTo(0, THERE),
      sync(0),
      restoreServer,
      moveTo(1, ELSEWHERE),
      ...deletedThere,
      sync(0),
      sync(1),
    ],
    { check: all(isOn("Elsewhere", "old"), offersNothing(1)) },
  ),
  devices(
    "[Restaurer] gives the event back with the task",
    [
      ...deletedThere,
      moveTo(0, THERE),
      sync(0),
      sync(1),
      bringBack(0),
      sync(0),
      sync(1),
    ],
    { check: all(isOn("There", "old"), offersNothing(0, 1)) },
  ),
  devices(
    "[Restaurer] of the task alone, then of its event",
    [
      ...deletedThere,
      moveTo(0, THERE),
      sync(0),
      sync(1),
      bringBack(1),
      sync(1),
      sync(0),
      bringBack(0),
      sync(0),
      sync(1),
    ],
    { check: all(offersNothing(0, 1), ends("task", "old", "text")) },
  ),
  // Seed 972101233 of the lines. One page says that the event is gone and that the task is
  // on the event that is back.
  define(
    "move to a deleted event: it comes back with the task, and the texts typed offline stay",
    script(
      [EVENT, TASK],
      1,
      [
        add(0, event),
        add(0, task),
        sync(0),
        sync(1),
        sync(2),
        remove(1, task),
        sync(1),
        write(0, "a"),
        sync(0),
        write(2, "b"),
        sync(2),
        { a: "closeOffer", d: 2, n: 1 },
        removeEvent(0, HERE),
        type(2, "c"),
        { a: "closeOffer", d: 0, n: 2 },
        { a: "restoreOffer", d: 2, n: 1, closed: true },
        { a: "restoreOffer", d: 0, n: 0, closed: true },
        write(2, "d"),
        write(2, "e"),
      ],
      { devices: 3, page: 1 },
    ),
    { check: ends("task", "e", "text") },
  ),
  // The account no longer knows the event when the move arrives (edge case 124).
  aloneAfter(
    "the server is restored, and never knew it",
    [...deletedSinceTheBackUp(), moveDuring(THERE), restoreServer],
    { accepts: ["movedAlone"], check: isAlone(0, 0, 1) },
  ),
  aloneAfter(
    "the student joins another account",
    [...deletedSinceTheBackUp(), moveDuring(THERE), signOut(0), signIn(0, 1)],
    { accepts: ["joined", "movedAlone"], check: isAlone(1, 0) },
    { accounts: 2 },
  ),
  aloneAfter(
    "the other phone follows to that other account",
    [
      ...deletedSinceTheBackUp(),
      moveDuring(THERE),
      signOut(0),
      signIn(0, 1),
      sync(0),
      signOut(1),
      signIn(1, 1),
    ],
    { accepts: ["movedAlone"], check: isAlone(1, 0, 1) },
    { accounts: 2 },
  ),
  aloneAfter(
    "the server is restored, then the student joins another account",
    [
      ...deletedSinceTheBackUp(),
      moveDuring(THERE),
      restoreServer,
      sync(0),
      signOut(0),
      signIn(0, 1),
    ],
    { accepts: ["movedAlone"], check: isAlone(1, 0) },
    { accounts: 2 },
  ),
  aloneAfter(
    "a third phone still has it, and brings it back after the restore",
    [...deletedSinceTheBackUp(sync(2)), moveDuring(THERE), restoreServer],
    { accepts: ["restoredItem"], check: isOn("There", "old") },
    { devices: 3 },
  ),
  aloneAfter(
    "the move waited since before the deletion, and the server is restored",
    [
      ...deletedSinceTheBackUp(),
      moveTo(0, THERE),
      signOut(0),
      signIn(0),
      restoreServer,
    ],
    { accepts: ["movedAlone"], check: isAlone(0, 0, 1) },
  ),
]

/** Only in pages of 2, and with a server that `design.md` would allow: see `isSpread`. */
export const MOVED_BETWEEN_PAGES: readonly Case[] = [
  // The account took the move, and the server says so before the deletion of the event. The
  // page that brings this deletion ends before the one of the task: an edit that lost puts
  // another event on it.
  define(
    "move to a deleted event: its move is in the account, and its deletion comes later",
    script(
      [EVENT, TASK],
      0,
      [
        ...["Here", "There", "Older", "Other"].flatMap((name, n) => [
          add(0, event),
          named(n, name),
        ]),
        add(0, task, HERE),
        write(0, "old"),
        sync(0),
        sync(1),
        moveTo(0, THERE),
        named(2, "Older again"),
        { ...type(1, "Newer"), n: 2 },
        { ...type(1, "Changed"), n: 3 },
        sync(1),
        step(0),
        write(0, "important"),
        sync(1),
        removeEvent(1, THERE),
        sync(1),
        step(0),
        sync(0),
        sync(1),
      ],
      { page: 2, isSpread: true },
    ),
    { check: offers(0, "personalEvent", 1, "There", "important") },
  ),
]
