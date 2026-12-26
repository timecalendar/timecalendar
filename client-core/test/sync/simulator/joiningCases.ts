import {
  add,
  all,
  backUpServer,
  bringBack,
  CALENDAR,
  calendarColor,
  calendarName,
  type Case,
  clear,
  clock,
  clone,
  color,
  define,
  demand,
  ends,
  EVENT,
  holds,
  lines,
  loseCalendar,
  MARK,
  note,
  offers,
  offersNothing,
  remove,
  restoreServer,
  script,
  signIn,
  step,
  SUBJECT,
  sync,
  TASK,
  title,
  type,
  undo,
  wait,
} from "./cases"
import type { Action, Script, SignIn } from "./script"
import type { End } from "./world"

// Scripts written by hand about joining an account and restoring the server.
// Two of them come from the corrections of the contract, seven from T42.

/** Nobody is signed in at the beginning, and every device is empty. */
const apart = (
  kinds: readonly number[],
  actions: readonly Action[],
  more: Partial<Script> = {},
): Script => script(kinds, 0, actions, { signedIn: false, ...more })
const join = (
  d: number,
  choice: SignIn["choice"],
  more: Partial<SignIn> = {},
): SignIn => ({
  a: "signIn",
  d,
  account: 0,
  choice,
  ...more,
})
/** The backup before the last one. */
const restoreOlder: Action = { a: "restoreServer", back: 1 }
const leaveWith = (
  d: number,
  mode: "keep" | "remove",
  { online = false } = {},
): Action => ({
  a: "signOut",
  d,
  mode,
  ...(online && { online }),
})
/** Only device 0 has the color, and it removes the calendar between two restores. */
const removedThenErased: readonly Action[] = [
  add(0),
  backUpServer,
  join(0, "add"),
  sync(0),
  join(1, "add"),
  backUpServer,
  type(0, "#123456", calendarColor),
  sync(0),
  restoreServer,
  remove(0),
  sync(1),
  restoreOlder,
]
/** A value of between the two backups, then a later one. */
const secondThenLater: readonly Action[] = [
  type(0, "second"),
  sync(0),
  backUpServer,
  type(0, "later"),
  sync(0),
  sync(1),
]
/** Two phones hold the same event, and a restore erases their account. */
const sharedThenErased: readonly Action[] = [
  add(0),
  type(0, "shared"),
  join(0, "add"),
  sync(0),
  join(1, "add"),
  restoreServer,
]
const putBack = (d: number): Action => ({ a: "putBack", d })

/** The titles, names or texts of what a device shows. */
const shows =
  (d: number, ...expected: readonly string[]) =>
  ({ devices }: End): void => {
    const found = (devices[d]?.records ?? []).map(
      ({ fields }) => fields["title"] ?? fields["name"] ?? fields["text"],
    )
    demand(
      found.length === expected.length &&
        expected.every((text) => found.includes(text)),
      `device ${d} to show ${expected.join(", ")}`,
      found,
    )
  }
const isEmpty =
  (account: number) =>
  ({ accounts }: End): void => {
    demand(
      accounts[account]?.length === 0,
      `account ${account} to be empty`,
      accounts[account],
    )
  }

const RESTORES: readonly Case[] = [
  define(
    "restore: a note that one phone still holds, on an event another one changed",
    script([EVENT], 1, [
      type(0, "held", note),
      sync(0),
      restoreServer,
      type(1, "moved"),
      sync(1),
      sync(0),
      sync(1),
    ]),
    {
      check: holds("personalEvent", { title: "moved", description: "held" }),
    },
  ),
  define(
    "restore: a phone misses two of them, with an edit that waits",
    script([EVENT], 1, [
      type(0, "first"),
      sync(0),
      sync(1),
      backUpServer,
      type(1, "#000001", color),
      type(0, "second"),
      sync(0),
      restoreServer,
      sync(0),
      type(0, "third", note),
      sync(0),
      restoreServer,
      sync(0),
      sync(1),
      sync(0),
    ]),
    {
      check: holds("personalEvent", {
        title: "second",
        color: "#000001",
        description: "third",
      }),
    },
  ),
  define(
    "restore: an edit accepted after the backup, then changed by its author",
    script([EVENT], 1, [
      type(0, "accepted"),
      sync(0),
      sync(1),
      restoreServer,
      type(0, "changed again"),
      sync(1),
      sync(0),
      sync(1),
    ]),
    { check: ends("personalEvent", "changed again") },
  ),
  define(
    "restore: a phone that joined after a first one, then an older backup",
    apart(
      [EVENT, TASK],
      [
        add(0),
        join(0, "add"),
        sync(0),
        backUpServer,
        type(0, "of the first"),
        sync(0),
        backUpServer,
        restoreServer,
        sync(0),
        join(1, "add"),
        type(1, "of the second", note),
        sync(1),
        restoreOlder,
        sync(1),
        sync(0),
      ],
    ),
    {
      check: holds("personalEvent", {
        title: "of the first",
        description: "of the second",
      }),
    },
  ),
  define(
    "restore: an edit waits on a phone during it",
    script([EVENT], 1, [
      type(1, "waits"),
      type(0, "accepted", note),
      sync(0),
      restoreServer,
      sync(0),
      sync(1),
    ]),
    {
      check: holds("personalEvent", {
        title: "waits",
        description: "accepted",
      }),
    },
  ),
  define(
    "restore: a full download closes the line of an event that came back",
    script(
      [EVENT],
      1,
      [
        type(1, "not seen"),
        sync(1),
        remove(0),
        sync(0),
        sync(1),
        sync(2),
        bringBack(1),
        sync(1),
        backUpServer,
        restoreServer,
        sync(2),
      ],
      { devices: 3 },
    ),
    { check: offersNothing(1, 2) },
  ),
  define(
    "restore: an open line stays one line, whatever is downloaded again",
    script([EVENT], 1, [
      type(1, "not sent"),
      remove(0),
      sync(0),
      sync(1),
      backUpServer,
      restoreServer,
      sync(1),
      restoreServer,
      sync(0),
      sync(1),
    ]),
    {
      // For the judge a restore excuses this text. The check asks for more.
      accepts: ["restore"],
      check: all(offers(1, "personalEvent", 0, "not sent"), offersNothing(0)),
    },
  ),
  define(
    "restore: the text sent back does not hide the one that a deletion threw away",
    script(
      [EVENT],
      1,
      [
        type(0, "sent before"),
        sync(0),
        restoreServer,
        // It compares, and has no network left to send its text back.
        step(0),
        step(0),
        type(1, "typed since"),
        sync(1),
        remove(2),
        sync(2),
        backUpServer,
        restoreServer,
        sync(0),
      ],
      { devices: 3 },
    ),
    {
      accepts: ["restore"],
      check: lines(0, "typed since", "sent before"),
    },
  ),
]

/** Device 1 has an edit of an erased account. Its student starts it again on device 0. */
const nextOneOpen: readonly Action[] = [
  ...sharedThenErased,
  type(1, "not sent"),
  join(0, "add"),
  sync(0),
]
const nextOneEnded = [...nextOneOpen, { a: "endAccount", d: 0 }] as const
/** Case 111 of `edge-cases.md`. */
export const STILL_SIGNED_IN = apart([EVENT], [...nextOneEnded, sync(1)])
export const NEXT_ONE_OPEN = apart([EVENT], [...nextOneOpen, step(1)])
const keepsItsEdit = all(shows(1, "not sent"), ({ devices }) => {
  const queue = devices[1]?.queue
  demand(queue?.length === 1, "the edit still waits on device 1", queue)
})

/** A bug or a tool empties the tables of device 0, and its student adds an event. */
const wipe: Action = { a: "wipe", d: 0 }
export const TYPED_AFTER_WIPE = apart(
  [EVENT],
  [
    add(0),
    join(0, "add"),
    sync(0),
    restoreServer,
    type(0, "lost with the tables"),
    wipe,
    add(0, 0, 1),
    type(0, "typed later", title, 1),
    sync(0),
    sync(0),
  ],
)

/** Its lost value was typed after the first restore: nothing had to be repaired. */
export const TYPED_BETWEEN =
  "restore: two backups in the wrong order, with a value typed between them"

export const WRONG_ORDER: readonly Case[] = [
  define(
    "restore: two backups in the wrong order, and the phones sync in between",
    script([EVENT], 1, [
      ...secondThenLater,
      restoreOlder,
      sync(0),
      sync(1),
      restoreServer,
    ]),
    {
      accepts: ["wrongOrder"],
      check: holds("personalEvent", { title: "second" }),
    },
  ),
  // With `noRepair`, the first restore loses "later": the judge must say so.
  define(
    "restore: two backups in the wrong order, after a restore that lost nothing",
    script([EVENT], 1, [
      ...secondThenLater,
      restoreOlder,
      sync(0),
      sync(1),
      restoreOlder,
      sync(0),
      sync(1),
      restoreServer,
    ]),
    {
      accepts: ["wrongOrder"],
      check: holds("personalEvent", { title: "second" }),
    },
  ),
  define(
    "restore: two backups in the wrong order, then the last one once more",
    script([EVENT], 1, [
      ...secondThenLater,
      restoreOlder,
      sync(0),
      sync(1),
      restoreServer,
      sync(0),
      restoreServer,
    ]),
    {
      accepts: ["wrongOrder"],
      check: holds("personalEvent", { title: "second" }),
    },
  ),
  define(
    TYPED_BETWEEN,
    script([EVENT], 1, [
      type(0, "second"),
      sync(0),
      backUpServer,
      restoreOlder,
      sync(0),
      sync(1),
      type(0, "later"),
      sync(0),
      sync(1),
      restoreServer,
    ]),
    {
      accepts: ["wrongOrder"],
      check: holds("personalEvent", { title: "second" }),
    },
  ),
  define(
    "restore: two backups in the wrong order, and nobody syncs in between",
    script([EVENT], 1, [...secondThenLater, restoreOlder, restoreServer]),
    { check: holds("personalEvent", { title: "later" }) },
  ),
]

const CALENDARS: readonly Case[] = [
  define(
    "calendars: removed and added again on one device, then another one joins with a colour",
    // Seed 3340 of the simulator, limited to calendars. The account knows the
    // calendar of the second device only as a removed one, and has it again under
    // another id: D04 asks, because it lacks the colour.
    apart(
      [CALENDAR],
      [
        add(0),
        backUpServer,
        join(0, "add"),
        sync(0),
        join(1, "add"),
        restoreServer,
        join(0, "add"),
        remove(0),
        add(0),
        sync(0),
        type(1, "#222222", calendarColor),
        join(1, "add"),
        sync(1),
      ],
    ),
    { check: holds("calendar", { color: "#222222" }) },
  ),
  define(
    "calendars: merged, removed, then asked for again",
    script([CALENDAR], 0, [
      add(0),
      add(1),
      sync(0),
      // Device 2 has the calendar of device 1, which the server then merges.
      clone(1),
      sync(1),
      remove(1),
      sync(1),
      add(1),
      sync(1),
      // It meets the merge, the removal and the new calendar in one download.
      backUpServer,
      restoreServer,
      sync(2),
      sync(0),
    ]),
    {
      check: ({ accounts, devices }) => {
        for (const records of [
          accounts[0],
          ...devices.map((one) => one.records),
        ])
          demand(records?.length === 1, "one calendar everywhere", records)
      },
    },
  ),
  define(
    "calendars: the answer of a merge is lost, a rename, a deletion, and a copy repeats it all",
    script([CALENDAR], 1, [
      remove(1),
      sync(1),
      sync(0),
      add(0),
      add(1),
      type(0, "the first one"),
      sync(0),
      step(1, "loseAnswer"),
      type(1, "renamed"),
      remove(1),
      clone(1),
      sync(1),
      sync(2),
      sync(0),
    ]),
    {
      accepts: ["duplicate"],
      check: all(ends("calendar", "the first one", "name"), (end) => {
        for (const d of [0, 1, 2]) shows(d, "the first one")(end)
      }),
    },
  ),
  define(
    "calendars: the answer of a merge is lost, then a rename that a copy repeats",
    script([CALENDAR], 0, [
      add(0),
      add(1),
      sync(0),
      step(1, "loseAnswer"),
      type(1, "renamed"),
      clone(1),
      sync(1),
      sync(2),
      sync(0),
    ]),
    { check: ends("calendar", "renamed", "name") },
  ),
  define(
    "calendars: two copies learn of a merge after a restore, and send one rename once",
    script([CALENDAR], 0, [
      add(0),
      add(1),
      sync(0),
      step(1, "loseAnswer"),
      type(1, "renamed"),
      clone(1),
      backUpServer,
      restoreServer,
      sync(1),
      sync(0),
      type(0, "later"),
      sync(0),
      // Its edit now looks newer than the text that replaced it.
      clock(2, -60),
      sync(2),
      sync(0),
    ]),
    { check: ends("calendar", "later", "name") },
  ),
  define(
    "calendars: one group through two links gives two calendars",
    apart(
      [CALENDAR],
      [
        // Two addresses: nothing says that both show the same group.
        add(0, 0, 0),
        add(1, 0, 1),
        join(0, "add"),
        sync(0),
        join(1, "add"),
        sync(1),
        sync(0),
      ],
    ),
    {
      check: ({ accounts, devices }) => {
        const seen = [accounts[0], ...devices.map(({ records }) => records)]
        for (const records of seen)
          demand(records?.length === 2, "two calendars everywhere", records)
      },
    },
  ),
  define(
    "calendars: two phones subscribed apart, and the name typed first in the account stays",
    apart(
      [CALENDAR],
      [
        add(0),
        type(0, "of the account"),
        join(0, "add"),
        sync(0),
        add(1),
        type(1, "of the phone"),
        join(1, "add"),
        sync(1),
      ],
    ),
    {
      check: ends("calendar", "of the account", "name"),
    },
  ),
]

const JOINING: readonly Case[] = [
  define(
    "joining: different notes on both sides",
    apart(
      [SUBJECT],
      [
        add(0),
        type(0, "of the account", note),
        join(0, "add"),
        sync(0),
        add(1),
        type(1, "of the phone", note),
        type(1, "🎻", 2),
        join(1, "add"),
        sync(1),
      ],
    ),
    {
      check: holds("subject", { note: "of the account", emoji: "🎻" }),
    },
  ),
  define(
    "joining: the session changes under the sheet, the other person has no account",
    apart(
      [EVENT],
      [
        add(0),
        type(0, "own"),
        join(0, "add", { under: { a: "session", account: 1 } }),
      ],
      { accounts: 2 },
    ),
    { check: all(shows(0, "own"), isEmpty(0), isEmpty(1)) },
  ),
  define(
    "joining: the session changes under the sheet, the other person has an account",
    apart(
      [EVENT],
      [
        add(1),
        type(1, "of the other person"),
        signIn(1, 1),
        sync(1),
        add(0),
        type(0, "own"),
        join(0, "add", { under: { a: "session", account: 1 } }),
      ],
      { accounts: 2 },
    ),
    {
      check: all(shows(0, "own"), shows(1, "of the other person"), isEmpty(0)),
    },
  ),
  define(
    "joining: cancelled as the phone app does, which ends its session first",
    apart(
      [EVENT],
      [
        add(0),
        join(0, "add"),
        sync(0),
        add(1),
        type(1, "own"),
        join(1, "cancel", { isSessionFirst: true }),
      ],
    ),
    { check: ends("personalEvent", "personalEvent title 1") },
  ),
  define(
    "joining: the app is killed, then a joining ends before it knows the account",
    apart(
      [EVENT],
      [
        add(0),
        join(0, "add"),
        sync(0),
        add(1),
        type(1, "own"),
        { a: "kill", d: 1, after: 12 },
        join(1, "doNotAdd"),
        join(1, "cancel", { fates: ["loseRequest"] }),
      ],
    ),
    { check: ends("personalEvent", "personalEvent title 1") },
  ),
  define(
    "joining: a download of the account in use waits for its session",
    script(
      [TASK],
      3,
      [
        { a: "upgrade", d: 1 },
        step(1),
        { a: "signOut", d: 1, mode: "ended", online: true },
        join(1, "cancel", { account: 1 }),
      ],
      { devices: 2, accounts: 2, oldApp: true, page: 2 },
    ),
  ),
  define(
    "joining: cancelled under the sheet, then not added, then put back",
    apart(
      [EVENT],
      [
        add(0),
        type(0, "of the account"),
        join(0, "add"),
        sync(0),
        add(1),
        type(1, "own"),
        join(1, "cancel"),
        join(1, "doNotAdd"),
        type(1, "typed in the account", note),
        sync(1),
        leaveWith(1, "keep"),
        putBack(1),
        sync(0),
      ],
    ),
    {
      check: all(
        holds("personalEvent", {
          title: "of the account",
          description: "typed in the account",
        }),
        shows(1, "own"),
      ),
    },
  ),
  define(
    "joining: not added, then added to a second account, and the first copy put back",
    apart(
      [EVENT],
      [
        add(0),
        type(0, "of the first account"),
        join(0, "add"),
        sync(0),
        add(2),
        type(2, "of the second account"),
        signIn(2, 1),
        sync(2),
        add(1),
        type(1, "own"),
        join(1, "doNotAdd"),
        leaveWith(1, "keep"),
        type(1, "typed since", note),
        signIn(1, 1, "add"),
        leaveWith(1, "keep"),
        putBack(1),
      ],
      { accounts: 2, devices: 3 },
    ),
    { accepts: ["joined"], check: shows(1, "own") },
  ),
  define(
    "joining: not added twice, and the copy put back is the last one",
    apart(
      [EVENT],
      [
        add(0),
        type(0, "of the first account"),
        join(0, "add"),
        sync(0),
        add(2),
        type(2, "of the second account"),
        signIn(2, 1),
        sync(2),
        add(1),
        type(1, "own"),
        join(1, "doNotAdd"),
        leaveWith(1, "keep"),
        type(1, "typed since", note),
        signIn(1, 1, "doNotAdd"),
        leaveWith(1, "keep"),
        putBack(1),
      ],
      { accounts: 2, devices: 3 },
    ),
    { accepts: ["joined"], check: shows(1, "of the first account") },
  ),
  define(
    "joining: refused, and the account changes under the sheet until nothing is left to ask",
    apart(
      [SUBJECT],
      [
        join(0, "add"),
        add(0, 0, 1),
        type(0, "of the account"),
        // Emptied, it says nothing: no sheet asks about it.
        add(1),
        clear(1, title),
        add(1, 0, 1),
        join(1, "doNotAdd", { under: { a: "sync", d: 0, fates: [] } }),
        sync(1),
      ],
    ),
    {
      check: all(ends("subject", "of the account"), shows(1, "of the account")),
    },
  ),
  define(
    "joining: from one account to another, the first one keeps what it had",
    apart(
      [EVENT],
      [
        add(0),
        type(0, "own"),
        join(0, "add"),
        sync(0),
        leaveWith(0, "keep"),
        signIn(0, 1),
        sync(0),
      ],
      { accounts: 2 },
    ),
    {
      check: ({ accounts }) => {
        const titles = accounts.map((items) =>
          items.map(({ fields }) => fields["title"]),
        )
        const expected = JSON.stringify([["own"], ["own"]])
        demand(JSON.stringify(titles) === expected, expected, titles)
      },
    },
  ),
]

/** The account starts again from device 1, and the copy of device 0 never syncs. */
const erasedWithCopy: readonly Action[] = [
  add(0),
  type(0, "yes", 0),
  join(0, "add"),
  sync(0),
  join(1, "add"),
  restoreServer,
  join(1, "add"),
  clone(0),
]
/** A value that comes with a joining only fills (D02, 5), also a later one. */
export const COPY_CHANGES_ITS_MIND = {
  meanwhile: apart(
    [MARK],
    [
      ...erasedWithCopy,
      type(1, "no", 0),
      type(2, "no", 0),
      type(2, "yes", 0),
      type(2, "no", 0),
      type(2, "yes", 0),
    ],
  ),
  before: apart(
    [MARK],
    [
      ...erasedWithCopy,
      type(2, "no", 0),
      type(2, "yes", 0),
      type(2, "no", 0),
      type(2, "yes", 0),
      type(1, "no", 0),
      join(0, "add"),
      sync(0),
      sync(1),
    ],
  ),
}

const ERASED: readonly Case[] = [
  define(
    // Seed 64003919. The copy typed the "yes" that device 0 gives, and let it go.
    "erased account: a copy says yes, no and yes, and joins last",
    COPY_CHANGES_ITS_MIND.meanwhile,
    { accepts: ["overtaken"], check: ends("classMark", "no", "exam") },
  ),
  define(
    "erased account: the only copy is listed before the device lets it go",
    apart(
      [EVENT],
      [
        add(0),
        join(0, "add"),
        sync(0),
        restoreServer,
        sync(0),
        leaveWith(0, "remove"),
      ],
    ),
    { check: isEmpty(0) },
  ),
  define(
    "erased account: it starts again with all that its devices hold",
    apart(
      [EVENT, TASK],
      [
        add(0),
        type(0, "held"),
        add(0, 1),
        join(0, "add"),
        sync(0),
        join(1, "add"),
        type(1, "of the second", note),
        sync(1),
        restoreServer,
        sync(0),
        sync(1),
        join(1, "add"),
        sync(1),
        join(0, "add"),
        sync(0),
      ],
    ),
    {
      check: all(
        holds("personalEvent", {
          title: "held",
          description: "of the second",
        }),
        offersNothing(0, 1),
      ),
    },
  ),
  define(
    "erased account: another phone starts it again and deletes it, and this one keeps its data and its edit",
    apart(
      [EVENT],
      [...nextOneEnded, sync(1), { a: "signOut", d: 1, mode: "ended" }],
    ),
    { check: keepsItsEdit },
  ),
  define(
    // Seed 235504350 of the offers. The server knows neither account any more.
    "erased account: another phone starts it again and deletes it, and this one stays signed in",
    STILL_SIGNED_IN,
    { check: keepsItsEdit },
  ),
  define(
    // Seeds 5337, 9553 and 10667. The subject of its repair is gone: nothing to send.
    "erased account: the tables of a device were emptied before it asks",
    apart([SUBJECT], [join(0, "add"), restoreServer, wipe, sync(0)], {
      shared: 1,
    }),
    {
      check: ({ devices }) => {
        const { queue = [], records = [] } = devices[0] ?? {}
        demand(queue.length + records.length === 0, "nothing left", devices)
      },
    },
  ),
  define(
    "erased account: the tables were emptied, and its student types again",
    TYPED_AFTER_WIPE,
    { check: shows(0, "typed later") },
  ),
  define(
    // The whole download is compared before the server says that it knows nothing.
    "erased account: a restore comes between a download and its comparison",
    apart(
      [EVENT],
      [
        backUpServer,
        join(0, "add"),
        join(1, "add"),
        add(0),
        type(0, "downloaded"),
        sync(0),
        { a: "upgrade", d: 1 },
        { a: "kill", d: 1, after: 12 },
        sync(1),
        restoreServer,
        sync(1),
      ],
      { oldApp: true },
    ),
    { check: shows(1, "downloaded") },
  ),
  define(
    // The refusal of its creation comes from the device itself, before it asks.
    "erased account: a calendar is renamed on a phone that never had its link",
    apart(
      [CALENDAR],
      [
        backUpServer,
        join(0, "add"),
        join(1, "add"),
        backUpServer,
        add(0),
        sync(0),
        loseCalendar,
        sync(1),
        restoreServer,
        sync(1),
        type(1, "renamed", calendarName),
        { a: "restoreServer", back: 1 },
        sync(1),
      ],
    ),
    { check: shows(1, "renamed") },
  ),
  define(
    "erased account: a value typed twice waits, and another phone was first",
    apart(
      [EVENT],
      [
        ...sharedThenErased,
        type(1, "once"),
        type(1, "twice"),
        join(0, "add"),
        join(1, "add"),
        sync(0),
        sync(1),
      ],
    ),
    // D02, 5: the second one joins before the first one has sent, and only fills.
    { accepts: ["overtaken"], check: ends("personalEvent", "shared") },
  ),
  define(
    // Seed 7454126 of the offers. Device 0 has that event under its new id, and a
    // line of its own would offer it twice.
    "erased account: device 1 brings a deleted event back before device 0 joins",
    apart(
      [EVENT, TASK],
      [
        add(1),
        type(1, "kept"),
        add(1, 1),
        join(1, "add"),
        sync(1),
        join(0, "add"),
        remove(0, 1),
        type(1, "typed", title, 1),
        sync(0),
        sync(1),
        restoreServer,
        join(1, "add"),
        remove(1),
        bringBack(1),
        sync(1),
      ],
    ),
    {
      check: all(
        ends("personalEvent", "kept"),
        holds("task", { text: "typed" }),
        offersNothing(0, 1),
      ),
    },
  ),
  define(
    // Seed 11028895. The last screen of device 0 shows the two titles, and its copy
    // set aside has "typed" (D02, 5).
    "erased account: a title typed on device 0, and the account offers another one",
    apart(
      [EVENT],
      [
        add(0),
        join(0, "add"),
        sync(0),
        join(1, "add"),
        restoreServer,
        join(1, "add"),
        sync(1),
        join(2, "add"),
        type(2, "other"),
        sync(2),
        // Device 1 has not read "other", so the account offers it to everybody.
        remove(1),
        sync(1),
        type(0, "typed"),
        join(0, "add"),
      ],
      { devices: 3 },
    ),
    { accepts: ["joined"], check: offers(0, "personalEvent", 0, "other") },
  ),
  define(
    // Seed 12001193. The first account is back, with its own name. The last screen
    // of device 1 shows the two (D02, 5).
    "erased account: device 1 starts it again, and a newer backup has another name",
    apart(
      [CALENDAR],
      [
        add(0),
        type(0, "first", calendarName),
        join(0, "add"),
        sync(0),
        backUpServer,
        add(1),
        type(1, "second", calendarName),
        restoreOlder,
        join(1, "add"),
        sync(1),
        restoreServer,
      ],
    ),
    { check: holds("calendar", { name: "first" }) },
  ),
  define(
    // Seed 12053473. Device 0 joins with "no", and a newer backup with "yes" comes
    // back before it sends. "The value of the newer backup stays, even when this
    // device had a later one" (D02, 3).
    "erased account: device 0 joins with a no, and a newer backup has the yes",
    apart(
      [MARK],
      [
        add(0),
        type(0, "yes", 0),
        join(0, "add"),
        sync(0),
        join(1, "add"),
        restoreServer,
        join(1, "add"),
        backUpServer,
        sync(1),
        backUpServer,
        type(0, "no", 0),
        restoreOlder,
        join(0, "add"),
        restoreServer,
      ],
    ),
    { accepts: ["wrongOrder"], check: ends("classMark", "yes", "exam") },
  ),
  define(
    "erased account: a deletion undone gives the event of the account, once",
    apart(
      [EVENT],
      [
        ...sharedThenErased,
        join(1, "add"),
        remove(0),
        undo(0),
        sync(1),
        join(0, "add"),
      ],
    ),
    {
      accepts: ["restoredItem"],
      check: all(ends("personalEvent", "shared"), shows(0, "shared")),
    },
  ),
  define(
    "erased account: a newer backup brings it back under the sheet",
    apart(
      [EVENT],
      [
        add(0),
        join(0, "add"),
        sync(0),
        join(1, "add"),
        type(1, "typed in the account"),
        backUpServer,
        restoreOlder,
        join(1, "add", { under: restoreServer }),
        sync(1),
      ],
    ),
    // It is the account of this device: it goes on, and sends what waits.
    { check: ends("personalEvent", "typed in the account") },
  ),
  define(
    "erased account: its session ends as the app is killed, and somebody else signs in",
    apart(
      [EVENT],
      [
        add(0),
        join(0, "add"),
        restoreServer,
        sync(0),
        { a: "kill", d: 0, after: 1 },
        { a: "signOut", d: 0, mode: "ended" },
        { ...join(0, "add"), account: 1 },
      ],
      { accounts: 2 },
    ),
    // The sheet says that the data comes from another account.
    { check: isEmpty(0) },
  ),
  define(
    "erased account: signed out with its data, then the same student is back",
    apart(
      [EVENT],
      [
        add(0),
        join(0, "add"),
        restoreServer,
        sync(0),
        leaveWith(0, "keep"),
        join(0, "add"),
      ],
    ),
    // The sheet does not call it another account.
  ),
  define(
    "erased account: another phone starts it again, then this one leaves with a network",
    apart(
      [EVENT],
      [
        add(0),
        join(0, "add"),
        sync(0),
        join(1, "add"),
        sync(1),
        add(0, 1),
        sync(0),
        restoreServer,
        sync(1),
        join(1, "add"),
        sync(1),
        leaveWith(0, "remove", { online: true }),
      ],
    ),
    // It heard that its account is gone, and listed the event only it holds.
  ),
  define(
    "unread restore: the network stops in the download, and the device leaves",
    script(
      [EVENT],
      2,
      [
        add(0),
        sync(0),
        restoreServer,
        step(0),
        step(0),
        leaveWith(0, "remove"),
      ],
      {
        page: 1,
      },
    ),
  ),
  define(
    "unread restore: only a deletion waits, and the device leaves",
    script([EVENT], 1, [
      restoreServer,
      step(1),
      remove(1),
      leaveWith(1, "remove"),
    ]),
    { accepts: ["removed"] },
  ),
  define(
    // Seed 11194: the list names the event, and not each of its tasks.
    "signing out: the deletion of an event waits, and that of its task with it",
    script([EVENT, TASK], 2, [remove(1), leaveWith(1, "remove")]),
    { accepts: ["removed"] },
  ),
  define(
    // Seed 121167. "Unless there is no account left where its item could come
    // back" (`design.md`): device 1 started another account, with the event.
    "signing out: a deletion does not wait for an account that a restore erased",
    apart(
      [EVENT],
      [
        add(0),
        join(0, "add"),
        sync(0),
        join(1, "add"),
        restoreServer,
        join(1, "add"),
        sync(1),
        remove(0),
        leaveWith(0, "remove", { online: true }),
      ],
    ),
    { accepts: ["removed"], check: holds("personalEvent", {}) },
  ),
  define(
    // Seed 1141973. The last device with the color removed the calendar, and the
    // account is gone before it hears that. The other device brings it back.
    "erased account: a calendar removed on one device comes back without its color",
    apart([CALENDAR], removedThenErased),
    {
      accepts: ["restoredItem"],
      check: holds("calendar", { name: "calendar name 1" }),
    },
  ),
  define(
    "erased account: a color typed in the calendar that came back stays",
    apart(
      [CALENDAR],
      [
        ...removedThenErased,
        sync(0),
        sync(1),
        type(1, "#654321", calendarColor),
        sync(1),
      ],
    ),
    {
      accepts: ["restoredItem"],
      check: holds("calendar", { name: "calendar name 1", color: "#654321" }),
    },
  ),
  define(
    "unread restore: signed out with its data, then the copy put back",
    apart(
      [EVENT],
      [
        add(0),
        type(0, "own"),
        add(1),
        join(1, "add"),
        sync(1),
        join(0, "add"),
        sync(0),
        backUpServer,
        restoreServer,
        step(0),
        leaveWith(0, "keep"),
        putBack(0),
      ],
    ),
    { check: shows(0, "own") },
  ),
]

// --- The offers of a device whose account ends or changes (D02, D04) ----------

const endAccount = (d: number): Action => ({ a: "endAccount", d })
const closeMessage = (d: number): Action => ({ a: "closeMessage", d })
const close = (d: number): Action => ({ a: "closeOffer", d, n: 0 })
/** Typed on one phone, not sent, and thrown away by a deletion on the other. */
const offerOn = (d: number, value: string): readonly Action[] => {
  const other = 1 - d
  return [type(d, value), remove(other), sync(other), sync(d)]
}
/** A line, then one that the student closed. What is left asks for a sheet. */
const twoOffers: readonly Action[] = [
  ...offerOn(0, "closed"),
  close(0),
  ...offerOn(0, "open"),
]
const withOffers = (actions: readonly Action[], more: Partial<Script> = {}) =>
  script([EVENT], 3, actions, { accounts: 2, ...more })
/** All that a device still offers, closed lines too. */
const offersOnly =
  (d: number, ...texts: readonly string[]) =>
  ({ devices }: End): void => {
    const found = (devices[d]?.offers ?? []).map(({ fields }) => fields.title)
    demand(
      found.length === texts.length &&
        texts.every((text) => found.includes(text)),
      `device ${d} to offer ${texts.join(", ") || "nothing"}`,
      found,
    )
  }
/** What a check of the first account says about this one. */
const inAccount =
  (account: number, check: (end: End) => void) =>
  (end: End): void => {
    check({ ...end, accounts: [end.accounts[account] ?? []] })
  }
/** Another person has an account already, with nothing in it. */
const othersAccount: readonly Action[] = [
  leaveWith(2, "remove"),
  signIn(2, 1),
  sync(2),
]
/** The account is erased with one event left on the phone. */
const offersThenErased: readonly Action[] = [
  add(0),
  type(0, "left"),
  add(0),
  join(0, "add"),
  sync(0),
  join(1, "add"),
  sync(1),
  { a: "edit", d: 0, kind: 0, n: 1, field: title, value: "open" },
  remove(1, 0, 1),
  sync(1),
  sync(0),
  restoreServer,
  sync(0),
]
/** The account is erased, and a phone has nothing left but the text it offers. */
const onlyAnOffer: readonly Action[] = [
  add(0),
  type(0, "v1"),
  join(0, "add"),
  sync(0),
  join(1, "add"),
  sync(1),
  type(1, "only in the offer"),
  remove(0),
  sync(0),
  sync(1),
  restoreServer,
  sync(1),
]

/** Two texts of one event were thrown away: the earlier one has its own line. */
const twoTexts: readonly Action[] = [
  type(0, "first"),
  remove(1),
  sync(1),
  sync(0),
  // The event is back on both phones, and is deleted with another text.
  restoreServer,
  sync(1),
  sync(0),
  wait(1),
  ...offerOn(0, "second"),
]
/** Of one event too: the line of the first text is closed. */
const twoTextsOneClosed: readonly Action[] = [...twoTexts, close(0)]
/** Each line of a device, "closed: " before the text of a closed one. */
const linesOf =
  (d: number, ...texts: readonly string[]) =>
  ({ devices }: End): void => {
    const found = (devices[d]?.offers ?? []).map(({ closed, fields }) => {
      const text = typeof fields.title === "string" ? fields.title : "no title"
      return closed ? `closed: ${text}` : text
    })
    demand(
      JSON.stringify(found.toSorted()) === JSON.stringify(texts.toSorted()),
      `device ${d} to have the lines ${texts.join(", ") || "of nothing"}`,
      found,
    )
  }
const isCopy =
  (d: number, text: string) =>
  ({ devices }: End): void => {
    const found = devices[d]?.records.map(({ fields }) => fields.title)
    demand(JSON.stringify(found) === JSON.stringify([text]), text, found)
  }
/**
 * Phone 1 has a copy set aside, offers a text and shows nothing. So the sheet
 * names no copy. Then both phones have the same subject, under two names: a new
 * sheet shows the name of phone 1 and the copy that the refusal replaces.
 */
const SUBJECT_KIND = 1
const refusedUnderSheet = (account: 0 | 1): Script => {
  const other = account === 0 ? 0 : 2
  return apart(
    [EVENT, SUBJECT],
    [
      add(1),
      type(1, "older"),
      add(0),
      type(0, "v1"),
      join(0, "add"),
      sync(0),
      join(1, "doNotAdd"),
      sync(1),
      type(1, "only in the offer"),
      remove(0),
      sync(0),
      sync(1),
      ...(account === 0 ? [restoreServer, sync(1)] : [leaveWith(1, "keep")]),
      {
        a: "signIn",
        d: 1,
        account,
        choice: "doNotAdd",
        under: {
          a: "all",
          actions: [
            signIn(other, account),
            add(other, 1, SUBJECT_KIND),
            { ...type(other, "theirs"), kind: SUBJECT_KIND },
            sync(other),
            add(1, 1, SUBJECT_KIND),
            { ...type(1, "mine"), kind: SUBJECT_KIND },
          ],
        },
      },
      sync(1),
    ],
    { accounts: 2, devices: 3 },
  )
}

export const OFFERS: readonly Case[] = [
  define(
    "offers: the account is deleted from this phone",
    withOffers([...twoOffers, endAccount(0), closeMessage(0)]),
    { check: offersOnly(0, "open", "closed") },
  ),
  define(
    "offers: the account is deleted from another phone",
    withOffers([...twoOffers, endAccount(1), sync(0)]),
    { check: offersOnly(0, "open", "closed") },
  ),
  define(
    "offers: the server is restored after a deletion of the account",
    withOffers([...twoOffers, endAccount(1), restoreServer, sync(0)]),
    { check: offersOnly(0, "open", "closed") },
  ),
  define(
    "offers: one is brought back without an account, then added to a new one",
    withOffers([
      ...twoOffers,
      endAccount(0),
      closeMessage(0),
      bringBack(0),
      signIn(0, 1),
      sync(0),
    ]),
    {
      check: all(offersOnly(0), ({ accounts }) => {
        const found = accounts[1]?.filter(
          ({ fields }) => fields.title === "open",
        )
        demand(found?.length === 1, "one event brought back", found)
      }),
    },
  ),
  define(
    "offers: the same student starts the account again and adds the data",
    apart([EVENT], [...offersThenErased, join(0, "add")]),
    {
      accepts: ["restore"],
      check: all(ends("personalEvent", "left"), offersOnly(0, "open")),
    },
  ),
  define(
    "offers: the same student starts the account again and does not add the data",
    apart([EVENT], [...offersThenErased, join(0, "doNotAdd")]),
    {
      accepts: ["restore"],
      // The other phone, which was not asked, gives its event back.
      check: all(ends("personalEvent", "left"), offersOnly(0, "open")),
    },
  ),
  define(
    "offers: the same student is back, and the account lacks nothing",
    apart(
      [EVENT],
      [...offersThenErased, sync(1), join(1, "add"), sync(1), join(0, "add")],
    ),
    {
      accepts: ["restore"],
      check: all(ends("personalEvent", "left"), offersOnly(0, "open")),
    },
  ),
  define(
    "offers: a phone with nothing but an offer starts the erased account again",
    apart([EVENT], [...onlyAnOffer, join(1, "add"), sync(1)]),
    {
      accepts: ["restore"],
      check: all(isEmpty(0), offersOnly(1, "only in the offer")),
    },
  ),
  define(
    "offers: a phone with nothing but an offer joins the account started again",
    apart([EVENT], [...onlyAnOffer, join(0, "add"), join(1, "add"), sync(1)]),
    {
      accepts: ["restore"],
      check: all(isEmpty(0), offersOnly(1, "only in the offer")),
    },
  ),
  define(
    "offers: signed out with the data, then the same student is back",
    withOffers([...twoOffers, leaveWith(0, "keep"), signIn(0, 0)]),
    { check: offersOnly(0, "open", "closed") },
  ),
  define(
    "offers: another student adds the data",
    withOffers([...twoOffers, leaveWith(0, "keep"), signIn(0, 1)]),
    { accepts: ["joined"], check: offersOnly(0) },
  ),
  define(
    "offers: another student does not add the data",
    withOffers([...twoOffers, leaveWith(0, "keep"), signIn(0, 1, "doNotAdd")]),
    { accepts: ["joined"], check: offersOnly(0) },
  ),
  define(
    "offers: another student joins, and their account lacks nothing",
    script(
      [EVENT],
      1,
      [
        ...othersAccount,
        ...offerOn(0, "open"),
        leaveWith(0, "keep"),
        signIn(0, 1),
      ],
      { accounts: 2, devices: 3 },
    ),
    { accepts: ["joined"], check: offersOnly(0) },
  ),
  define(
    "offers: after a deletion of the account, somebody does not add the data",
    withOffers([...twoOffers, endAccount(0), signIn(0, 1, "doNotAdd")]),
    { check: all(inAccount(1, isEmpty(0)), offersOnly(0)) },
  ),
  define(
    "offers: a sheet that is cancelled leaves them",
    withOffers([
      ...twoOffers,
      endAccount(0),
      closeMessage(0),
      { ...join(0, "cancel"), account: 1 },
    ]),
    { check: offersOnly(0, "open", "closed") },
  ),
  define(
    "offers: a sheet that is cancelled, and [Ajouter] then ends them",
    withOffers([
      ...twoOffers,
      endAccount(0),
      closeMessage(0),
      { ...join(0, "cancel"), account: 1 },
      signIn(0, 1),
    ]),
    { check: offersOnly(0) },
  ),
]

/** The offers of one item may have several lines, some of them closed. */
const OFFERS_OF_LINES: readonly Case[] = [
  define(
    "offers: an earlier text ends when the account is deleted and somebody adds",
    withOffers([...twoTexts, endAccount(0), signIn(0, 1), sync(0)]),
    { check: linesOf(0) },
  ),
  define(
    "offers: an earlier text stays when the same student is back",
    withOffers([...twoTexts, leaveWith(0, "keep"), signIn(0, 0), sync(0)]),
    {
      accepts: ["restore", "restoredItem"],
      check: linesOf(0, "first", "second"),
    },
  ),
  define(
    "offers: an earlier text ends with the others when somebody does not add",
    withOffers([
      ...twoTextsOneClosed,
      leaveWith(0, "keep"),
      signIn(0, 1, "doNotAdd"),
    ]),
    { accepts: ["joined", "restore", "restoredItem"], check: linesOf(0) },
  ),
  define(
    "offers: a closed line of an earlier text stays closed for the same student",
    withOffers([
      ...twoTextsOneClosed,
      leaveWith(0, "keep"),
      signIn(0, 0),
      sync(0),
    ]),
    {
      accepts: ["restore", "restoredItem"],
      check: linesOf(0, "closed: first", "second"),
    },
  ),
  define(
    "offers: refused by the same student, and an older copy stays: they stay",
    refusedUnderSheet(0),
    { accepts: ["joined", "restore"], check: linesOf(1, "only in the offer") },
  ),
  define(
    "offers: refused by somebody else, who replaces an older copy: they end",
    {
      ...refusedUnderSheet(1),
      actions: [
        ...refusedUnderSheet(1).actions,
        leaveWith(1, "keep"),
        putBack(1),
      ],
    },
    { accepts: ["joined"], check: all(linesOf(1), isCopy(1, "mine")) },
  ),
]

/** Another device brought the event back, and this one joins after that. */
const OFFERS_BROUGHT_BACK: readonly Case[] = [
  define(
    "offers: the event is back with another text, so its line closes and keeps the text",
    apart(
      [EVENT],
      [
        add(1),
        join(1, "add"),
        sync(1),
        join(0, "add"),
        type(1, "first"),
        sync(1),
        type(1, "second"),
        remove(0),
        sync(0),
        sync(1),
        restoreServer,
        join(1, "add"),
        bringBack(1),
        sync(1),
        join(0, "add"),
      ],
    ),
    {
      check: all(
        ends("personalEvent", "second"),
        linesOf(0, "closed: first"),
        linesOf(1),
      ),
      // The restore took the first text from the account, and one line has it.
      accepts: ["restore"],
    },
  ),
  define(
    "offers: the event is back without one of its tasks, so its line stays open",
    script(
      [EVENT, TASK],
      1,
      [
        type(1, "not sent"),
        add(0, 1),
        { ...type(0, "only here"), kind: 1 },
        remove(2),
        sync(2),
        sync(1),
        sync(0),
        leaveWith(0, "keep"),
        bringBack(1),
        sync(1),
        signIn(0),
      ],
      { devices: 3 },
    ),
    {
      check: all(
        ends("personalEvent", "not sent"),
        offers(0, "personalEvent", 1, "only here"),
      ),
    },
  ),
]

/** Device 1 leaves with its data, and joins the account of another person. */
const moved: readonly Action[] = [
  step(0),
  leaveWith(1, "keep", { online: true }),
  join(1, "add", { account: 1 }),
]

const OTHER_ACCOUNT = { accounts: 2 } as const

/** Device 1 has a later value than device 0, and neither has an account. */
const typedOnBoth = (field: number): readonly Action[] => [
  add(0),
  type(0, "sent first", field),
  add(1),
  type(1, "typed later", field),
]
const oneAfterOther = [join(1, "add"), join(0, "add"), sync(0), sync(1)]
const hasNoCopy = ({ devices }: End) =>
  demand(
    devices.every(({ setAside }) => setAside === null),
    "no copy on any device",
    devices.map(({ setAside }) => setAside),
  )
const hasCopy = (d: number) => (end: End) =>
  demand(
    end.devices[d]?.setAside !== null,
    `a copy on device ${d}`,
    end.devices[d],
  )

/** D02, loss 5: what a joining brings has no time, and gives way without a word. */
const OVERTAKEN: readonly Case[] = [
  define(
    "overtaken: a phone and its copy join one after the other, before the first one sends",
    apart([EVENT], [add(0), clone(0), type(1, "typed"), ...oneAfterOther], {
      devices: 1,
    }),
    {
      accepts: ["overtaken"],
      check: all(ends("personalEvent", "personalEvent title 1"), hasNoCopy),
    },
  ),
  define(
    "overtaken: two devices that never met have a note on the same subject",
    apart([SUBJECT], [...typedOnBoth(note), ...oneAfterOther]),
    {
      accepts: ["overtaken"],
      check: all(holds("subject", { note: "sent first" }), hasNoCopy),
    },
  ),
  define(
    "overtaken: two devices that never met named the same calendar",
    apart([CALENDAR], [...typedOnBoth(calendarName), ...oneAfterOther]),
    {
      accepts: ["overtaken"],
      check: holds("calendar", { name: "sent first" }),
    },
  ),
  define(
    "overtaken: an older edit waited on a device of the account",
    apart(
      [SUBJECT],
      [
        add(0),
        join(0, "add"),
        sync(0),
        type(0, "waited", note),
        add(1),
        type(1, "typed later", note),
        join(1, "add"),
        sync(1),
        sync(0),
        sync(1),
      ],
    ),
    {
      accepts: ["overtaken"],
      check: all(holds("subject", { note: "waited" }), hasCopy(1)),
    },
  ),
  define(
    "overtaken: the first one sends before the second one joins, and its text stays",
    apart(
      [EVENT],
      [
        add(0),
        clone(0),
        type(1, "typed"),
        join(1, "add"),
        sync(1),
        join(0, "add"),
        sync(0),
        sync(1),
      ],
      { devices: 1 },
    ),
    { check: all(ends("personalEvent", "typed"), hasCopy(0)) },
  ),
  define(
    "overtaken: what is typed after joining has a time, and stays",
    apart(
      [EVENT],
      [
        add(0),
        clone(0),
        join(1, "add"),
        type(1, "typed"),
        join(0, "add"),
        sync(0),
        sync(1),
      ],
      { devices: 1 },
    ),
    { check: ends("personalEvent", "typed") },
  ),
  define(
    // Seed 207595. D02, loss 3: the first device to sync after a restore decides.
    "overtaken: a restore took the value of the account, and its device gives it back",
    apart(
      [SUBJECT],
      [
        add(0),
        join(0, "add"),
        sync(0),
        backUpServer,
        type(0, "given back", note),
        sync(0),
        add(1),
        type(1, "typed later", note),
        restoreServer,
        join(1, "add"),
        sync(0),
        sync(1),
      ],
    ),
    { accepts: ["restore"], check: holds("subject", { note: "given back" }) },
  ),
]

/**
 * D04: each event meets one other at most, so two equal ones stay two. The restore
 * erases the account, which device 0 starts again, and device 1 has two events
 * that look like the one of the account: one from [Annuler], one from [Restaurer].
 */
const EQUAL_EVENTS: readonly Case[] = [
  define(
    // Seeds 97113758 and 97217322 of the scripts about offers.
    "joining: two equal events here meet one of the account, and the sheet counts the other",
    apart(
      [EVENT, TASK],
      [
        add(1),
        add(1, 1),
        join(1, "add"),
        sync(1),
        join(0, "add"),
        { ...type(1, "typed"), kind: 1 },
        remove(0, 1),
        sync(0),
        sync(1),
        remove(1),
        undo(1),
        restoreServer,
        join(0, "add"),
        sync(0),
        bringBack(1),
      ],
    ),
    {
      accepts: ["restoredItem"],
      check: ({ accounts }) => {
        const kinds = accounts[0]?.map(({ kind }) => kind).toSorted()
        demand(
          JSON.stringify(kinds) === '["personalEvent","personalEvent","task"]',
          "two equal events, and the task that was restored",
          accounts[0],
        )
      },
    },
  ),
]

const TASK_ALONE: readonly Case[] = [
  define(
    // Seed 6328877. Edge case 46: the app lists it under "Tâches sans cours".
    "joining: a phone whose tables were emptied brings a task without its event",
    script(
      [EVENT, TASK],
      2,
      [type(0, "later", 0, 1), { a: "wipe", d: 1 }, ...moved],
      OTHER_ACCOUNT,
    ),
    { accepts: ["taskAlone"] },
  ),
  define(
    "joining: a phone with all its tables brings the task and its event",
    script([EVENT, TASK], 2, [type(0, "later", 0, 1), ...moved], OTHER_ACCOUNT),
    {
      check: ({ accounts }) =>
        demand(
          accounts[1]?.length === 2,
          "the event and its task in the other account",
          accounts[1],
        ),
    },
  ),
]

/** The scripts about several accounts and several restores. */
export const JOINING_CASES: readonly Case[] = [
  ...RESTORES,
  ...WRONG_ORDER,
  ...CALENDARS,
  ...JOINING,
  ...ERASED,
  ...OFFERS,
  ...OFFERS_OF_LINES,
  ...OFFERS_BROUGHT_BACK,
  ...EQUAL_EVENTS,
  ...TASK_ALONE,
  ...OVERTAKEN,
]
