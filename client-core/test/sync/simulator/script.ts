// A script is plain data. Each number is taken modulo what exists at that moment,
// so any part of a script still runs. That is what makes a script short after a
// failure.

import type { Day, SeriesAnswer } from "../../../src/events"
import { makeRefused } from "./judge"
import type { DateEdit, NewEvent } from "./plannedEdits"

export type Fate = "ok" | "loseRequest" | "loseAnswer" | "twice"

/** The student types while the engine works, before its nth write. */
export type Busy = {
  readonly before: number
  readonly kind: number
  readonly n: number
  readonly field: number
  /** A script written by hand names what it looks for at the end. */
  readonly value?: string
}

export type SignIn = {
  a: "signIn"
  d: number
  account: number
  choice: "add" | "doNotAdd" | "cancel"
  /** The phone app ends its session first, then cancels. */
  isSessionFirst?: true
  /** What happens while the sheet is on the screen. */
  under?: Under
  fates?: readonly Fate[]
}

/** Under the sheet that asks to join an account. */
export type Under =
  /**
   * Another tab: the session is now the one of this person. `isLate`: only once
   * the student has answered and the account was read, before it starts.
   */
  | { a: "session"; account: number; isLate?: boolean }
  /** Several things, for a script written by hand. */
  | { a: "all"; actions: readonly Action[] }
  | Extract<
      Action,
      {
        a: "add" | "edit" | "delete" | "sync" | "restoreServer" | "backUpServer"
      }
    >

export type Action =
  | { a: "add"; d: number; kind: number; n: number }
  | {
      a: "edit"
      d: number
      kind: number
      n: number
      field: number
      /** Null takes the value away, for a color for example. */
      value?: string | null
    }
  /** Changes a value and changes it back. */
  | { a: "editBack"; d: number; kind: number; n: number; field: number }
  | { a: "clear"; d: number; kind: number; n: number; field: number }
  | { a: "tooLong"; d: number; n: number }
  | { a: "delete"; d: number; kind: number; n: number }
  | { a: "undo"; d: number }
  | { a: "move"; d: number; n: number; to: number }
  /** Puts a task on another event, by its number. */
  | { a: "changeOwner"; d: number; n: number; to: number }
  | ({ a: "addEvent"; d: number } & NewEvent)
  /**
   * The student changes one date of the screen with `planSeriesEdit`: the one of this
   * rank, or the first one of this day. No script of `drawScript` does it.
   */
  | {
      a: "editDate"
      d: number
      on: number | Day
      edit: DateEdit
      /** One of those that are offered, or its rank among them. */
      answer?: SeriesAnswer | number
      /** What happens while the form is open, then while the question is. */
      opened?: readonly Action[]
      asked?: readonly Action[]
    }
  /** The last change of a date on this device, as one step. */
  | { a: "undoEdit"; d: number }
  | { a: "openForm"; d: number; kind: number; n: number }
  | { a: "saveForm"; d: number; field: number; mode: "all" | "changed" }
  /** From the line, or from the account screen once the line is closed. */
  | {
      a: "restoreOffer"
      d: number
      n: number
      closed?: boolean
      /** Only the lines with this text: two of one deletion come by their ids. */
      text?: string
    }
  | { a: "closeOffer"; d: number; n: number }
  /** Syncs until nothing is left. */
  | { a: "sync"; d: number; tab?: number; fates: readonly Fate[]; busy?: Busy }
  /** One request, then no network. */
  | { a: "step"; d: number; tab?: number; fate: Fate; busy?: Busy }
  /** Two tabs of one browser at the same moment. */
  | { a: "tabs"; d: number; fates: readonly Fate[]; busy?: Busy }
  /** Two devices at the same moment. */
  | { a: "together"; d: number; e: number }
  /** The student types on device `e` while a request of `d` is on its way. */
  | {
      a: "slow"
      d: number
      e: number
      /**
       * Or deletes, adds a missing calendar again, moves a task to event `field`, or
       * brings a line back (`press`), as `restoreOffer` does.
       */
      does?: "delete" | "addAgain" | "changeOwner" | "press"
      closed?: boolean
      text?: string
      minutes: number
      kind: number
      n: number
      field: number
      fate: Fate
      /** What happens before the server hears of this request. Never drawn. */
      meanwhile?: readonly Action[]
    }
  /** A request that was stuck in the network arrives again. */
  | { a: "replay"; n: number }
  | SignIn
  | {
      a: "signOut"
      d: number
      mode: "keep" | "remove" | "ended"
      /** It reaches the server first, and hears of a restore. */
      online?: boolean
    }
  /** The data from before joining, on a device that signed out. */
  | { a: "putBack"; d: number }
  /**
   * The account is deleted while a request of the second tab is on its way. The
   * first tab removes its data, joins `account` and adds an item, then the answer
   * comes. No script is drawn with it, and the deleted account must be empty: the
   * judge has no rule for what a student deletes with the account.
   */
  | { a: "deleteAccount"; d: number; account: number }
  /**
   * The student deletes the account from this device. The others hear it at their
   * next sync. Nobody signs in to it again: its student gets a new login (D10).
   */
  | { a: "endAccount"; d: number }
  /** The app starts, and the student closes the message about the deletion. */
  | { a: "closeMessage"; d: number }
  /** The app is killed at its nth next step. */
  | { a: "kill"; d: number; after: number }
  /** A copy of the device, at once or from the last backup. */
  | { a: "clone"; d: number }
  | { a: "backUp"; d: number }
  | { a: "fromBackup"; d: number; lost?: boolean }
  /** To the newest version, or to the first one that stores repeating events. */
  | { a: "upgrade"; d: number; first?: true }
  | { a: "downgrade"; d: number }
  /**
   * A version from before the queue, then back. D11 keeps such a version from
   * ever being public, so no script is drawn with it.
   */
  | { a: "withoutQueue"; d: number }
  | { a: "withQueue"; d: number }
  /** The tables of the app are emptied by a bug or a tool. */
  | { a: "wipe"; d: number }
  | { a: "clock"; d: number; minutes: number }
  | { a: "wait"; hours: number }
  | { a: "backUpServer" }
  /** From the last backup, or from an older one. */
  | { a: "restoreServer"; back?: number }
  /**
   * The server no longer has the calendars of an address. A script written by
   * hand may do it although the address has several subscriptions, which merge
   * when the student adds one of them again.
   */
  | { a: "loseCalendar"; n: number; several?: boolean }
  /**
   * The student imports the link of a missing calendar again. The apps let them
   * give it a name.
   */
  | { a: "addAgain"; d: number; n: number; name?: string }
  /** The accounts take no new item. No script is drawn with it. */
  | { a: "fillAccounts"; isFull: boolean }
  /** 180 days pass for the memory of the changes. */
  | { a: "forget" }

export type ActionName = Action["a"]

export type Script = {
  readonly devices: number
  /** All to account 0 at the beginning. */
  readonly signedIn: boolean
  /** Device 1 runs the version before. */
  readonly oldApp: boolean
  readonly accounts: number
  /** Indexes of `KIND_CHOICES`. */
  readonly kinds: readonly number[]
  /** Items that every device has at the beginning. */
  readonly shared: number
  /** Records in one page of an answer. */
  readonly page: number
  /** A message always ends between the creation of an item and its first edit. */
  readonly isCut?: boolean
  /**
   * The server spreads the records of one change over two pages. `design.md` allows
   * it for one large deletion only, and the real server never does it for another
   * change. These scripts show that the app would lose nothing then either.
   */
  readonly isSpread?: boolean
  readonly actions: readonly Action[]
}

/** The same numbers for the same seed, on every machine. */
export function createRandom(seed: number) {
  let state = seed >>> 0
  const next = () => {
    state = (state + 0x6d2b79f5) >>> 0
    let mixed = state
    mixed = Math.imul(mixed ^ (mixed >>> 15), mixed | 1)
    mixed ^= mixed + Math.imul(mixed ^ (mixed >>> 7), mixed | 61)
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 0x1_0000_0000
  }
  const upTo = (most: number) => Math.floor(next() * (most + 1))
  const pick = <T>(choices: readonly T[]): T =>
    choices[upTo(choices.length - 1)] as T
  return { next, upTo, pick, isTrue: (chance = 0.5) => next() < chance }
}
export type Random = ReturnType<typeof createRandom>

const FATES: readonly Fate[] = [
  "ok",
  "ok",
  "ok",
  "ok",
  "ok",
  "loseRequest",
  "loseAnswer",
  "loseAnswer",
  "twice",
]

/**
 * One press on [Restaurer] out of four falls while a request of its device is on its way.
 * The choice has numbers of its own, so the rest of each seed stays as it was. The device
 * that is `away` has no network.
 */
export function pressDuringRequests(
  seed: number,
  actions: readonly Action[],
  away: number | null = null,
): readonly Action[] {
  const random = createRandom(seed ^ 0x7e55)
  return actions.map((action): Action => {
    if (action.a !== "restoreOffer" || !random.isTrue(0.25)) return action
    const { d } = action
    if (d === away) return action
    const slow = {
      e: d,
      minutes: 0,
      kind: 0,
      field: 0,
      fate: random.pick(FATES),
    }
    return { ...slow, ...action, a: "slow", does: "press" }
  })
}

/** How often each action is drawn, and with which numbers. */
const DRAWS: {
  readonly [A in ActionName]: readonly [
    weight: number,
    draw: (random: Random) => Omit<Extract<Action, { a: A }>, "a">,
  ]
} = (() => {
  const item = (random: Random) => ({
    d: random.upTo(3),
    kind: random.upTo(5),
    n: random.upTo(5),
  })
  const field = (random: Random) => ({
    ...item(random),
    field: random.upTo(11),
  })
  const device = (random: Random) => ({ d: random.upTo(3) })
  const some = (random: Random) => ({ d: random.upTo(3), n: random.upTo(5) })
  const nothing = () => ({})
  const fates = (random: Random) =>
    Array.from({ length: random.upTo(4) }, () => random.pick(FATES))
  const busy = (random: Random, chance: number) => {
    if (!random.isTrue(chance)) return {}
    const { kind, n, field: name } = field(random)
    return { busy: { before: random.upTo(3), kind, n, field: name } }
  }
  const under = (random: Random): Under => {
    const a = random.pick([
      "session",
      "add",
      "edit",
      "delete",
      "sync",
      "restoreServer",
    ] as const)
    if (a === "session") return { a, account: random.upTo(1) }
    if (a === "restoreServer") return { a }
    if (a === "sync") return { a, ...device(random), fates: [] }
    return a === "edit" ? { a, ...field(random) } : { a, ...item(random) }
  }
  const tab = (random: Random) => (random.isTrue(0.25) ? { tab: 1 } : {})
  return {
    add: [8, item],
    edit: [14, field],
    editBack: [2, field],
    clear: [2, field],
    tooLong: [1, some],
    delete: [5, item],
    undo: [2, device],
    move: [4, (random) => ({ ...some(random), to: random.upTo(5) })],
    openForm: [2, item],
    saveForm: [
      3,
      (random) => ({
        ...device(random),
        field: random.upTo(3),
        mode: "changed",
      }),
    ],
    restoreOffer: [3, some],
    closeOffer: [1, some],
    sync: [
      16,
      (random) => ({
        ...device(random),
        ...tab(random),
        fates: fates(random),
        ...busy(random, 0.3),
      }),
    ],
    step: [
      8,
      (random) => ({
        ...device(random),
        ...tab(random),
        fate: random.pick(FATES),
        ...busy(random, 0.3),
      }),
    ],
    tabs: [
      4,
      (random) => ({
        ...device(random),
        fates: fates(random),
        ...busy(random, 0.5),
      }),
    ],
    together: [2, (random) => ({ ...device(random), e: random.upTo(3) })],
    slow: [
      3,
      (random) => ({
        ...field(random),
        e: random.upTo(3),
        minutes: random.pick([0, 1, 5]),
        fate: random.pick(FATES),
        ...(random.isTrue(0.2) && {
          does: random.pick(["delete", "addAgain"] as const),
        }),
      }),
    ],
    replay: [2, (random) => ({ n: random.upTo(5) })],
    signIn: [
      5,
      (random) => ({
        ...device(random),
        account: random.upTo(1),
        choice: random.pick([
          "add",
          "add",
          "add",
          "doNotAdd",
          "doNotAdd",
          "cancel",
        ] as const),
        ...(random.isTrue(0.3) && { under: under(random) }),
        ...(random.isTrue(0.2) && { fates: fates(random) }),
      }),
    ],
    signOut: [
      3,
      (random) => ({
        ...device(random),
        mode: random.pick(["keep", "remove", "ended"] as const),
        ...(random.isTrue() && { online: true }),
      }),
    ],
    putBack: [1, device],
    deleteAccount: [
      0,
      (random) => ({ ...device(random), account: random.upTo(1) }),
    ],
    // Drawn by `drawOffers` only: a weight here would change every seed.
    endAccount: [0, device],
    closeMessage: [0, device],
    kill: [4, (random) => ({ ...device(random), after: random.upTo(12) })],
    clone: [1, device],
    backUp: [2, device],
    fromBackup: [
      3,
      (random) => ({
        ...device(random),
        ...(random.isTrue(0.33) && { lost: true }),
      }),
    ],
    upgrade: [1, device],
    downgrade: [1, device],
    withoutQueue: [0, device],
    withQueue: [0, device],
    wipe: [1, device],
    clock: [
      2,
      (random) => ({ ...device(random), minutes: random.upTo(5760) - 2880 }),
    ],
    wait: [2, (random) => ({ hours: random.pick([0.1, 1, 24, 400]) })],
    backUpServer: [2, nothing],
    restoreServer: [
      2,
      (random) => (random.isTrue(0.3) ? { back: 1 + random.upTo(2) } : {}),
    ],
    loseCalendar: [2, (random) => ({ n: random.upTo(5) })],
    addAgain: [3, some],
    changeOwner: [0, (random) => ({ ...some(random), to: random.upTo(5) })],
    // Those of `plannedScript.ts`.
    addEvent: [
      0,
      (random) => ({
        ...device(random),
        title: "Event",
        day: "2026-10-08",
        hour: ["18:00", 90],
      }),
    ],
    editDate: [
      0,
      (random) => ({ ...device(random), on: 0, edit: { do: "delete" } }),
    ],
    undoEdit: [0, device],
    fillAccounts: [0, () => ({ isFull: false })],
    forget: [1, nothing],
  }
})()

const MUTABLE: readonly ActionName[] = [
  "signOut",
  "kill",
  "clone",
  "restoreServer",
  "tooLong",
  "delete",
  "replay",
  "clock",
  "add",
  "move",
]

const ABOUT_ACCOUNTS: ReadonlySet<ActionName> = new Set([
  "signIn",
  "signOut",
  "putBack",
  "backUpServer",
  "restoreServer",
])

/**
 * Two devices share an account, a restore erases it, and one of them starts it
 * again. Chance alone almost never draws these steps in this order.
 */
function drawErased(random: Random, draw: () => Action): Action[] {
  const join = (d: number): Action => ({
    a: "signIn",
    d,
    account: 0,
    choice: "add",
  })
  const sync = (d: number): Action => ({ a: "sync", d, fates: [] })
  const steps: Action[] = [
    join(0),
    sync(0),
    join(1),
    sync(1),
    { a: "restoreServer" },
    sync(1),
    join(1),
  ]
  return steps.flatMap((step) => (random.isTrue(0.3) ? [draw(), step] : [step]))
}

/**
 * Each script uses few kinds and leaves out some actions, so that the devices
 * meet on the same items.
 */
export function drawScript(
  seed: number,
  { longest = 40, without = [] as readonly ActionName[] } = {},
): Script {
  const random = createRandom(seed)
  const muted = new Set([
    ...without,
    ...MUTABLE.filter(() => random.isTrue(0.35)),
  ])
  const names = (Object.keys(DRAWS) as ActionName[]).filter(
    (name) => !muted.has(name),
  )
  // Some scripts are about the account itself: restores in a row, and joining.
  const isAboutAccounts = random.isTrue(0.35)
  const weightOf = (name: ActionName) =>
    DRAWS[name][0] * (isAboutAccounts && ABOUT_ACCOUNTS.has(name) ? 4 : 1)
  const total = names.reduce((sum, name) => sum + weightOf(name), 0)
  const draw = (): Action => {
    let left = random.next() * total
    const name =
      names.find((one) => (left -= weightOf(one)) < 0) ?? ("sync" as const)
    return { a: name, ...DRAWS[name][1](random) } as Action
  }
  const kinds = [0, 1, 2, 3, 4, 5].filter(() => random.isTrue())
  // Otherwise the first backup is older than every account: it erases them.
  const signedIn = random.isTrue(isAboutAccounts ? 0.35 : 0.7)
  const isErased = !signedIn && isAboutAccounts && random.isTrue()
  const actions = Array.from({ length: 1 + random.upTo(longest - 1) }, draw)
  return {
    devices: 2 + random.upTo(1),
    signedIn,
    oldApp: random.isTrue(0.3),
    accounts: 1 + random.upTo(1),
    kinds: kinds.length > 0 ? kinds : [1, 2],
    shared: random.upTo(3),
    page: random.pick([2, 4, 1000]),
    actions: pressDuringRequests(
      seed,
      isErased ? [...drawErased(random, draw), ...actions] : actions,
    ),
    // Drawn last. Chance alone almost never ends a message there.
    isCut: random.isTrue(0.25),
  }
}

/**
 * The tasks go from one event to another, also while a request is on its way. A weight
 * in `DRAWS` would change every seed of `drawScript`.
 */
export function drawMoves(seed: number): Script {
  const random = createRandom(seed)
  const drawn = drawScript(seed)
  const actions = drawn.actions.flatMap((action): Action[] => {
    const isSlowEdit = action.a === "slow" && action.does !== "press"
    if (isSlowEdit && random.isTrue(0.6))
      return [{ ...action, does: "changeOwner" }]
    if (!random.isTrue(0.2)) return [action]
    const d = random.upTo(2)
    const move = { n: random.upTo(5), to: random.upTo(5) }
    return [{ a: "changeOwner", d, ...move }, action]
  })
  return { ...drawn, kinds: [1, 2], actions }
}

/**
 * A calendar that the server lost is added again while the account fills several
 * pages, and the server is restored. Chance alone almost never draws these steps
 * in this order: it chooses the values, what is left out and what comes between.
 */
export function drawCalendars(seed: number): Script {
  const random = createRandom(seed)
  const [mine, other] = random.isTrue() ? [0, 1] : [1, 0]
  const sync = (d: number): Action => ({ a: "sync", d, fates: [] })
  const step = (): Action => ({
    a: "step",
    d: mine,
    fate: random.isTrue(0.9) ? "ok" : random.pick(FATES),
  })
  /** The name, the visibility or the colour. */
  const edit = (d: number): Action => ({
    a: "edit",
    d,
    kind: 0,
    n: 0,
    field: random.upTo(2),
  })
  const again = (d: number): Action => ({ a: "addAgain", d, n: 0 })
  const lose: Action = { a: "loseCalendar", n: 0, several: true }
  const backUp: Action = { a: "backUpServer" }
  /** One more page for the other device, whose size is one item. */
  const fillPage = (): Action[] => [
    { a: "add", d: other, kind: 0, n: 1 },
    sync(other),
  ]
  const between = (): Action[] =>
    random.isTrue(0.15)
      ? [
          random.pick([
            again(mine),
            again(other),
            edit(mine),
            edit(other),
            sync(mine),
            sync(other),
            step(),
            lose,
          ]),
        ]
      : []
  /** The edit of the other device wins, and the link comes with a later page. */
  const acceptLink = (): Action[][] => [
    [again(mine)],
    [edit(other), sync(other)],
    fillPage(),
    [step()],
    random.isTrue(0.8) ? [step()] : [],
  ]
  /** An edit is accepted with a later page, then the link waits behind it. */
  const acceptEdit = (): Action[][] => [
    fillPage(),
    [edit(mine)],
    [step()],
    [edit(other)],
    [again(mine)],
  ]
  const isBackedUpFirst = random.isTrue(0.4)
  const isTooLong = random.isTrue(0.25)
  const blocks: Action[][] = [
    isBackedUpFirst ? [backUp] : [],
    [{ a: "add", d: mine, kind: 0, n: 0 }, sync(mine), sync(other)],
    [lose, sync(mine), sync(other)],
    isBackedUpFirst ? [] : [backUp],
    // The account refuses this name.
    isTooLong
      ? [
          { ...edit(mine), field: 0, value: makeRefused(1) } as Action,
          sync(mine),
        ]
      : [],
    ...(random.isTrue() ? acceptLink() : acceptEdit()),
    random.isTrue(0.4) ? [edit(other), sync(other)] : [],
    random.isTrue(0.2) ? acceptLink().flat() : [],
    [{ a: "restoreServer" }, sync(mine)],
    random.isTrue(0.4) ? [edit(mine), sync(mine)] : [],
    [sync(other), sync(mine)],
  ]
  return {
    devices: 2,
    signedIn: true,
    oldApp: false,
    accounts: 1,
    kinds: [0],
    shared: 0,
    page: 1,
    actions: blocks.flatMap((block) => [...block, ...between()]),
  }
}

export const drawOne = (
  random: Random,
  names: readonly ActionName[],
): Action => {
  const total = names.reduce((sum, name) => sum + DRAWS[name][0], 0)
  let left = random.next() * total
  const name =
    names.find((one) => (left -= DRAWS[one][0]) < 0) ?? ("sync" as const)
  return { a: name, ...DRAWS[name][1](random) } as Action
}

/**
 * A device offers a text, then its account ends or changes. Chance alone almost
 * never brings an offer to a joining.
 */
export function drawOffers(seed: number): Script {
  const random = createRandom(seed)
  const names = Object.keys(DRAWS) as ActionName[]
  const [mine, other] = random.isTrue() ? [0, 1] : [1, 0]
  const kind = random.upTo(1)
  const sync = (d: number): Action => ({ a: "sync", d, fates: [] })
  const signIn = (
    d: number,
    account: number,
    choice: SignIn["choice"],
  ): Action => ({
    a: "signIn",
    d,
    account,
    choice,
  })
  const signOut: Action = { a: "signOut", d: mine, mode: "keep" }
  const isErased = random.isTrue(0.25)
  const begin: Action[] = isErased
    ? [
        ...Array.from({ length: 2 + random.upTo(1) }, (_, n): Action => ({
          a: "add",
          d: mine,
          kind: n,
          n: 0,
        })),
        signIn(mine, 0, "add"),
        sync(mine),
        signIn(other, 0, "add"),
        sync(other),
      ]
    : []
  const offer = (): Action[] => [
    { a: "edit", d: mine, kind, n: 0, field: random.pick([0, 3]) },
    { a: "delete", d: other, kind, n: 0 },
    sync(other),
    sync(mine),
    ...(random.isTrue(0.3)
      ? [{ a: "closeOffer", d: mine, n: 0 } as const]
      : []),
  ]
  const empty = random.isTrue(0.4)
    ? [0, 0, 1, 1].map((one): Action => ({
        a: "delete",
        d: mine,
        kind: one,
        n: 0,
      }))
    : []
  const close: Action[] = random.isTrue()
    ? [{ a: "closeMessage", d: mine }]
    : []
  const ends = (): { steps: Action[]; accounts: readonly number[] } => {
    if (isErased)
      return {
        steps: [
          { a: "restoreServer" },
          sync(mine),
          ...(random.isTrue(0.4) ? [signIn(other, 0, "add"), sync(other)] : []),
          ...(random.isTrue(0.3) ? [signOut] : []),
        ],
        accounts: [0, 0, 1],
      }
    const how = random.pick(["here", "elsewhere", "leaves"] as const)
    if (how === "leaves") return { steps: [signOut], accounts: [0, 1] }
    return {
      steps:
        how === "here"
          ? [{ a: "endAccount", d: mine }, ...close]
          : [{ a: "endAccount", d: other }, sync(mine), ...close],
      accounts: [1],
    }
  }
  const { steps, accounts } = ends()
  const account = random.pick(accounts)
  const choice = random.pick(["add", "doNotAdd", "cancel"] as const)
  const back: Action = {
    a: "restoreOffer",
    d: mine,
    n: 0,
    ...(random.isTrue(0.3) && { closed: true }),
  }
  // The other person may have an account already, with data in it.
  const theirs: Action[] =
    account === 1 && random.isTrue(0.5)
      ? [
          { a: "signOut", d: 2, mode: "remove" },
          signIn(2, 1, "add"),
          { a: "add", d: 2, kind, n: 0 },
          sync(2),
        ]
      : []
  const all: Action[] = [
    ...begin,
    ...theirs,
    ...offer(),
    ...(random.isTrue(0.3) ? offer() : []),
    ...empty,
    ...(empty.length > 0 ? [sync(mine)] : []),
    ...steps,
    ...(random.isTrue(0.2) ? [back] : []),
    signIn(mine, account, choice),
    ...(choice === "cancel"
      ? [signIn(mine, account, random.pick(["add", "doNotAdd"] as const))]
      : []),
    sync(mine),
    ...(random.isTrue() ? [back, sync(mine)] : []),
  ]
  return {
    devices: theirs.length > 0 ? 3 : 2,
    signedIn: !isErased,
    oldApp: false,
    accounts: 2,
    kinds: random.isTrue() ? [1, 2] : [1, 0, 5],
    shared: isErased ? 0 : 2 + random.upTo(2),
    page: random.pick([2, 1000]),
    actions: pressDuringRequests(
      seed,
      all.flatMap((step) =>
        random.isTrue(0.12) ? [drawOne(random, names), step] : [step],
      ),
    ),
  }
}

/**
 * One event and its task lose their texts again and again, on three devices that
 * close the lines and bring them back, also those that they closed. Chance alone
 * almost never lets two devices bring back two texts of one item.
 */
export function drawLines(seed: number): Script {
  const random = createRandom(seed)
  const sync = (d: number): Action => ({ a: "sync", d, fates: [] })
  const devices = [0, 1, 2]
  const count = 12 + random.upTo(14)
  const often = random.pick([0.4, 0.6, 0.8])
  const others = random.upTo(2)
  const draw = (): readonly Action[] => {
    const d = random.pick(devices)
    const kind = random.upTo(1)
    const n = random.isTrue(0.7) ? 0 : random.upTo(2)
    const isSynced = random.isTrue(often)
    const text = kind === 0 && random.isTrue(0.3) ? 3 : 0
    const act: Action = random.pick([
      { a: "edit", d, kind, n, field: text },
      { a: "edit", d, kind, n, field: text },
      { a: "delete", d, kind, n },
      { a: "closeOffer", d, n },
      { a: "restoreOffer", d, n },
      { a: "restoreOffer", d, n, closed: true },
      { a: "restoreOffer", d, n, closed: true },
    ])
    if (random.isTrue(0.03))
      return [
        { a: "wait", hours: random.pick([2, 29, 30]) * 24 },
        { a: "closeMessage", d },
      ]
    // One request only: the pages after it come later.
    const isCut = random.isTrue(0.2)
    if (isSynced && isCut) return [act, { a: "step", d, fate: "ok" }]
    return isSynced ? [act, sync(d)] : [act]
  }
  /** The line of a text typed after another device deleted its item. */
  const drawLine = (): readonly Action[] => {
    const kind = random.upTo(1)
    const type = (field: number): Action => ({
      a: "edit",
      d: 0,
      kind,
      n: 0,
      field,
    })
    return [
      type(0),
      sync(0),
      { a: "delete", d: 1, kind, n: 0 },
      sync(1),
      type(0),
      ...(kind === 0 && random.isTrue(0.5) ? [type(3)] : []),
      sync(0),
      { a: "restoreOffer", d: 1, n: 0, closed: true },
      sync(1),
    ]
  }
  return {
    devices: devices.length,
    signedIn: true,
    oldApp: false,
    accounts: 1,
    kinds: [1, 2],
    shared: 0,
    page: random.pick([1, 2, 1000]),
    actions: pressDuringRequests(seed, [
      { a: "add", d: 0, kind: 0, n: 0 },
      { a: "add", d: 0, kind: 1, n: 0 },
      // What fills a page before the item that matters.
      ...Array.from({ length: others }, (_, one): Action => ({
        a: "add",
        d: 0,
        kind: one,
        n: 0,
      })),
      ...devices.map(sync),
      ...(random.isTrue(0.5) ? drawLine() : []),
      ...Array.from({ length: count }, draw).flat(),
    ]),
  }
}

/** The shortest script found that still fails, by leaving parts out. */
export async function shorten(
  script: Script,
  fails: (candidate: Script) => Promise<boolean>,
): Promise<Script> {
  let best = script
  const attempt = async (candidate: Script) => {
    if (!(await fails(candidate))) return false
    best = candidate
    return true
  }
  for (let size = Math.ceil(best.actions.length / 2); size >= 1;) {
    let isShorter = false
    for (let start = 0; start < best.actions.length;) {
      const actions = best.actions.filter(
        (_, index) => index < start || index >= start + size,
      )
      if (await attempt({ ...best, actions })) isShorter = true
      else start += size
    }
    if (!isShorter || size > best.actions.length) size = Math.floor(size / 2)
  }
  const simpler: Partial<Script>[] = [
    { oldApp: false },
    { accounts: 1 },
    { devices: 2 },
    { page: 1000 },
    { shared: 0 },
    { shared: 1 },
    ...best.kinds.map((kind) => ({ kinds: [kind] })),
  ]
  for (const change of simpler) await attempt({ ...best, ...change })
  for (let index = 0; index < best.actions.length; index += 1) {
    const action = best.actions[index]
    if (!action) continue
    const at = (changed: object) =>
      attempt({
        ...best,
        actions: best.actions.with(index, { ...action, ...changed }),
      })
    if ("busy" in action) await at({ busy: undefined })
    if ("fates" in action && action.fates?.length) await at({ fates: [] })
    if ("under" in action) await at({ under: undefined })
    if ("opened" in action) await at({ opened: undefined })
    if ("asked" in action) await at({ asked: undefined })
  }
  return best
}

export const describeScript = ({ actions, ...start }: Script): string =>
  [
    JSON.stringify(start),
    ...actions.map(({ a, ...rest }) => `  ${a} ${JSON.stringify(rest)}`),
  ].join("\n")
