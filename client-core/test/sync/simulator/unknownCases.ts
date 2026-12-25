import type { AnyChange, Fields, Json } from "../../../src/sync/contract"
import {
  add,
  addAgain,
  backUpServer,
  bringBack,
  CALENDAR,
  type Case,
  define,
  demand,
  edit,
  EVENT,
  offersNothing,
  remove,
  restoreServer,
  script,
  signIn,
  signOut,
  sync,
  tooLong,
  type,
  undo,
  wait,
  upgrade,
} from "./cases"
import type { Action } from "./script"
import { DATE_MARK, REPEATS_PLAIN_EVENT, SERIES } from "./series"
import { toText } from "./toText"
import type { End } from "./world"

// Device 1 has an older version, and holds what that version does not know: a field of
// an event, and a mark of a kind that it has no list for. The account lacks one of them,
// after a restore or because the device joins. The older version keeps it and says so,
// and its update sends it (D03).

/** Two names that an older version does not have, and where they are. */
export type Unknown = {
  /** Before the name of each script. */
  readonly name: string
  /** Of `KIND_CHOICES`: the events that have the field, and the marks. */
  readonly kinds: readonly [holder: number, mark: number]
  readonly field: string
  readonly markKind: string
}

const [holder, mark, event] = [0, 1, 2]
/** The first field of a holder is the unknown one. An older app begins with the title. */
const value = 0
const shownTitle = 0
const hidden = 0
/** The numbers of `add`: a new event with the field, or the field in a plain one. */
const [NEW, FILL] = [1, REPEATS_PLAIN_EVENT]
/** The same format number, so this update compares nothing by itself. */
const toFirst: Action = { a: "upgrade", d: 1, first: true }
const removeData = (d: number): Action => ({
  a: "signOut",
  d,
  mode: "remove",
  online: true,
})

type What = "the event" | "the field" | "the mark"
const LACKS: readonly {
  readonly what: What
  /** What the account has, then what only device 1 is left with. */
  readonly base: readonly Action[]
  readonly more: readonly Action[]
  /** Events with the field, and marks that hide something, when nothing is lost. */
  readonly whole: readonly [number, number]
  readonly without: readonly [number, number]
}[] = [
  {
    what: "the event",
    base: [],
    more: [add(0, holder, NEW), add(0, mark)],
    whole: [1, 1],
    without: [0, 0],
  },
  {
    what: "the field",
    base: [add(0, event)],
    more: [add(0, holder, FILL)],
    whole: [1, 0],
    without: [0, 0],
  },
  {
    what: "the mark",
    base: [add(0, holder, NEW)],
    more: [add(0, mark)],
    whole: [1, 1],
    without: [1, 0],
  },
]
type Lack = (typeof LACKS)[number]

/** `target`: the account that lacks something, which device 1 is in from now on. */
const MOMENTS: readonly {
  readonly when: string
  readonly target: number
  readonly begin: (lack: Lack) => readonly Action[]
  /** What the judge says when the student removes the data all the same. */
  readonly removing: (lack: Lack) => Pick<Case, "accepts">
}[] = [
  {
    when: "after a restore",
    target: 0,
    begin: ({ base, more }) => [
      ...base,
      sync(0),
      sync(1),
      backUpServer,
      ...more,
      sync(0),
      sync(1),
      removeData(0),
      restoreServer,
      sync(1),
    ],
    removing: ({ what }) => ({
      accepts: what === "the mark" ? [] : ["removed"],
    }),
  },
  {
    when: "at a joining",
    target: 1,
    begin: ({ base, more }) => [
      ...base,
      sync(0),
      signOut(0),
      signIn(0, 1),
      sync(0),
      signOut(0),
      signIn(0),
      ...more,
      sync(0),
      sync(1),
      removeData(0),
      { a: "signOut", d: 1, mode: "ended" },
      backUpServer,
      signIn(1, 1),
      sync(1),
    ],
    // The first account still has it.
    removing: () => ({ accepts: [] }),
  },
]

const every =
  (...checks: readonly ((end: End) => void)[]) =>
  (end: End) => {
    for (const check of checks) check(end)
  }

/** Every script about these two names. */
export function getUnknownCases(unknown: Unknown): readonly Case[] {
  const { name, field, markKind } = unknown
  const isSet = (one: Json | undefined) => one !== undefined && one !== null
  const inTarget = (end: End, target: number) => end.accounts[target] ?? []
  const counts =
    (target: number, [events, marks]: readonly [number, number]) =>
    (end: End) => {
      const all = inTarget(end, target)
      const found = [
        all.filter(({ fields }) => isSet(fields[field])).length,
        all.filter((one) => one.kind === markKind && one.fields.hidden).length,
      ]
      demand(
        found[0] === events && found[1] === marks,
        `${events} events with the field, and ${marks} marks`,
        found,
      )
    }
  const changesOf = ({ requests }: End, device: number) =>
    requests.flatMap((one, index) =>
      one.device === device
        ? one.request.changes.map((change) => ({ change, index }))
        : [],
    )
  const isUnknown = ({ kind, set = {} }: AnyChange) =>
    kind === markKind || field in set
  /** Once each, as a repair, and nothing more in a later comparison. */
  const isSentOnce =
    ([events, marks]: readonly [number, number]) =>
    (end: End) => {
      const sent = changesOf(end, 1).filter(({ change }) => isUnknown(change))
      demand(
        sent.length === events + marks &&
          sent.every(({ change }) => change.at === null),
        `${events + marks} repairs with what the version did not know`,
        sent,
      )
    }
  const sentBy = ({ whole, without }: Lack) =>
    isSentOnce([whole[0] - without[0], whole[1] - without[1]])
  const goesAtOnce = (end: End) => {
    const all = changesOf(end, 1)
    const typed = all.find(({ change }) => {
      const set: Fields = change.set ?? {}
      return set.title === "typed since"
    })
    const held = all.find(({ change }) => isUnknown(change))
    demand(
      typed !== undefined && held !== undefined && typed.index < held.index,
      "the title sent before what waits for the update",
      all,
    )
  }
  /** What device 0 typed last is what the account has. */
  const endsAsTyped =
    (target: number, kind: string, named: string) => (end: End) => {
      const typed = changesOf(end, 0)
        .filter(({ change }) => change.kind === kind && change.at !== null)
        .flatMap(({ change }) => {
          const set: Fields = change.set ?? {}
          const said = set[named]
          return said === undefined ? [] : [said]
        })
        .at(-1)
      const found = inTarget(end, target)
        .filter((one) => one.kind === kind && isSet(one.fields[named]))
        .map(({ fields }) => fields[named])
      demand(
        typed !== undefined &&
          found.length === 1 &&
          toText(found[0]) === toText(typed),
        `${named} as device 0 typed it: ${JSON.stringify(typed)}`,
        found,
      )
    }

  const kinds = [...unknown.kinds, EVENT]
  const defineAll = (moment: (typeof MOMENTS)[number], lack: Lack) => {
    const { when, target, begin, removing } = moment
    const { what, whole, without } = lack
    const play = (
      how: string,
      actions: readonly Action[],
      options: Parameters<typeof define>[2] = {},
    ) =>
      define(
        `${name}: ${when} the account lacks ${what}, ${how}`,
        script(kinds, 0, [...begin(lack), ...actions], {
          oldApp: true,
          accounts: 2,
        }),
        { check: every(counts(target, whole), sentBy(lack)), ...options },
      )
    const isAboutMark = what === "the mark"
    /** Device 0 gives it a value of its own, while the one of device 1 waits. */
    const typeThere: readonly Action[] = isAboutMark
      ? [add(0, mark), edit(0, hidden, mark)]
      : [add(0, holder, FILL)]
    const winner = isAboutMark
      ? endsAsTyped(target, markKind, "hidden")
      : endsAsTyped(target, "personalEvent", field)
    return [
      play("and the data is removed right after the update", [
        toFirst,
        sync(1),
        removeData(1),
        signIn(0, target),
      ]),
      play(
        "and the data is removed before the update, which is said",
        [removeData(1), signIn(0, target)],
        { ...removing(lack), check: counts(target, without) },
      ),
      play(
        "and what the version knows does not wait",
        [
          type(1, "typed since", shownTitle, holder),
          sync(1),
          upgrade(1),
          sync(1),
          backUpServer,
          restoreServer,
          sync(1),
        ],
        { check: every(counts(target, whole), sentBy(lack), goesAtOnce) },
      ),
      play(
        "and gets a value elsewhere before the update",
        [
          signIn(0, target),
          sync(0),
          ...typeThere,
          sync(0),
          sync(1),
          toFirst,
          sync(1),
          sync(0),
        ],
        { check: winner },
      ),
      play(
        "and gets a value elsewhere that arrives after the update",
        [
          signIn(0, target),
          sync(0),
          ...typeThere,
          toFirst,
          sync(1),
          sync(0),
          sync(1),
        ],
        { check: winner },
      ),
      play("and the server is restored again from the same backup", [
        restoreServer,
        sync(1),
        toFirst,
        sync(1),
      ]),
      play("and the server is restored again from a newer backup", [
        backUpServer,
        restoreServer,
        sync(1),
        toFirst,
        sync(1),
      ]),
      play("and the student signs out and comes back", [
        signOut(1),
        signIn(1, target),
        sync(1),
        toFirst,
        sync(1),
      ]),
      // Only the text that was refused stays here: the student can correct it.
      play(
        "and the account refuses a text meanwhile",
        [tooLong(1), sync(1), toFirst, sync(1)],
        {
          accepts: ["refused"],
          check: every(counts(target, whole), sentBy(lack)),
        },
      ),
      play("and the app is killed", [
        { a: "kill", d: 1, after: 2 },
        sync(1),
        sync(1),
        toFirst,
        sync(1),
      ]),
      play(
        "and the event is deleted elsewhere",
        [
          signIn(0, target),
          sync(0),
          remove(0, event),
          sync(0),
          sync(1),
          toFirst,
          sync(1),
          sync(0),
        ],
        { check: counts(target, [0, whole[1]]) },
      ),
    ]
  }

  /** The same event under another id, with another value, in the other account. */
  const twoEqual = define(
    `${name}: two equal events with two values stay two when a device joins`,
    script(
      kinds,
      0,
      [
        add(0, holder, NEW),
        add(0, mark),
        sync(0),
        sync(1),
        signOut(0),
        remove(0, holder),
        undo(0),
        edit(0, value, holder),
        signIn(0, 1),
        sync(0),
        { a: "signOut", d: 1, mode: "ended" },
        signIn(1, 1),
        sync(1),
        toFirst,
        sync(1),
        sync(0),
      ],
      { oldApp: true, accounts: 2 },
    ),
    { check: counts(1, [2, 1]) },
  )

  /**
   * Device 1 brings an event back from its line, which names all that it has: the
   * student added it now. A restore takes that event again. Nobody adds it this time, so
   * what the version does not know waits. The line closed before, and nothing opens it.
   */
  const broughtBack = [
    { how: "and the app is updated", ending: [toFirst, sync(1)] },
    {
      how: "and its data is removed right after the update",
      ending: [toFirst, sync(1), removeData(1)],
    },
  ].map(({ how, ending }) =>
    define(
      `${name}: a restore takes a text brought back, ${how}`,
      script(
        kinds,
        0,
        [
          add(0, holder, NEW),
          sync(0),
          sync(1),
          type(1, "typed", shownTitle, holder),
          remove(0, holder),
          sync(0),
          sync(1),
          backUpServer,
          bringBack(1),
          sync(1),
          removeData(0),
          restoreServer,
          sync(1),
          ...ending,
          signIn(0),
        ],
        { oldApp: true },
      ),
      {
        check: every(counts(0, [1, 0]), offersNothing(0, 1), (end) => {
          const said = changesOf(end, 1).filter(({ change }) =>
            isUnknown(change),
          )
          const names = said.map(({ change: { set = {}, replaces = [] } }) => [
            "title" in set,
            replaces.length,
          ])
          demand(
            toText(names) ===
              toText([
                [true, 0],
                [false, 0],
              ]),
            "the whole event once, then the field alone",
            said,
          )
        }),
      },
    ),
  )

  /** Each value of the field is in an open line of device 1, with the title. */
  const offersValues = (count: number) => (end: End) => {
    const open = (end.devices[1]?.offers ?? []).filter(({ closed }) => !closed)
    const values = new Set(
      open.flatMap(({ fields }) =>
        isSet(fields[field]) && fields.title === "T2"
          ? [toText(fields[field])]
          : [],
      ),
    )
    demand(
      open.length === count && values.size === count,
      `${count} open lines on device 1, each with its own value`,
      open,
    )
  }
  const syncBoth = [sync(0), sync(1)]
  const typeText = [type(0, "T2", shownTitle, event), sync(0)]
  const fill = [add(0, holder, FILL), sync(0)]
  /** Device 1 has a line already. It gets the value, and the account loses it. */
  const deleteWaiting: readonly Action[] = [
    sync(1),
    removeData(0),
    restoreServer,
    sync(1),
    signIn(0),
    sync(0),
    remove(0, event),
    ...syncBoth,
  ]
  /** The line has the text alone, and the event comes back with the value too. */
  const afterLine = (
    how: string,
    meanwhile: readonly Action[],
    later: readonly Action[] = [],
  ) =>
    define(
      `${name}: an event is deleted while its value waits, ${how}`,
      script(
        kinds,
        0,
        [
          add(0, event),
          ...syncBoth,
          backUpServer,
          ...typeText,
          remove(1, event),
          sync(1),
          ...meanwhile,
          restoreServer,
          ...syncBoth,
          ...typeText,
          sync(1),
          backUpServer,
          ...fill,
          ...deleteWaiting,
          ...later,
        ],
        { oldApp: true },
      ),
      { check: offersValues(1) },
    )
  const lines = [
    afterLine("and the student closed the line of its text", [
      { a: "closeOffer", d: 1, n: 0 },
    ]),
    afterLine(
      "and the line of its text ends in five days",
      [wait(25 * 24)],
      [wait(6 * 24), sync(1)],
    ),
    define(
      `${name}: an event is deleted while its value waits, and a line has another value`,
      script(
        kinds,
        0,
        [
          add(0, event),
          ...syncBoth,
          ...typeText,
          sync(1),
          backUpServer,
          ...fill,
          remove(1, event),
          sync(1),
          restoreServer,
          ...syncBoth,
          ...fill,
          edit(0, value, holder),
          sync(0),
          ...deleteWaiting,
        ],
        { oldApp: true },
      ),
      { check: offersValues(2) },
    ),
  ]

  return [
    ...MOMENTS.flatMap((moment) =>
      LACKS.flatMap((lack) => defineAll(moment, lack)),
    ),
    twoEqual,
    ...broughtBack,
    ...lines,
  ]
}

/**
 * The same with a field of a calendar. Its value waits on device 1, and the account
 * puts the calendar into another one meanwhile (D05): the value goes with it.
 */
export function getUnknownCalendarCases({
  name,
  kind,
  field,
}: Pick<Unknown, "name" | "field"> & { readonly kind: number }) {
  const kinds = [CALENDAR, kind]
  const [calendar, fill] = [0, 1]
  const lose: Action = { a: "loseCalendar", n: 0, several: true }
  const waits: readonly Action[] = [
    add(0, calendar),
    sync(0),
    sync(1),
    backUpServer,
    add(0, fill),
    sync(0),
    sync(1),
    removeData(0),
    restoreServer,
    sync(1),
  ]
  /** Device 0 adds the address again, and then the lost calendar too. */
  const merge: readonly Action[] = [
    signIn(0),
    sync(0),
    lose,
    add(0, calendar),
    sync(0),
    addAgain(0),
    sync(0),
  ]
  const isThere = (account: number) => (end: End) => {
    const found = (end.accounts[account] ?? []).filter(
      (one) => one.kind === "calendar",
    )
    demand(
      found.length === 1 && found[0]?.fields[field] !== undefined,
      `one calendar with ${field}`,
      found,
    )
    // Not of the calendar that is gone.
    const sent = end.requests
      .filter(({ device }) => device === 1)
      .flatMap(({ request }) => request.changes)
    demand(
      sent.length === 1 && sent[0]?.record === found[0]?.record,
      `${field} sent once, for the calendar that stays`,
      sent,
    )
  }
  const play = (how: string, actions: readonly Action[], account = 0): Case =>
    define(
      `${name}: a value of a calendar waits, and the calendar goes into another one ${how}`,
      script(kinds, 0, [...actions, toFirst, sync(1)], {
        oldApp: true,
        accounts: 2,
      }),
      { check: isThere(account) },
    )
  const deleted = define(
    `${name}: a value of a calendar waits, and the calendar is deleted`,
    script(
      kinds,
      0,
      [...waits, signIn(0), sync(0), remove(0, calendar), sync(0), sync(1)],
      { oldApp: true },
    ),
    {
      // Nothing of a calendar is offered back: it would come back without its link.
      check: (end) => {
        offersNothing(0, 1)(end)
        const left = [end.accounts[0], ...end.devices.map((d) => d.records)]
        demand(!left.flat().some(Boolean), "no calendar anywhere", left)
      },
    },
  )
  return [
    deleted,
    play("in a page", [...waits, ...merge, sync(1)]),
    play("while the device is signed out", [
      ...waits,
      signOut(1),
      ...merge,
      signIn(1),
      sync(1),
    ]),
    play(
      "of another account, which the device joins",
      [
        ...waits,
        signIn(0, 1),
        add(0, calendar),
        sync(0),
        { a: "signOut", d: 1, mode: "ended" },
        signIn(1, 1),
        sync(1),
      ],
      1,
    ),
  ]
}

/** What format 2 added, for the version from before it. */
export const UNKNOWN_CASES = getUnknownCases({
  name: "series: an older version",
  kinds: [SERIES, DATE_MARK],
  field: "repeat",
  markKind: "dateMark",
})
