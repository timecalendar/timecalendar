import {
  add,
  backUpServer,
  type Case,
  clock,
  clone,
  define,
  downgrade,
  edit,
  color,
  EVENT,
  holds,
  lines,
  MARK,
  note,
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
import type { Action } from "./script"

// Stories of random scripts that end well, or lose only what D02 accepts, although the
// judge once refused them. Then, beside its rules, stories where it must still find a
// planted bug (`bugs.test.ts`).

const [A, B, C] = [0, 1, 2]
/** Puts this task on another event, by their numbers. */
const changeOwner = (d: number, n: number, to: number): Action => ({
  a: "changeOwner",
  d,
  n,
  to,
})
const move = (d: number, n: number, to: number): Action => ({
  a: "move",
  d,
  n,
  to,
})
const kill = (d: number, after: number): Action => ({ a: "kill", d, after })
const leave = (d: number, online = false): Action => ({
  ...signOut(d),
  mode: "remove",
  online,
})
const wipe = (d: number): Action => ({ a: "wipe", d })
const replay: Action = { a: "replay", n: 0 }
const FORGET: Action = { a: "forget" }
/** The network goes while the student signs in. */
const offline = { ...signIn(A), fates: ["loseRequest"] } as Action
/** Events and tasks, in turn. */
const TASKS = [EVENT, TASK]

/** B heard of a first restore, and the app was killed when the whole account was there. */
const betweenRestores = (name: string, end: readonly Action[], more = {}) =>
  define(
    `the app killed between two restores, and ${name}`,
    script(
      [EVENT],
      1,
      [
        type(A, "of the backup"),
        sync(A),
        sync(B),
        backUpServer,
        edit(B, color),
        sync(B),
        restoreServer,
        type(A, "typed between"),
        sync(A),
        kill(B, 13),
        sync(B),
        restoreServer,
        ...end,
      ],
      {},
    ),
    more,
  )

/** The app is killed after the account took a move, while it writes the answer. */
const movedTwice = (name: string, end: readonly Action[], more = {}) =>
  define(
    `the app killed while it writes an answer, and ${name}`,
    script([TASK], 3, [kill(A, 7), move(A, 2, 5), sync(A), ...end], {
      devices: 1,
    }),
    more,
  )

/** The phone A types a text and is copied. The copy is device 2. */
const copied = (name: string, end: readonly Action[], more = {}) =>
  define(
    `a text not sent yet on a copied phone, ${name}`,
    script([EVENT], 1, [type(A, "first"), clone(A), ...end]),
    more,
  )

/** The phone A types a text, is backed up and lost. Its backup comes back as device 2. */
const fromBackup = (name: string, typed: readonly Action[], text: string) =>
  define(
    `a text not sent yet on a lost phone, and ${name}`,
    script([EVENT], 1, [
      type(A, "first"),
      { a: "backUp", d: A },
      { a: "fromBackup", d: A, lost: true },
      remove(B),
      sync(B),
      ...typed,
      sync(2),
    ]),
    { check: lines(2, text) },
  )

/** A puts a task on a new event. B had put it on another one, and its request is slow. */
const sentLate = (name: string, end: readonly Action[], more = {}) =>
  define(
    `a task moved on two devices, and ${name}`,
    script(TASKS, 3, [
      changeOwner(B, 0, 1),
      add(A),
      changeOwner(A, 0, 2),
      sync(B),
      ...end,
    ]),
    more,
  )

const ACCEPTED: readonly Case[] = [
  // Seed 1830014060. B shows the event that the task had first. C typed that one again,
  // then another one, and sent none of the two.
  define(
    "a restore, an event typed again on a third phone, and a sign-out",
    script(
      TASKS,
      3,
      [
        restoreServer,
        sync(B),
        changeOwner(A, 0, 1),
        add(A),
        sync(A),
        sync(C),
        changeOwner(C, 0, 0),
        changeOwner(C, 0, 2),
        leave(B),
      ],
      { devices: 3 },
    ),
  ),
  // Seed 1810365631. The app never wrote the answer, and the server forgot the id. The
  // older version hides the first change from the judge, so only its answer explains it.
  movedTwice(
    "an older version since",
    [FORGET, move(A, 5, 0), downgrade(A), clock(A, 2164), sync(A)],
    { accepts: ["forgotten"] },
  ),
  // Seed 1810263515. B is a copy. A restore took its mark, then B joined with it. A gave
  // back the one that B had seen under it.
  define(
    "a mark changed on a copied phone, that joins again between two restores",
    script(
      [MARK],
      1,
      [
        signIn(A),
        backUpServer,
        clone(A),
        sync(B),
        edit(B, 1),
        {
          a: "sync",
          d: B,
          fates: ["loseAnswer", "loseRequest", "loseRequest", "loseRequest"],
        },
        { a: "restoreServer", back: 1 },
        signIn(B),
        restoreServer,
      ],
      { devices: 1, signedIn: false },
    ),
    { accepts: ["restore"], check: holds("classMark", { exam: "yes" }) },
  ),
  // Seed 1810586743. The comparison that waits on B makes a change of the older title,
  // and the second restore makes it the first one of the two to arrive. Without the kill,
  // `restoredValueCases.ts` has the same end.
  betweenRestores("the older title goes first", [sync(B), sync(A)], {
    accepts: ["restore"],
    check: holds("personalEvent", { title: "of the backup" }),
  }),
  betweenRestores("the later title goes first", [sync(A), sync(B)], {
    check: holds("personalEvent", { title: "typed between" }),
  }),
  // Seed 1830085687. The clock of B is five hours late. Its text arrives with the move that
  // takes the task to a deleted event, and wins over the later one of A.
  define(
    "a clock set back, and a text that arrives with the end of its task",
    script(TASKS, 3, [
      remove(A, 2, 1),
      edit(B, 6, 5, 1),
      clock(B, -315),
      edit(A, 4, 5, 5),
      changeOwner(B, 5, 1),
    ]),
    { accepts: ["clock"] },
  ),
  // Seed 1810609027. Only the copy still had "first", and its line has "second".
  copied(
    "the first one emptied, and another text typed on the copy",
    [wipe(A), remove(B), sync(B), type(2, "second"), sync(2)],
    { check: lines(2, "second") },
  ),
  copied(
    "the first one signed out, and another text typed on the copy",
    [leave(A), remove(B), sync(B), type(2, "second"), sync(2)],
    { check: lines(2, "second") },
  ),
  // Seed 471016023 of `--moves`. The phone is lost, and its backup is on a new one.
  fromBackup(
    "another text typed on the new one",
    [type(2, "second")],
    "second",
  ),
  fromBackup("no other text typed", [], "first"),
  // Seed 1830123794. The request of B arrives once more an hour later. The server knows
  // it, so its time is still that of the first arrival.
  sentLate("the first move arrives again before the event goes", [
    wait(1),
    replay,
    remove(A, 0, 2),
  ]),
  // Seed 1811357005. The app is killed twice: while it joins, then while it opens.
  define(
    "a joining cut twice, then without network",
    script(
      [EVENT],
      1,
      [signIn(A), leave(A, true), kill(A, 11), signIn(A), kill(A, 0), offline],
      { devices: 1, signedIn: false },
    ),
  ),
]

export const LATE_SEED_SPOTS: readonly { bug: string; one: Case }[] = [
  // Not a value that another phone did send, and that only this one shows.
  {
    bug: "unreadLeft",
    one: define(
      "a restore, the phone that chose an event is emptied, and the other signs out",
      script(TASKS, 3, [
        changeOwner(A, 0, 1),
        sync(A),
        sync(B),
        wipe(A),
        restoreServer,
        step(B),
        edit(B),
        leave(B),
      ]),
      { accepts: ["removed"] },
    ),
  },
  // Not a move that the server heard on its way: here the ids were not forgotten.
  {
    bug: "also",
    one: movedTwice("no id forgotten", [
      move(A, 5, 0),
      clock(A, 2164),
      sync(A),
    ]),
  },
  // Not a mark that the server had when the copy joined again.
  {
    bug: "joinSentBack",
    one: define(
      "a mark changed on a copied phone, that joins again after a restore",
      script(
        [MARK],
        1,
        [
          signIn(A),
          backUpServer,
          clone(A),
          sync(B),
          edit(B, 1),
          sync(B),
          { a: "restoreServer", back: 1 },
          signIn(B),
          sync(A),
          sync(B),
        ],
        { devices: 1, signedIn: false },
      ),
    ),
  },
  // Not a title typed after the one restore, although an older one waits to be given back.
  {
    bug: "olderGivenBack",
    one: define(
      "the app killed after one restore, and the older title does not go again",
      script([EVENT], 1, [
        backUpServer,
        edit(B, color),
        sync(B),
        restoreServer,
        edit(A),
        sync(A),
        kill(B, 13),
        sync(B),
        sync(B),
        sync(A),
      ]),
    ),
  },
  // Not a text that arrives with a move when the clock explains nothing.
  {
    bug: "lastArrivalWins",
    one: define(
      "a clock one minute late, and a text that arrives with the end of its task",
      script(TASKS, 3, [
        remove(A, 2, 1),
        edit(B, 6, 5, 1),
        clock(B, -1),
        edit(A, 4, 5, 5),
        changeOwner(B, 5, 1),
      ]),
    ),
  },
  // Not a text that a second copy still had.
  {
    bug: "replacedIsOlder",
    one: define(
      "a text not sent yet on a phone copied twice, and one copy keeps it",
      script([EVENT], 1, [
        type(A, "first", note),
        clone(A),
        clone(A),
        wipe(A),
        remove(B),
        sync(B),
        type(2, "second", note),
        sync(2),
        sync(3),
      ]),
    ),
  },
  // Not a move that was really the later one, sent twice or not.
  {
    bug: "goneFlagIgnored",
    one: define(
      "a task moved on two devices, and the later move arrives twice",
      script(TASKS, 3, [
        add(A),
        changeOwner(A, 0, 2),
        changeOwner(B, 0, 1),
        sync(B),
        wait(1),
        replay,
        remove(A, 0, 2),
        sync(A),
      ]),
    ),
  },
  // The pages of a joining still go when the app opens and stays alive.
  {
    bug: "pagesOfKilledApp",
    one: define(
      "a joining cut once, then without network",
      script(
        [EVENT],
        1,
        [signIn(A), leave(A, true), kill(A, 11), signIn(A), offline],
        { devices: 1, signedIn: false },
      ),
    ),
  },
]

export const LATE_SEED_CASES: readonly Case[] = [
  ...ACCEPTED,
  ...LATE_SEED_SPOTS.map(({ one }) => one),
]
