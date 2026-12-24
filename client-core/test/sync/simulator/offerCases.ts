import {
  add,
  all,
  backUpServer,
  type Case,
  define,
  demand,
  ends,
  EVENT,
  note,
  offers,
  offersNothing,
  remove,
  restoreServer,
  script,
  signIn,
  sync,
  TASK,
  type,
} from "./cases"
import type { Action, SignOut } from "./script"
import type { End } from "./world"

// Scripts written by hand from the first review of the joining. Most are about a
// text that only an offer holds, when the server is restored and the same item
// is deleted once more.

const restoreOlder: Action = { a: "restoreServer", back: 1 }
const removeData = (d: number): SignOut => ({
  a: "signOut",
  mode: "remove",
  d,
})
/** The first task of an event. */
const typeTask = (d: number, value: string): Action => ({
  ...type(d, value),
  kind: 1,
})

/** One open line on this device for each text, the latest first. */
const lines =
  (d: number, ...texts: readonly string[]) =>
  ({ devices }: End): void => {
    const found = (devices[d]?.offers ?? [])
      .filter(({ closed }) => !closed)
      .map(({ fields }) => fields.title)
    demand(
      JSON.stringify(found) === JSON.stringify(texts),
      `device ${d} to offer ${texts.join(", then ")}`,
      found,
    )
  }
const reads =
  (d: number, value: string) =>
  ({ devices }: End): void => {
    const closed = (devices[d]?.offers ?? []).filter((one) => one.closed)
    demand(
      closed.length === 1 && closed[0]?.fields.title === value,
      `device ${d} to keep the closed line ${value}`,
      closed,
    )
  }

/** Both phones hold the event again after the restore, and phone 1 offers "mine". */
const offeredThenBack = (typeMine: Action): readonly Action[] => [
  typeMine,
  remove(0),
  sync(0),
  sync(1),
  restoreServer,
  sync(1),
  sync(0),
]

const OFFERS: readonly Case[] = [
  define(
    "offer: typed here and never sent, then an older and a newer backup",
    script(
      [EVENT],
      0,
      [
        add(0),
        sync(0),
        sync(1),
        sync(2),
        type(1, "server"),
        sync(1),
        type(2, "mine"),
        remove(0),
        sync(0),
        sync(2),
        sync(1),
        backUpServer,
        restoreOlder,
        sync(0),
        sync(1),
        sync(2),
        restoreServer,
        sync(2),
      ],
      { devices: 3 },
    ),
    { accepts: ["restore"], check: lines(2, "server", "mine") },
  ),
  define(
    "offer: a task typed here and never sent, then an older and a newer backup",
    script(
      [EVENT, TASK],
      2,
      [
        typeTask(1, "server"),
        sync(1),
        typeTask(2, "mine"),
        remove(0),
        sync(0),
        sync(2),
        sync(1),
        backUpServer,
        restoreOlder,
        sync(0),
        sync(1),
        sync(2),
        restoreServer,
        sync(2),
      ],
      { devices: 3 },
    ),
    {
      accepts: ["restore"],
      check: offers(2, "personalEvent", 2, "server", "mine"),
    },
  ),
  define(
    "offer: its event comes back, and a page deletes it with another text",
    script(
      [EVENT],
      1,
      [
        type(2, "mine"),
        remove(0),
        sync(0),
        sync(2),
        restoreServer,
        sync(0),
        sync(1),
        sync(2),
        type(1, "server"),
        sync(1),
        remove(0),
        sync(0),
        sync(2),
        sync(1),
      ],
      { devices: 3 },
    ),
    {
      check: all(
        lines(2, "server", "mine"),
        lines(1, "server"),
        lines(0, "server"),
      ),
    },
  ),
  define(
    "offer: its event comes back, and is deleted with a text that was seen",
    script([EVENT], 1, [
      ...offeredThenBack(type(1, "mine")),
      type(0, "server"),
      sync(0),
      sync(1),
      remove(0),
      sync(0),
      sync(1),
    ]),
    { check: all(lines(1, "mine"), offersNothing(0)) },
  ),
  define(
    "offer: the event of an offered task comes back, and is deleted here",
    script([EVENT, TASK], 2, [
      ...offeredThenBack(typeTask(1, "mine")),
      typeTask(0, "server"),
      sync(0),
      sync(1),
      remove(1),
    ]),
    { check: offers(1, "personalEvent", 1, "mine") },
  ),
  define(
    "offer: its event comes back with its task, and is deleted here",
    script([EVENT, TASK], 2, [
      ...offeredThenBack(type(1, "mine")),
      type(0, "server"),
      sync(0),
      sync(1),
      remove(1),
    ]),
    { check: offers(1, "personalEvent", 1, "mine") },
  ),
  define(
    "offer: two texts of the account, each thrown away by a deletion of its own",
    script(
      [EVENT],
      1,
      [
        type(0, "first"),
        sync(0),
        sync(1),
        remove(2),
        sync(2),
        sync(1),
        sync(0),
        restoreServer,
        sync(0),
        sync(1),
        sync(2),
        type(0, "second"),
        sync(0),
        sync(1),
        remove(2),
        sync(2),
        sync(1),
        sync(0),
      ],
      { devices: 3 },
    ),
    {
      check: all(
        lines(0, "second", "first"),
        lines(1, "second", "first"),
        lines(2, "second", "first"),
      ),
    },
  ),
  define(
    "offer: a closed line keeps its text, and the newer text has an open one",
    script(
      [EVENT],
      1,
      [
        type(2, "mine"),
        remove(0),
        sync(0),
        sync(2),
        { a: "closeOffer", d: 2, n: 0 },
        restoreServer,
        sync(0),
        sync(1),
        sync(2),
        type(1, "server"),
        sync(1),
        remove(0),
        sync(0),
        sync(2),
        sync(1),
      ],
      { devices: 3 },
    ),
    { check: all(lines(2, "server"), reads(2, "mine")) },
  ),
]

/** Phone 0 is copied, before or after it hears of the older backup. */
const copied = (...middle: readonly Action[]): readonly Action[] => [
  type(0, "second"),
  sync(0),
  backUpServer,
  type(0, "later"),
  sync(0),
  sync(1),
  ...middle,
  restoreServer,
  { a: "fromBackup", d: 0 },
  sync(2),
]
const backUpPhone: Action = { a: "backUp", d: 0 }

const AFTER_RESTORES: readonly Case[] = [
  define(
    "restore: two backups in the wrong order, and a copy made before both gives its value back",
    script([EVENT], 1, copied(backUpPhone, restoreOlder, sync(0), sync(1))),
    { check: ends("personalEvent", "later") },
  ),
  define(
    "restore: two backups in the wrong order, and a copy made after the first",
    script([EVENT], 1, copied(restoreOlder, sync(0), sync(1), backUpPhone)),
    { accepts: ["wrongOrder"], check: ends("personalEvent", "second") },
  ),
  define(
    "sign out: the restore is known, and two changes wait",
    script([EVENT], 2, [
      restoreServer,
      sync(0),
      type(0, "never sent"),
      { ...type(0, "told"), n: 1 },
      removeData(0),
    ]),
    { accepts: ["removed"] },
  ),
  define(
    "sign out: the restore is known, and two values wait to be given back",
    script([EVENT], 2, [
      type(0, "one"),
      { ...type(0, "two"), n: 1 },
      sync(0),
      restoreServer,
      { a: "step", d: 0, fate: "ok" },
      { a: "step", d: 0, fate: "ok" },
      removeData(0),
    ]),
    { accepts: ["removed"] },
  ),
]

const JOINED: readonly Case[] = [
  define(
    "joining: the note of an event that nobody else has",
    script(
      [EVENT],
      0,
      [add(0), type(0, "private", note), signIn(0), sync(0), signIn(1)],
      { signedIn: false },
    ),
    { check: ends("personalEvent", "private", "description") },
  ),
  define(
    "joining: a task stays with its own event, the first of two",
    script(
      [EVENT, TASK],
      0,
      [add(0), add(0), add(0, 1), signIn(0), sync(0), signIn(1)],
      { signedIn: false },
    ),
    {
      check: ({ accounts: [account = []] }) => {
        const first = account.find(({ kind }) => kind === "personalEvent")
        const task = account.find(({ kind }) => kind === "task")
        demand(
          JSON.stringify(task?.fields.owner) ===
            JSON.stringify({ personalEvent: first?.record }),
          "the task of the first event",
          account,
        )
      },
    },
  ),
]

/** The scripts of the first review of the joining. */
export const OFFER_CASES: readonly Case[] = [
  ...OFFERS,
  ...AFTER_RESTORES,
  ...JOINED,
]
