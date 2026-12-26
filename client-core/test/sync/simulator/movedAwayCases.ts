import {
  add,
  all,
  bringBack,
  type Case,
  clone,
  define,
  demand,
  EVENT,
  offers,
  offersNothing,
  remove,
  restoreServer,
  backUpServer,
  script,
  signIn,
  signOut,
  step,
  sync,
  TASK,
  title,
  type,
} from "./cases"
import type { Action } from "./script"
import type { End } from "./world"

// A task leaves an event, and another device deletes that event with the task still in
// it. The deletion takes only the tasks that the account has there (D02): one that left
// before stays, and one that leaves later is gone. `withEventCases.ts` has the
// exception: a task that had just come there, and that another device moved later.

const [event, task] = [0, 1]
/** The events, in the order of their creation. */
const [HERE, THERE] = [0, 1]

const write = (d: number, value: string) => type(d, value, title, task)
const move = (d: number, to: number, n = 0): Action => ({
  a: "changeOwner",
  d,
  n,
  to,
})
const removeEvent = (d: number, n: number) => remove(d, event, n)

const devices = (
  name: string,
  actions: readonly Action[],
  check: Case["check"] = null,
  accepts: Case["accepts"] = [],
) =>
  define(
    `task that leaves: ${name}`,
    script([EVENT, TASK], 0, [
      add(0, event),
      add(0, event),
      { ...type(0, "Here"), n: HERE },
      { ...type(0, "There"), n: THERE },
      add(0, task, HERE),
      write(0, "old"),
      sync(0),
      sync(1),
      ...actions,
    ]),
    { check, accepts },
  )

/** The task is live, with its text from before, on this event. */
const isOn =
  (name: string) =>
  ({ accounts: [account = []] }: End): void => {
    const on = account.find(({ fields }) => fields.title === name)
    const found = account
      .filter(({ kind }) => kind === "task")
      .map(({ fields }) => [fields.owner, fields.text])
    demand(
      JSON.stringify(found) ===
        JSON.stringify([[{ personalEvent: on?.record }, "old"]]),
      `one task, old, on ${name}`,
      found,
    )
  }
const stays = (name: string) => all(isOn(name), offersNothing(0, 1))

const RESTORED = [
  backUpServer,
  move(0, THERE),
  sync(0),
  restoreServer,
  removeEvent(0, THERE),
  sync(0),
]

export const MOVED_AWAY: readonly Case[] = [
  devices(
    "it left before the deletion, and stays",
    [move(1, THERE), sync(1), removeEvent(0, HERE), sync(0), sync(1)],
    stays("There"),
  ),
  // The judge alone has to see a task that is back.
  devices("it leaves after the deletion, for the judge", [
    removeEvent(0, HERE),
    sync(0),
    move(1, THERE),
    sync(1),
    sync(0),
  ]),
  devices(
    "it leaves after the deletion, and is offered with the text typed there",
    [
      removeEvent(0, HERE),
      sync(0),
      write(1, "important"),
      move(1, THERE),
      sync(1),
      sync(0),
    ],
    offers(1, "task", 0, "important"),
  ),
  // The student saw this text in the event that they deleted. It never left the device.
  devices(
    "a text typed here is deleted with the event",
    [write(0, "typed"), removeEvent(0, HERE), move(1, THERE), sync(1), sync(0)],
    stays("There"),
  ),
  devices(
    "two texts typed here are deleted with the event",
    [
      write(0, "first"),
      write(0, "second"),
      removeEvent(0, HERE),
      move(1, THERE),
      sync(1),
      sync(0),
    ],
    stays("There"),
  ),
  devices(
    "a text typed here is deleted with the event, and a copy of the phone offers it",
    [
      write(1, "typed"),
      { a: "clone", d: 1 },
      move(0, THERE),
      sync(0),
      removeEvent(1, HERE),
      sync(1),
      sync(2),
    ],
    all(isOn("There"), offers(2, "personalEvent", 1, "Here", "typed")),
  ),
  // The account has the task where it was before the move, on an event that stays.
  devices(
    "a restore of the server takes the move, and the event is deleted meanwhile",
    [...RESTORED, sync(1)],
    stays("Here"),
  ),
  devices(
    "the same, then another restore gives the event back, and the task goes there",
    [...RESTORED, restoreServer, move(1, THERE), sync(1), sync(0)],
    stays("There"),
    ["restoredItem"],
  ),
  devices(
    "the data of its device is damaged before the move is sent, and only the deletion is",
    [
      move(0, THERE),
      removeEvent(0, HERE),
      { a: "wipe", d: 0 },
      sync(0),
      sync(1),
    ],
    // Its move is gone, but the deletion does not name it: the event comes back with it.
    all(
      offers(0, "personalEvent", 1, "Here", "old"),
      offers(1, "personalEvent", 1, "Here", "old"),
    ),
  ),
  // An old request with the first event comes a second time.
  devices(
    "it goes back where it was, on a device that signs out",
    [
      move(1, THERE),
      move(0, THERE),
      move(0, HERE),
      { a: "replay", n: 1 },
      signOut(0),
      { a: "signOut", d: 0, mode: "ended" },
      sync(1),
    ],
    isOn("There"),
    ["notSentYet"],
  ),
  devices(
    "after a restore, a copy of the phone moves an unsent task to an event that was deleted",
    [
      removeEvent(0, THERE),
      sync(0),
      backUpServer,
      add(1, task, HERE),
      clone(1),
      restoreServer,
      move(2, THERE, 1),
      sync(2),
      sync(1),
    ],
  ),
  devices("an offered event is brought back, and its task is deleted then", [
    removeEvent(0, HERE),
    { a: "undo", d: 0 },
    sync(0),
    { ...type(1, "Mine"), n: HERE },
    sync(1),
    bringBack(1),
    remove(1, task, 0),
    sync(1),
  ]),
  // Two requests: the event of the task is in the second one.
  define(
    "task that leaves: a copy joins the account before the event of the task is sent",
    script(
      [EVENT, TASK],
      0,
      [
        add(0, event),
        add(0, task),
        write(0, "old"),
        clone(0),
        signIn(0),
        add(0, event),
        { ...type(0, "There"), n: THERE },
        move(0, THERE),
        step(0),
        signIn(1),
        sync(0),
        sync(1),
      ],
      { devices: 1, signedIn: false, page: 2 },
    ),
    { check: isOn("There") },
  ),
  // Its event was the only one that it was ever on.
  define(
    "task that leaves: a restore erased the account, and its event is deleted on its device",
    script(
      [EVENT, TASK],
      1,
      [
        signIn(0),
        sync(0),
        signIn(1),
        add(1, task),
        move(1, HERE),
        sync(1),
        restoreServer,
        removeEvent(1, HERE),
      ],
      { signedIn: false },
    ),
    { accepts: ["restoredItem"] },
  ),
]
