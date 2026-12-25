import {
  type Action,
  type ActionName,
  createRandom,
  drawOne,
  type Script,
} from "./script"
import { CHANGED_DATE, DATE_MARK, SERIES } from "./series"

const [EVENT, TASK] = [1, 2]

/** Those of `drawScript`, but for the ones that change the version of an app. */
const DRAWN: readonly ActionName[] = [
  "add",
  "edit",
  "clear",
  "tooLong",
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
  "tooLong",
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
 * air can be taken back. A newer one cannot, so the others keep theirs.
 */
export function drawSeries(seed: number): Script {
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
    kinds: [SERIES, CHANGED_DATE, DATE_MARK, ...others],
    shared: random.upTo(4),
    page: random.pick([2, 4, 1000]),
    actions: Array.from({ length: 5 + random.upTo(35) }, () =>
      random.isTrue(0.08) ? change() : drawOne(random, names),
    ),
  }
}
