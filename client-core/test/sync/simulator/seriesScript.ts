import {
  type Action,
  type ActionName,
  createRandom,
  drawOne,
  type Script,
} from "./script"
import { CHANGED_DATE, DATE_MARK, REPEATS_PLAIN_EVENT, SERIES } from "./series"

const [EVENT, TASK] = [1, 2]

/** Those of `drawScript`, but for the ones that change the version of an app. */
const DRAWN: readonly ActionName[] = [
  "add",
  "edit",
  "clear",
  "delete",
  "undo",
  "openForm",
  "saveForm",
  "restoreOffer",
  "closeOffer",
  "sync",
  "step",
  "tabs",
  "together",
  "slow",
  "replay",
  "signIn",
  "signOut",
  "putBack",
  "kill",
  "clone",
  "backUp",
  "fromBackup",
  "wipe",
  "clock",
  "wait",
  "backUpServer",
  "restoreServer",
  "forget",
]
const MUTABLE: ReadonlySet<ActionName> = new Set([
  "clear",
  "delete",
  "replay",
  "signOut",
  "kill",
  "clone",
  "wipe",
  "clock",
  "restoreServer",
])

/**
 * Repeating events on several devices. Device 1 has the version from before them, or
 * the first one that stores them, and goes from one to the other: an update over the
 * air can be taken back. A newer one cannot, so the others keep theirs. `kinds`: what
 * the version from before does not know.
 */
export function drawSeries(
  seed: number,
  kinds: readonly number[] = [SERIES, CHANGED_DATE, DATE_MARK],
): Script {
  const random = createRandom(seed)
  const names = DRAWN.filter(
    (name) => !MUTABLE.has(name) || random.isTrue(0.65),
  )
  const others = [EVENT, TASK].filter(() => random.isTrue(0.3))
  const change = (): Action =>
    random.isTrue()
      ? { a: "upgrade", d: 1, first: true }
      : { a: "downgrade", d: 1 }
  return {
    devices: 2 + random.upTo(1),
    signedIn: random.isTrue(0.8),
    oldApp: true,
    accounts: 1 + random.upTo(1),
    kinds: [...kinds, ...others],
    shared: random.upTo(4),
    page: random.pick([2, 4, 1000]),
    actions: Array.from({ length: 5 + random.upTo(35) }, () =>
      random.isTrue(0.08) ? change() : drawOne(random, names),
    ),
  }
}

/**
 * Device 1 is left alone with what its version does not know, after a restore or at a
 * joining, then anything happens until its update. Random actions nearly never get
 * there: a script needs a backup, a value and a restore in this order.
 */
export function drawHeld(
  seed: number,
  kinds: readonly number[] = [SERIES, CHANGED_DATE, DATE_MARK],
): Script {
  const random = createRandom(seed)
  // One of the unknown ones, then a plain event and a task.
  const [event, task] = [kinds.length, kinds.length + 1]
  const sync = (d: number): Action => ({ a: "sync", d, fates: [] })
  const add = (kind: number, n = random.upTo(5)): Action => ({
    a: "add",
    d: 0,
    kind,
    n,
  })
  const some = (most: number, draw: () => readonly Action[]) =>
    Array.from({ length: random.upTo(most) }, draw).flat()
  const maybe = (chance: number, ...actions: readonly Action[]) =>
    random.isTrue(chance) ? actions : []
  const leave = (d: number, mode: "remove" | "ended"): Action => ({
    a: "signOut",
    d,
    mode,
    online: true,
  })
  const enter = (d: number, account: number): Action => ({
    a: "signIn",
    d,
    account,
    choice: "add",
  })
  const both = [sync(0), sync(1)]
  const isJoining = random.isTrue()
  // Unlike the first one, which another device can still give back.
  const isAlone = random.isTrue(0.8)
  const known = some(2, () => [add(random.pick([event, event, task]))])
  const unknown = [
    ...maybe(0.6, add(0, REPEATS_PLAIN_EVENT)),
    ...some(2, () => [add(random.upTo(kinds.length - 1))]),
    ...maybe(0.6, add(kinds.length - 1)),
  ]
  const toOther: readonly Action[] = [
    { a: "signOut", d: 0, mode: "keep" },
    ...maybe(0.7, enter(0, 1), sync(0)),
  ]
  // The other account has the same event under another id, with another rule or not.
  const asCopy: readonly Action[] = [
    ...unknown,
    ...both,
    { a: "signOut", d: 0, mode: "keep" },
    { a: "delete", d: 0, kind: 0, n: 0 },
    { a: "undo", d: 0 },
    ...maybe(0.7, { a: "edit", d: 0, kind: 0, n: 0, field: 0 }),
    enter(0, 1),
    sync(0),
  ]
  const alone = maybe(isAlone ? 1 : 0, leave(0, "remove"))
  const begin: readonly Action[] = isJoining
    ? [
        ...known,
        ...both,
        ...(random.isTrue(0.3)
          ? asCopy
          : [
              ...toOther,
              { a: "signOut", d: 0, mode: "keep" } as const,
              enter(0, 0),
              ...unknown,
              ...both,
              ...alone,
            ]),
        ...maybe(0.5, { a: "backUpServer" }),
        leave(1, "ended"),
        enter(1, 1),
        sync(1),
      ]
    : [
        ...known,
        ...both,
        { a: "backUpServer" },
        ...unknown,
        ...both,
        ...alone,
        { a: "restoreServer" },
        sync(1),
      ]
  const account = isJoining ? 1 : 0
  const names = DRAWN.filter((name) => !MUTABLE.has(name) || random.isTrue(0.4))
  const onOld = (): readonly Action[] => {
    const n = random.upTo(3)
    return random.pick<readonly Action[]>([
      [sync(1)],
      [sync(1)],
      [{ a: "tooLong", d: 1, n }, sync(1)],
      [{ a: "edit", d: 1, kind: event, n, field: 0 }, sync(1)],
      [{ a: "delete", d: 0, kind: event, n }, sync(0), sync(1)],
      [add(random.upTo(kinds.length - 1)), sync(0), sync(1)],
      [{ a: "restoreServer" }, sync(1)],
      [leave(1, "remove"), enter(1, account)],
      [drawOne(random, names)],
    ])
  }
  return {
    devices: 2,
    signedIn: true,
    oldApp: true,
    accounts: 2,
    kinds: [...kinds, EVENT, TASK],
    shared: 0,
    page: random.pick([2, 1000]),
    actions: [
      ...begin,
      ...maybe(0.8, enter(0, account), sync(0)),
      ...some(5, onOld),
      ...maybe(0.7, { a: "upgrade", d: 1, first: true }),
      ...some(3, onOld),
    ],
  }
}
